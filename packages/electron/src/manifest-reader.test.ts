import {existsSync} from 'node:fs';
import {mkdir, mkdtempDisposable, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {Effect} from 'effect';
import {expect, test, vi} from 'vitest';

import {scanCommunityDirectory} from './addons.js';
import {readManifests} from './manifest-reader.js';

const binary = fileURLToPath(
  new URL(
    process.platform === 'win32'
      ? '../../../native/scanner/dist/scanner.exe'
      : '../../../native/scanner/dist/scanner',
    import.meta.url
  )
);

test.runIf(existsSync(binary))(
  'native discovery preserves raw manifests and the same scenery, warnings and incomplete folders',
  async () => {
    await using root = await mkdtempDisposable(join(tmpdir(), 'manifest test-'));
    const airport = join(root.path, 'Montréal ✈');
    const broken = join(root.path, 'broken');
    const missing = join(root.path, 'missing');
    const incomplete = join(root.path, 'unfinished');
    for (const folder of [airport, broken, missing, incomplete]) {
      await mkdir(folder);
    }
    const text = '\uFEFF{"content_type":"SCENERY","title":"Montréal"}\r\n';
    await writeFile(join(airport, 'manifest.json'), text);
    await writeFile(join(airport, 'layout.json'), '{"content":[{"path":"airport.xml"}]}');
    await writeFile(
      join(airport, 'airport.xml'),
      '<FSData><Airport ident="CYUL" /></FSData>'
    );
    await writeFile(join(broken, 'manifest.json'), '{');
    await writeFile(join(incomplete, 'manifest.json'), '{"content_type":"SCENERY"}');
    expect(await readManifests(binary, [missing, airport, broken])).toEqual(
      new Map([
        [airport, text],
        [broken, '{'],
      ])
    );
    const scan = (scanner?: string) =>
      Effect.runPromise(scanCommunityDirectory('msfs2024', root.path, scanner));
    const expected = await scan();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const result = await scan(binary);
      expect(result).toEqual(expected);
      expect(
        result.addons.find(addon => addon.folderPath === airport)?.manifestJson
      ).toBe(text);
      expect(result.airports.map(a => a.icaoCode)).toEqual(['CYUL']);
      expect(result.incompleteAirportFolders).toEqual(['unfinished']);
      expect(result.warnings).toHaveLength(3);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  }
);

test('an unavailable reader or invalid response retries the source with Node', async () => {
  await using root = await mkdtempDisposable(join(tmpdir(), 'reader-'));
  const folder = join(root.path, 'addon');
  await mkdir(folder);
  await writeFile(join(folder, 'manifest.json'), '{"title":"Still here"}');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    for (const scanner of [join(root.path, 'missing-reader'), process.execPath]) {
      const result = await Effect.runPromise(
        scanCommunityDirectory('msfs2020', root.path, scanner)
      );
      expect(result.addons.map(a => a.name)).toEqual(['Still here']);
      expect(result.warnings).toEqual([]);
    }
    expect(warn).toHaveBeenCalledTimes(2);
  } finally {
    warn.mockRestore();
  }
});
