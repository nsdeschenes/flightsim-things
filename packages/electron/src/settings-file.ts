import {randomUUID} from 'node:crypto';
import {mkdir, rename, rm, writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';

export function missingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

export async function writeSettingsFile(path: string, data: Buffer | string) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await mkdir(dirname(path), {recursive: true});
  try {
    await writeFile(temporary, data, {mode: 0o600, flag: 'wx'});
    await rename(temporary, path);
  } finally {
    await rm(temporary, {force: true}).catch(() => {});
  }
}
