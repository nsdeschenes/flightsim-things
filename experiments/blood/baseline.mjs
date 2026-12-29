// Node 24 strips the TypeScript. Resolve the source tree's emitted .js imports
// without modifying it, bundling it, or measuring module startup inside a sample.
import {readFileSync} from 'node:fs';
import {createRequire, registerHooks} from 'node:module';
import {join} from 'node:path';
import {scanWithWorker} from './worker.mjs';

const shell = new URL('../../packages/electron/', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (
      context.parentURL?.startsWith(new URL('src/', shell).href) &&
      specifier.startsWith('.') &&
      specifier.endsWith('.js')
    ) {
      return next(specifier.slice(0, -3) + '.ts', context);
    }
    return next(specifier, context);
  },
});

const {Effect} = await import(createRequire(shell).resolve('effect'));
const {openDatabase} = await import('../../packages/db/dist/index.js');
const {scanCommunityDirectory, createAddonLibrary} =
  await import('../../packages/electron/src/addons.ts');
const {prepareInventory} = await import('../../packages/interface/src/library.ts');
const {importSimBrief} = await import('../../packages/electron/src/simbrief.ts');

function project({inventory, warnings}) {
  return {
    root: inventory.scannedPath,
    addons: inventory.addons.map(a => ({
      folder: a.folderName,
      path: a.folderPath,
      title: a.name,
      creator: a.creator ?? '',
      version: a.version ?? '',
      content: a.contentType ?? '',
      airports: inventory.airports
        .filter(p => p.folderName === a.folderName)
        .map(p => ({
          key: p.sourceKey,
          icao: p.icaoCode,
          iata: p.iataCode ?? '',
          name: p.name ?? '',
        })),
    })),
    warnings: warnings.map(w => w.folderName),
  };
}

function search(inventory) {
  const {rows} = prepareInventory(inventory);
  let hits = 0;
  for (const q of ['demo', 'ks', 'montreal', 'livery', 'aircraft', 'absent']) {
    hits += rows.filter(row => row.search.includes(q)).length;
  }
  return hits;
}

const plan = Effect.fn(function* (dir) {
  const raw = readFileSync(dir, 'utf8');
  const p = yield* importSimBrief('test', async () => Response.json(JSON.parse(raw)));
  return {
    departure: p.departure,
    arrival: p.arrival,
    callsign: p.callSign,
    aircraft: p.aircraftType,
    route: p.route,
    alternate: p.alternate ?? '',
    duration: p.durationSec,
    distance: p.distanceNm,
    altitude: p.altitudeFt,
  };
});

function readBatch(sim, path, binary) {
  if (binary) {
    return Effect.promise(() => scanWithWorker(binary, sim, path));
  }
  return scanCommunityDirectory('msfs' + sim, path);
}

const checkWorker = Effect.fn(function* (db, sim, path, binary) {
  const batch = yield* readBatch(sim, path, binary);
  for (const row of batch.addons) {
    if (
      row.manifestJson !== readFileSync(join(row.folderPath, 'manifest.json'), 'utf8')
    ) {
      throw new Error('Worker changed the original manifest text');
    }
  }
  const inventory = yield* db.replaceInventory(
    'msfs' + sim,
    path,
    batch.addons,
    batch.airports,
    batch.incompleteAirportFolders
  );
  return project({inventory, warnings: batch.warnings});
});

const measure = Effect.fn(function* (db, sim, path, count, binary) {
  const simulator = 'msfs' + sim;
  const rows = [];
  for (let i = 0; i < Number(count); i++) {
    const start = process.hrtime.bigint();
    const batch = yield* readBatch(sim, path, binary);
    const scanned = process.hrtime.bigint();
    const inv = yield* db.replaceInventory(
      simulator,
      path,
      batch.addons,
      batch.airports,
      batch.incompleteAirportFolders
    );
    const read = process.hrtime.bigint();
    const hits = search(inv);
    const end = process.hrtime.bigint();
    rows.push({
      scan_ns: Number(scanned - start),
      write_read_ns: Number(read - scanned),
      filter_ns: Number(end - read),
      packages: inv.addons.length,
      airports: inv.airports.length,
      warnings: batch.warnings.length,
      hits,
    });
  }
  return rows;
});

function run([mode, dir, sim, path, count, binary]) {
  const simulator = 'msfs' + sim;
  return Effect.scoped(
    Effect.gen(function* () {
      if (mode === 'plan') {
        return yield* plan(dir);
      }
      const db = yield* openDatabase(join(dir, 'baseline.sqlite'));
      const api = createAddonLibrary(db);
      yield* api.saveCommunityPath(simulator, path);
      if (mode === 'scan') {
        return project(yield* api.scan(simulator));
      }
      if (mode === 'worker') {
        return yield* checkWorker(db, sim, path, binary);
      }
      return yield* measure(db, sim, path, count, binary);
    })
  );
}

const commands = JSON.parse(readFileSync(0, 'utf8'));
for (const command of commands) {
  try {
    console.log(JSON.stringify(await Effect.runPromise(run(command))));
  } catch (error) {
    if (command[0] !== 'plan') {
      throw error;
    }
    console.log(JSON.stringify({error: String(error)}));
  }
}
