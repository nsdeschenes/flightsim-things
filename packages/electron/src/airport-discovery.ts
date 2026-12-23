import {readFile, realpath} from 'node:fs/promises';
import {isAbsolute, join, posix, relative, sep} from 'node:path';

import {Effect} from 'effect';

import {DOMParser, onWarningStopParsing} from '@xmldom/xmldom';
import type {Document, Element} from '@xmldom/xmldom';

import type {Addon, Airport} from '@flightsim-things/contract';
import {normalizeAirportCode} from '@flightsim-things/contract/flights';

import {isScenery} from './package-sources.js';
import {fileSystem, ValidationError, validate} from './errors.js';

interface AirportDiscovery {
  airports: Airport[];
  complete: boolean;
  warnings: string[];
}

const packageAirport = /^(?:[a-z\d]+-)+airport-([a-z\d]{4})-[a-z\d]+(?:-[a-z\d]+)*$/i;
const airportServices = /(?:^|\/)airportservices\/([a-z\d]{3,8})\/services\.(xml|spb)$/i;

function observation(
  addon: Addon,
  sourceKey: string,
  icaoCode: string,
  iataCode: string | null = null,
  name: string | null = null
): Airport {
  return {
    simulator: addon.simulator,
    folderName: addon.folderName,
    sourceKey,
    icaoCode,
    iataCode,
    name,
    elevationMeters: null,
    latitude: null,
    longitude: null,
  };
}

function layoutPaths(value: unknown): string[] {
  if (
    !value ||
    typeof value !== 'object' ||
    !('content' in value) ||
    !Array.isArray(value.content)
  ) {
    throw new Error('layout.json requires a content array.');
  }
  return value.content.map(layoutEntryPath);
}

function isRelativePackagePath(path: string) {
  return (
    !posix.isAbsolute(path) && !/^[a-z]:/i.test(path) && !path.split('/').includes('..')
  );
}

function layoutEntryPath(entry: unknown): string {
  if (!entry || typeof entry !== 'object' || !('path' in entry)) {
    throw new Error('Layout entries require a relative file path.');
  }
  const path = entry.path;
  if (typeof path !== 'string' || !path || path.includes('\0')) {
    throw new Error('Layout entries require a relative file path.');
  }
  const normalized = path.replaceAll('\\', '/');
  if (!isRelativePackagePath(normalized)) {
    throw new Error('Layout entries must stay inside their package.');
  }
  return posix.normalize(normalized);
}

const packageFilePath = Effect.fn(function* (root: string, path: string) {
  const filename = yield* fileSystem(() => realpath(join(root, path)));
  yield* validate(() => {
    const contained = relative(root, filename);
    if (contained === '..' || contained.startsWith(`..${sep}`) || isAbsolute(contained)) {
      throw new Error('Airport metadata must stay inside its package.');
    }
  });
  return filename;
});

const readPackageFile = Effect.fn(function* (root: string, path: string) {
  const filename = yield* packageFilePath(root, path);
  return yield* fileSystem(() => readFile(filename));
});

function parseXml(bytes: Buffer, path: string): Document {
  let encoding = 'utf-8';
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    encoding = 'utf-16le';
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    encoding = 'utf-16be';
  }
  const source = new TextDecoder(encoding, {fatal: true}).decode(bytes);
  const message = `Could not parse airport XML in ${path}.`;
  let document: Document;
  try {
    document = new DOMParser({onError: onWarningStopParsing}).parseFromString(
      source,
      'application/xml'
    );
  } catch (cause) {
    throw new Error(message, {cause});
  }
  if (!document.documentElement || document.doctype) {
    throw new Error(message);
  }
  return document;
}

function xmlAirport(addon: Addon, key: string, element: Element): Airport {
  const code = normalizeAirportCode(element.getAttribute('ident'));
  const iata = element.getAttribute('iata')?.trim() || null;
  if (!code || (iata && !/^[a-z]{3}$/i.test(iata))) {
    throw new Error(`Airport in ${key} requires valid airport codes.`);
  }
  return observation(
    addon,
    `${key}#airport:${code}`,
    code,
    iata?.toUpperCase() ?? null,
    element.getAttribute('name')?.trim() || null
  );
}

function xmlAirports(addon: Addon, key: string, document: Document): Airport[] {
  const airports: Airport[] = [];
  const root = document.documentElement;
  if (root?.tagName !== 'FSData') {
    return airports;
  }
  for (let child = root.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1 && child.nodeName === 'Airport') {
      airports.push(xmlAirport(addon, key, child as Element));
    }
  }
  if (new Set(airports.map(airport => airport.sourceKey)).size !== airports.length) {
    throw new Error(`Duplicate airport ident in ${key}.`);
  }
  return airports;
}

function* airportMetadataPaths(paths: string[]) {
  for (const path of paths) {
    const key = path.toLowerCase();
    const service = airportServices.exec(key);
    if (!key.endsWith('.xml') && !service) {
      continue;
    }
    if (/^simobjects\/[^/]+\/[^/]+\/model(?:\.[^/]+)?\//.test(key)) {
      continue;
    }
    yield {key, path, serviceCode: service?.[1]};
  }
}

const airportsInFile = Effect.fn(function* (
  addon: Addon,
  root: string,
  key: string,
  path: string,
  serviceCode?: string
) {
  let document: Document | null = null;
  if (key.endsWith('.xml')) {
    const bytes = yield* readPackageFile(root, path);
    document = yield* validate(() => parseXml(bytes, path));
  } else {
    yield* packageFilePath(root, path);
  }
  if (serviceCode && serviceCode !== 'shared') {
    return [observation(addon, key, serviceCode.toUpperCase())];
  }
  return document ? yield* validate(() => xmlAirports(addon, key, document)) : [];
});

const readLayout = (root: string) =>
  readPackageFile(root, 'layout.json').pipe(
    Effect.catch(error => {
      const cause = error._tag === 'FileSystemError' ? error.cause : undefined;
      return cause &&
        typeof cause === 'object' &&
        'code' in cause &&
        cause.code === 'ENOENT'
        ? Effect.succeed(null)
        : Effect.fail(error);
    })
  );

const discoverLayoutAirports = Effect.fn(function* (
  addon: Addon,
  root: string,
  paths: string[]
) {
  const airports: Airport[] = [];
  const selected = new Set<string>();
  for (const {key, path, serviceCode} of airportMetadataPaths(paths)) {
    if (selected.has(key)) {
      return yield* Effect.fail(
        new ValidationError({
          message: 'Duplicate airport metadata path in layout.json.',
        })
      );
    }
    selected.add(key);
    airports.push(...(yield* airportsInFile(addon, root, key, path, serviceCode)));
  }
  return airports;
});

export const discoverAirports = Effect.fn(function* (addon: Addon) {
  if (!isScenery(addon.contentType)) {
    return {airports: [], complete: true, warnings: []};
  }
  return yield* Effect.gen(function* () {
    const root = yield* fileSystem(() => realpath(addon.folderPath));
    const layout = yield* readLayout(root);
    if (layout === null) {
      return {
        airports: [],
        complete: false,
        warnings: ['Airport discovery needs layout.json.'],
      };
    }
    const paths = yield* validate(() =>
      layoutPaths(JSON.parse(layout.toString('utf8').replace(/^\uFEFF/, '')))
    );
    const airports = yield* discoverLayoutAirports(addon, root, paths);
    const hasCompiledScenery = paths.some(path => path.toLowerCase().endsWith('.bgl'));
    const inferred = packageAirport.exec(addon.folderName);
    if (!airports.length && hasCompiledScenery && inferred) {
      airports.push(
        observation(addon, '#package-name-airport', inferred[1].toUpperCase())
      );
    }
    return {
      airports,
      complete: true,
      warnings: [],
    };
  }).pipe(
    Effect.catch(error =>
      Effect.succeed({
        airports: [],
        complete: false,
        warnings: [
          error instanceof Error
            ? `Airport discovery failed. ${error.message}`
            : 'Airport discovery failed.',
        ],
      } satisfies AirportDiscovery)
    )
  );
});
