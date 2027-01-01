import {readdir, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Effect} from 'effect';

import {fileSystem} from './errors.js';

function hasBaseContainer(config: string) {
  let variation = false;
  for (const raw of config.split(/\r?\n/)) {
    const line = raw.split(';', 1)[0].trim();
    if (line.startsWith('[')) {
      variation = line.toUpperCase() === '[VARIATION]';
    } else if (variation && /^base_container\s*=/i.test(line)) {
      return (
        line
          .slice(line.indexOf('=') + 1)
          .replaceAll('"', '')
          .trim() !== ''
      );
    }
  }
  return false;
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

export function packageContentType(root: string, declared: string | null) {
  if (declared?.toUpperCase() !== 'AIRCRAFT') {
    return Effect.succeed(declared);
  }
  return fileSystem(async () => {
    const folders = await aircraftFolders(root);
    for (const folder of folders) {
      const entries = await readdir(folder, {withFileTypes: true});
      const config = entries.find(
        entry => entry.isFile() && entry.name.toLowerCase() === 'aircraft.cfg'
      );
      if (
        !config ||
        !hasBaseContainer(await readFile(join(folder, config.name), 'utf8'))
      ) {
        return declared;
      }
    }
    return folders.length ? 'LIVERY' : declared;
  }).pipe(Effect.orElseSucceed(() => declared));
}
