import {readdir, readFile} from 'node:fs/promises';
import {basename, join, win32} from 'node:path';
import {Effect} from 'effect';

import {fileSystem} from './errors.js';

function baseContainer(config: string) {
  let inLiverySection = false;
  for (const raw of config.split(/\r?\n/)) {
    const line = raw.split(';', 1)[0].trim();
    if (line.startsWith('[')) {
      inLiverySection = /^\[(?:VARIATION|LIVERY)\]$/i.test(line);
    } else if (inLiverySection && /^base_container\s*=/i.test(line)) {
      const target = line
        .slice(line.indexOf('=') + 1)
        .replaceAll('"', '')
        .trim();
      if (target) {
        return win32.basename(target).toLowerCase();
      }
    }
  }
  return '';
}

async function aircraftFolders(root: string) {
  let directory = root;
  for (const name of ['simobjects', 'airplanes']) {
    const entries = await readdir(directory, {withFileTypes: true});
    const child = entries.find(
      entry => entry.isDirectory() && entry.name.toLowerCase() === name
    );
    if (!child) {
      return [];
    }
    directory = join(directory, child.name);
  }
  const entries = await readdir(directory, {withFileTypes: true});
  return entries
    .filter(entry => entry.isDirectory())
    .map(entry => join(directory, entry.name));
}

async function variationTarget(folder: string) {
  const entries = await readdir(folder, {withFileTypes: true});
  const config = entries.find(
    entry => entry.isFile() && entry.name.toLowerCase() === 'aircraft.cfg'
  );
  return config ? baseContainer(await readFile(join(folder, config.name), 'utf8')) : '';
}

export function aircraftMetadata(root: string, declared: string | null) {
  const fallback = {contentType: declared, aircraftContainers: null};
  const type = declared?.toUpperCase();
  if (type !== 'AIRCRAFT' && type !== 'LIVERY') {
    return Effect.succeed(fallback);
  }
  return fileSystem(async () => {
    const folders = await aircraftFolders(root);
    const targets = new Set<string>();
    for (const folder of folders) {
      const target = await variationTarget(folder);
      if (target) {
        targets.add(target);
      } else if (type === 'AIRCRAFT') {
        return {
          contentType: declared,
          aircraftContainers: folders.map(path => basename(path).toLowerCase()),
        };
      }
    }
    return targets.size
      ? {contentType: 'LIVERY', aircraftContainers: [...targets]}
      : fallback;
  }).pipe(Effect.orElseSucceed(() => fallback));
}
