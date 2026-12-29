import {execFile} from 'node:child_process';
import {pipeline} from 'node:stream/promises';
import {promisify} from 'node:util';

const execute = promisify(execFile);

function manifestText(line: string, folder: string) {
  const result: unknown = JSON.parse(line);
  if (
    !result ||
    typeof result !== 'object' ||
    !('folder' in result) ||
    result.folder !== folder
  ) {
    throw new Error('Scanner returned an unexpected package.');
  }
  if (!('text' in result) || !(result.text === null || typeof result.text === 'string')) {
    throw new Error('Scanner returned an invalid manifest.');
  }
  return result.text;
}

export async function readManifests(binary: string, folders: string[]) {
  const child = execute(binary, [], {
    env: {},
    encoding: 'utf8',
    timeout: 30_000,
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  const [{stdout}] = await Promise.all([
    child,
    pipeline([JSON.stringify(folders)], child.child.stdin!),
  ]);
  const lines = stdout.trimEnd().split('\n');
  if (lines.length !== folders.length) {
    throw new Error('Incomplete scanner response.');
  }
  const manifests = new Map<string, string>();
  folders.forEach((folder, i) => {
    const text = manifestText(lines[i]!, folder);
    if (text !== null) {
      manifests.set(folder, text);
    }
  });
  return manifests;
}
