import type {Dirent} from 'node:fs';
import {readdir, readFile, stat} from 'node:fs/promises';
import {basename, dirname, isAbsolute, join} from 'node:path';

import {Effect, Semaphore} from 'effect';

import {simulators} from '@flightsim-things/contract';
import type {
  Airport,
  EnrichmentProgress,
  ScanResult,
  ScanWarning,
  SimulatorId,
} from '@flightsim-things/contract';
import type {AddonDatabase, ScannedAddon} from '@flightsim-things/db';

import {discoverAirports} from './airport-discovery.js';
import {enrichInstalledAirports} from './airport-enrichment.js';
import {FileSystemError, fileSystem, ValidationError, validate} from './errors.js';
import {readManifests} from './manifest-reader.js';

export function parseSimulator(value: unknown): SimulatorId {
  if (value !== 'msfs2020' && value !== 'msfs2024') {
    throw new Error(`Choose a supported simulator (${simulators.join(', ')}).`);
  }
  return value;
}

export function parseCommunityPath(value: unknown): string {
  if (typeof value !== 'string' || value.includes('\0') || !isAbsolute(value)) {
    throw new Error('Enter an absolute Packages or Community folder path.');
  }
  return value;
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

interface PackageSource {
  directory: string;
  discoverAirports: boolean;
  entries?: Dirent[];
}

const officialWrappers = ['Steam', 'OneStore'];
const sourceNames: Record<SimulatorId, string[]> = {
  msfs2020: ['Community', 'Official'],
  msfs2024: ['Community2024', 'Community', 'Official2024', 'Official2020'],
};

const readDirectory = Effect.fn(function* (directory: string) {
  return yield* fileSystem(() => readdir(directory, {withFileTypes: true})).pipe(
    Effect.mapError(
      error =>
        new FileSystemError({
          cause: error.cause,
          message: `Could not read package folder "${directory}". Check the path and folder permissions, then scan again.`,
        })
    )
  );
});

const recognizedSources = new Set(
  Object.values(sourceNames)
    .flat()
    .map(name => name.toLowerCase())
);

function hasName(entry: Dirent, name: string) {
  return entry.name.toLowerCase() === name.toLowerCase();
}

function isSourceDirectory(entry: Dirent) {
  return (
    (entry.isDirectory() || entry.isSymbolicLink()) &&
    recognizedSources.has(entry.name.toLowerCase())
  );
}

const readRootCandidates = Effect.fn(function* (
  simulator: SimulatorId,
  root: string,
  entries: Dirent[]
) {
  const candidates = entries.filter(isSourceDirectory);
  if (candidates.length === 0) {
    return null;
  }
  const sources = new Map<string, Dirent[]>();
  for (const entry of candidates) {
    const directory = join(root, entry.name);
    if (!sourceNames[simulator].some(name => hasName(entry, name))) {
      // A standalone package can share another simulator's source name. A broken
      // link there must not prevent scanning this simulator's own sources.
      const manifest = fileSystem(() => stat(join(directory, 'manifest.json')));
      if (yield* Effect.isSuccess(manifest)) {
        return null;
      }
      continue;
    }
    const children = yield* readDirectory(directory);
    if (children.some(child => hasName(child, 'manifest.json'))) {
      return null;
    }
    sources.set(directory, children);
  }
  return sources;
});

const officialPackageSources = Effect.fn(function* (
  directory: string,
  entries?: Dirent[]
) {
  const officialEntries = entries ?? (yield* readDirectory(directory));
  const sources: PackageSource[] = [];
  for (const wrapper of officialWrappers) {
    const child = officialEntries.find(entry => hasName(entry, wrapper));
    if (child) {
      sources.push({directory: join(directory, child.name), discoverAirports: false});
    }
  }
  sources.push({
    directory,
    discoverAirports: false,
    entries: officialEntries.filter(
      entry => !officialWrappers.some(wrapper => hasName(entry, wrapper))
    ),
  });
  return sources;
});

const simulatorPackageSources = Effect.fn(function* (
  simulator: SimulatorId,
  root: string,
  entries: Dirent[],
  sourceEntries: Map<string, Dirent[]>
) {
  const sources: PackageSource[] = [];
  for (const name of sourceNames[simulator]) {
    const entry = entries.find(candidate => hasName(candidate, name));
    if (!entry) {
      continue;
    }
    const directory = join(root, entry.name);
    if (name.startsWith('Community')) {
      sources.push({
        directory,
        discoverAirports: true,
        entries: sourceEntries.get(directory),
      });
    } else {
      sources.push(
        ...(yield* officialPackageSources(directory, sourceEntries.get(directory)))
      );
    }
  }
  if (!sources.length) {
    return yield* Effect.fail(
      new ValidationError({
        message: `No package folders for ${simulator} were found in "${root}". Choose its Packages or Community folder.`,
      })
    );
  }
  return sources;
});

const packageSources = Effect.fn(function* (
  simulator: SimulatorId,
  configuredPath: string
) {
  const configuredEntries = yield* readDirectory(configuredPath);
  if (['community', 'community2024'].includes(basename(configuredPath).toLowerCase())) {
    const root = dirname(configuredPath);
    const entries = yield* readDirectory(root);
    return yield* simulatorPackageSources(
      simulator,
      root,
      entries,
      new Map([[configuredPath, configuredEntries]])
    );
  }
  const sourceEntries = yield* readRootCandidates(
    simulator,
    configuredPath,
    configuredEntries
  );
  if (sourceEntries) {
    return yield* simulatorPackageSources(
      simulator,
      configuredPath,
      configuredEntries,
      sourceEntries
    );
  }
  return [
    {directory: configuredPath, discoverAirports: true, entries: configuredEntries},
  ];
});

async function preloadManifests(binary: string, directory: string, entries: Dirent[]) {
  const folders = entries
    .filter(entry => entry.isDirectory())
    .map(entry => join(directory, entry.name));
  if (!folders.length) {
    return;
  }
  try {
    return await readManifests(binary, folders);
  } catch {
    console.warn('Native manifest reader failed. Retrying this folder with Node.');
    return;
  }
}

function readManifest(folderPath: string, manifests?: Map<string, string>) {
  const cached = manifests?.get(folderPath);
  return cached === undefined
    ? fileSystem(() => readFile(join(folderPath, 'manifest.json'), 'utf8'))
    : Effect.succeed(cached);
}

const scanPackageSources = Effect.fn(function* (
  simulator: SimulatorId,
  sources: PackageSource[],
  scanner?: string
) {
  const installed = new Map<string, ScannedAddon>();
  const airports: Airport[] = [];
  const incompleteAirportFolders: string[] = [];
  const warnings: ScanWarning[] = [];
  for (const source of sources) {
    const entries = source.entries ?? (yield* readDirectory(source.directory));
    const manifests = scanner
      ? yield* Effect.promise(() => preloadManifests(scanner, source.directory, entries))
      : undefined;
    for (const entry of entries.sort((left, right) =>
      left.name.localeCompare(right.name)
    )) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) {
        continue;
      }
      const key = entry.name.toLowerCase();
      if (installed.has(key)) {
        continue;
      }
      const folderPath = join(source.directory, entry.name);
      yield* Effect.gen(function* () {
        if (
          entry.isSymbolicLink() &&
          !(yield* fileSystem(() => stat(folderPath))).isDirectory()
        ) {
          return;
        }
        const manifestJson = yield* readManifest(folderPath, manifests);
        const manifest: unknown = yield* validate(() =>
          JSON.parse(manifestJson.replace(/^\uFEFF/, ''))
        );
        if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
          return yield* Effect.fail(
            new ValidationError({message: 'Manifest must be a JSON object.'})
          );
        }
        const fields = manifest as Record<string, unknown>;
        const addon: ScannedAddon = {
          simulator,
          folderName: entry.name,
          folderPath,
          name: optionalText(fields.title) ?? entry.name,
          version: optionalText(fields.package_version),
          creator: optionalText(fields.creator),
          contentType: optionalText(fields.content_type),
          manifestJson,
        };
        installed.set(key, addon);
        if (source.discoverAirports) {
          const discovered = yield* discoverAirports(addon);
          airports.push(...discovered.airports);
          if (!discovered.complete) {
            incompleteAirportFolders.push(addon.folderName);
          }
          warnings.push(
            ...discovered.warnings.map(message => ({
              folderName: addon.folderName,
              message,
            }))
          );
        }
      }).pipe(
        Effect.catch(error =>
          Effect.sync(() => {
            warnings.push({
              folderName: entry.name,
              message: error.message,
            });
          })
        )
      );
    }
  }
  return {addons: [...installed.values()], airports, incompleteAirportFolders, warnings};
});

export const scanCommunityDirectory = Effect.fn(function* (
  simulator: SimulatorId,
  communityPath: string,
  scanner?: string
) {
  return yield* scanPackageSources(
    simulator,
    [{directory: communityPath, discoverAirports: true}],
    scanner
  );
});

export function createAddonLibrary(database: AddonDatabase, scanner?: string) {
  const operations = Semaphore.makeUnsafe(1);
  return {
    getLibrary: () => operations.withPermit(database.getLibrary()),
    saveCommunityPath: (simulator: SimulatorId, path: string) =>
      operations.withPermit(database.saveCommunityPath(simulator, path)),
    scan: (simulator: SimulatorId) =>
      operations.withPermit(
        Effect.gen(function* () {
          const communityPath = yield* database.getCommunityPath(simulator);
          if (!communityPath) {
            return yield* Effect.fail(
              new ValidationError({
                message: 'Save a Packages or Community folder path before scanning.',
              })
            );
          }
          const {addons, airports, incompleteAirportFolders, warnings} =
            yield* scanPackageSources(
              simulator,
              yield* packageSources(simulator, communityPath),
              scanner
            );
          const inventory = yield* database.replaceInventory(
            simulator,
            communityPath,
            addons,
            airports,
            incompleteAirportFolders
          );
          return {inventory, warnings} satisfies ScanResult;
        }).pipe(Effect.uninterruptible)
      ),
    enrichAirports: (
      simulator: SimulatorId,
      apiKey: string,
      onProgress?: (progress: EnrichmentProgress) => void
    ) =>
      operations.withPermit(
        enrichInstalledAirports(database, simulator, apiKey, fetch, onProgress)
      ),
  };
}
