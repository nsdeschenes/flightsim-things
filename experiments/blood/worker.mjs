// Benchmark boundary only. Each request starts a fresh process. No shell,
// profile or credentials are needed, and no database path is passed to Blood.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const execute = promisify(execFile);

function addonRow(simulator, addon, manifestJson) {
  assert.equal(typeof manifestJson, 'string', 'Missing original manifest');
  return {
    simulator,
    folderName: addon.folder,
    folderPath: addon.path,
    name: addon.title,
    version: addon.version || null,
    creator: addon.creator || null,
    contentType: addon.content || null,
    manifestJson,
  };
}

function observation(simulator, folderName, p) {
  return {
    simulator,
    folderName,
    sourceKey: p.key,
    icaoCode: p.icao,
    iataCode: p.iata || null,
    name: p.name || null,
    elevationMeters: null,
    latitude: null,
    longitude: null,
  };
}

function warning(line) {
  const at = line.indexOf(': ');
  return {folderName: line.slice(0, at), message: line.slice(at + 2)};
}

export async function scanWithWorker(binary, sim, path) {
  const {stdout} = await execute(binary, [sim, path], {
    encoding: 'utf8',
    env: {},
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120_000,
    windowsHide: true,
  });
  const {inventory, manifests} = JSON.parse(stdout);
  if (inventory.root !== path || inventory.addons.length !== manifests.length) {
    throw new Error('Unexpected scanner payload');
  }
  const simulator = 'msfs' + sim;
  return {
    addons: inventory.addons.map((a, i) => addonRow(simulator, a, manifests[i])),
    airports: inventory.addons.flatMap(a =>
      a.airports.map(p => observation(simulator, a.folder, p))
    ),
    incompleteAirportFolders: inventory.addons
      .filter(a => a.incomplete)
      .map(a => a.folder),
    warnings: inventory.warnings.map(warning),
  };
}
