import {cp, mkdtempDisposable, readdir, stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {sql} from 'drizzle-orm';
import {drizzle} from 'drizzle-orm/tursodatabase/database';
import {migrate} from 'drizzle-orm/tursodatabase/migrator';
import {Effect} from 'effect';
import {expect, test, vi} from 'vitest';

import {DatabaseError, openDatabase} from './index.js';
import {addons, simulatorSettings} from './schema.js';

const inventoryAddon = {
  simulator: 'msfs2020' as const,
  folderName: 'sample-aircraft',
  folderPath: '/Community/sample-aircraft',
  name: 'Sample Aircraft',
  version: '1.0.0',
  creator: 'Test Creator',
  contentType: 'AIRCRAFT',
  aircraftContainers: ['sample_aircraft', 'sample_aircraft_cargo'],
};
const addon = {
  ...inventoryAddon,
  manifestJson: '{"title":"Sample Aircraft"}',
};

const airport = {
  simulator: 'msfs2020' as const,
  folderName: addon.folderName,
  sourceKey: 'scenery/airport.xml#airport:KAAA',
  icaoCode: 'KAAA',
  iataCode: null,
  name: 'Scanned airport',
  elevationMeters: null,
  latitude: null,
  longitude: null,
};

function migration(name: RegExp) {
  return expect.objectContaining({
    name: expect.stringMatching(name),
    hash: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
}

test('lazily migrates once, closes its scope, and preserves inventory across connections', async () => {
  await using directory = await mkdtempDisposable(join(tmpdir(), 'flightsim-db-'));
  const path = join(directory.path, 'test.sqlite');
  const acquisition = openDatabase(path);
  await expect(stat(path)).rejects.toMatchObject({code: 'ENOENT'});
  const first = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const database = yield* acquisition;
        yield* database.checkHealth();
        expect(
          yield* Effect.promise(() =>
            database.db.all(
              sql`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`
            )
          )
        ).toEqual([
          {name: '__drizzle_migrations'},
          {name: 'addons'},
          {name: 'airports'},
          {name: 'flights'},
          {name: 'simulator_settings'},
        ]);
        const migrations = yield* Effect.promise(() =>
          database.db.all(sql`SELECT * FROM __drizzle_migrations`)
        );
        expect(migrations).toEqual([
          migration(/^\d{14}_addon-library$/),
          migration(/^\d{14}_airport-metadata$/),
          migration(/^\d{14}_flights$/),
          migration(/^\d{14}_airport-name-source$/),
          migration(/^\d{14}_airport-iata-source$/),
          migration(/^\d{14}_aircraft-containers$/),
        ]);
        yield* database.saveCommunityPath('msfs2020', '/Community');
        yield* database.replaceInventory('msfs2020', '/Community', [addon]);
        return {database, migrations};
      })
    )
  );
  await expect(
    first.database.db.all(sql`SELECT * FROM __drizzle_migrations`)
  ).rejects.toThrow();
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const second = yield* openDatabase(path);
        expect(yield* second.getInventory('msfs2020')).toEqual({
          simulator: 'msfs2020',
          communityPath: '/Community',
          scannedPath: '/Community',
          scannedAt: expect.any(String),
          addons: [inventoryAddon],
          airports: [],
        });
        expect(yield* Effect.promise(() => second.db.select().from(addons))).toEqual([
          addon,
        ]);
        expect(
          yield* Effect.promise(() =>
            second.db.all(sql`SELECT * FROM __drizzle_migrations`)
          )
        ).toEqual(first.migrations);
      })
    )
  );
});

test('reads only the saved community path for the requested simulator', async () => {
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const database = yield* openDatabase(':memory:');
        expect(yield* database.getCommunityPath('msfs2020')).toBeNull();
        yield* database.replaceInventory('msfs2020', '/Scanned', [addon]);
        expect(yield* database.getCommunityPath('msfs2020')).toBeNull();
        yield* database.saveCommunityPath('msfs2020', '/Community');
        yield* database.saveCommunityPath('msfs2024', '/Other');

        const select = vi.spyOn(database.db, 'select');
        expect(yield* database.getCommunityPath('msfs2020')).toBe('/Community');
        expect(select).toHaveBeenCalledExactlyOnceWith({
          communityPath: simulatorSettings.communityPath,
        });
      })
    )
  );
});

test('reads the ordered library in three selects and ignores unsupported simulators', async () => {
  await using directory = await mkdtempDisposable(join(tmpdir(), 'flightsim-db-'));
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const database = yield* openDatabase(join(directory.path, 'test.sqlite'));
        const simulator = 'msfs2024' as const;
        const first = {...addon, simulator, folderName: 'z', name: 'First'};
        const second = {...addon, simulator, folderName: 'a'};
        const third = {...addon, simulator, folderName: 'b'};
        const bmp = {...addon, simulator, folderName: 'c', name: '\uE000'};
        const supplementary = {...addon, simulator, folderName: 'd', name: '\u{10000}'};
        const firstAirport = {...airport, simulator, folderName: 'a', sourceKey: 'a.xml'};
        const nextSource = {...firstAirport, sourceKey: 'z.xml'};
        const nextFolder = {...firstAirport, folderName: 'b'};
        yield* database.saveCommunityPath(simulator, '/Community');
        const inventory = yield* database.replaceInventory(
          simulator,
          '/Packages',
          [supplementary, third, second, bmp, first],
          [nextFolder, nextSource, firstAirport]
        );
        yield* Effect.promise(() =>
          database.db.$client.exec(`
            INSERT INTO simulator_settings (simulator) VALUES ('unknown');
            INSERT INTO addons (simulator, folderName, folderPath, name, manifestJson)
              VALUES ('unknown', 'a', '/a', 'Unknown', '{}');
            INSERT INTO airports (simulator, folderName, sourceKey)
              VALUES ('unknown', 'a', 'a.xml');
          `)
        );

        using prepare = vi.spyOn(database.db.$client, 'prepare');
        const library = yield* database.getLibrary();
        expect(
          prepare.mock.calls.filter(([query]) => /^select /i.test(query))
        ).toHaveLength(3);
        expect(library[1].addons.map(row => row.folderName)).toEqual([
          'z',
          'a',
          'b',
          'c',
          'd',
        ]);
        expect(library).toEqual([
          {
            simulator: 'msfs2020',
            communityPath: null,
            scannedPath: null,
            scannedAt: null,
            addons: [],
            airports: [],
          },
          {
            ...inventory,
            airports: [firstAirport, nextSource, nextFolder],
          },
        ]);
      })
    )
  );
});

test('upgrading keeps XML names editable after metadata-only enrichment', async () => {
  await using directory = await mkdtempDisposable(join(tmpdir(), 'flightsim-db-'));
  const path = join(directory.path, 'test.sqlite');
  const source = join(import.meta.dirname, '../drizzle');
  const migrationsFolder = join(directory.path, 'legacy');
  for (const name of await readdir(source)) {
    if (name < '20261222203806_airport-name-source') {
      await cp(join(source, name), join(migrationsFolder, name), {recursive: true});
    }
  }
  const legacy = drizzle(path);
  try {
    await migrate(legacy, {migrationsFolder});
    await legacy.run(sql`
      INSERT INTO addons (simulator, folderName, folderPath, name, manifestJson)
      VALUES (${addon.simulator}, ${addon.folderName}, ${addon.folderPath}, ${addon.name}, ${addon.manifestJson})
    `);
    await legacy.run(sql`
        INSERT INTO airports
          (simulator, folderName, sourceKey, icaoCode, name, latitude, longitude, elevationMeters)
        VALUES
          ('msfs2020', ${addon.folderName}, 'a.xml#airport:KAAA', 'KAAA', 'North', 45, -73, NULL),
          ('msfs2020', ${addon.folderName}, 'b.xml#airport:KBBB', 'KBBB', 'South', NULL, NULL, 42),
          ('msfs2020', ${addon.folderName}, 'services.spb', 'KCCC', 'Provider', NULL, NULL, NULL)
      `);
    await legacy.run(sql`UPDATE airports SET iataCode = 'AAA' WHERE icaoCode = 'KAAA'`);
  } finally {
    legacy.$client.close();
  }
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const database = yield* openDatabase(path);
        const {airports, addons} = yield* database.getInventory('msfs2020');
        expect(addons[0].aircraftContainers).toBeNull();
        const scanned = airports.map(airport => ({
          ...airport,
          iataCode: null,
          name: airport.sourceKey === 'services.spb' ? null : 'Renamed',
          latitude: null,
          longitude: null,
          elevationMeters: null,
        }));
        const result = yield* database.replaceInventory(
          'msfs2020',
          '/Community',
          [addon],
          scanned
        );
        expect(result.airports).toEqual([
          {
            ...airports[0],
            iataCode: 'AAA',
            name: 'Renamed',
            latitude: 45,
            longitude: -73,
          },
          {...airports[1], name: 'Renamed', elevationMeters: 42},
          {...airports[2], name: 'Provider'},
        ]);
      })
    )
  );
});

test('returns typed connection failures', async () => {
  await using directory = await mkdtempDisposable(join(tmpdir(), 'flightsim-db-'));
  const error = await Effect.runPromise(
    Effect.scoped(openDatabase(join(directory.path, 'missing', 'test.sqlite'))).pipe(
      Effect.flip
    )
  );
  expect(error).toBeInstanceOf(DatabaseError);
  expect(error._tag).toBe('DatabaseError');
  expect(error.operation).toBe('connect');
  expect(error.cause).toBeDefined();
});

test('rolls back a failed inventory replacement and keeps the connection usable', async () => {
  await using directory = await mkdtempDisposable(join(tmpdir(), 'flightsim-db-'));
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const database = yield* openDatabase(join(directory.path, 'test.sqlite'));
        yield* database.saveCommunityPath('msfs2020', '/Community');
        const previous = yield* database.replaceInventory('msfs2020', '/Community', [
          addon,
        ]);
        const packages = Array.from({length: 161}, (_, i) => ({
          ...addon,
          folderName: `package-${i}`,
        }));
        const failure = yield* database
          .replaceInventory('msfs2020', '/Broken', [...packages, packages[0]])
          .pipe(Effect.flip);
        expect(failure).toBeInstanceOf(DatabaseError);
        expect(failure.operation).toBe('insert addon');
        expect(yield* database.getInventory('msfs2020')).toEqual(previous);
        yield* database.saveCommunityPath('msfs2020', '/Updated');
        expect((yield* database.getInventory('msfs2020')).communityPath).toBe('/Updated');
      })
    )
  );
});

test('batches inventory inserts and rolls back earlier batches on a duplicate airport', async () => {
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const database = yield* openDatabase(':memory:');
        const packages = Array.from({length: 161}, (_, i) => ({
          ...addon,
          folderName: `scenery-${i}`,
        }));
        const airports = packages.map(({simulator, folderName}) => ({
          simulator,
          folderName,
          sourceKey: 'airport.xml',
          icaoCode: 'KAAA',
          iataCode: null,
          name: folderName,
          elevationMeters: null,
          latitude: null,
          longitude: null,
        }));
        using prepare = vi.spyOn(database.db.$client, 'prepare');
        const previous = yield* database.replaceInventory(
          'msfs2020',
          '/Community',
          packages,
          airports
        );
        const statements = prepare.mock.calls.map(([query]) => query);
        expect(
          statements.filter(sql => /^insert into "?addons\b/i.test(sql))
        ).toHaveLength(3);
        expect(
          statements.filter(sql => /^insert into "?airports\b/i.test(sql))
        ).toHaveLength(3);
        expect(previous.addons).toHaveLength(packages.length);
        expect(previous.airports).toHaveLength(airports.length);
        const failure = yield* database
          .replaceInventory('msfs2020', '/Broken', [addon], [...airports, airports[0]])
          .pipe(Effect.flip);
        expect(failure.operation).toBe('insert airport');
        expect(yield* database.getInventory('msfs2020')).toEqual(previous);
      })
    )
  );
});

test('serializes concurrent inventory transactions on the shared connection', async () => {
  await using directory = await mkdtempDisposable(join(tmpdir(), 'flightsim-db-'));
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const database = yield* openDatabase(join(directory.path, 'test.sqlite'));
        const nextAddon = {...addon, simulator: 'msfs2024' as const};
        const inventories = yield* Effect.all(
          [
            database.replaceInventory('msfs2020', '/Community/2020', [addon], [airport]),
            database.replaceInventory(
              'msfs2024',
              '/Community/2024',
              [nextAddon],
              [{...airport, simulator: 'msfs2024'}]
            ),
          ],
          {concurrency: 'unbounded'}
        );
        expect(inventories.map(inventory => inventory.addons)).toEqual([
          [inventoryAddon],
          [{...inventoryAddon, simulator: 'msfs2024'}],
        ]);
        expect(yield* database.getLibrary()).toEqual(inventories);
      })
    )
  );
});

test('retains airport metadata only while the installed package folder stays the same', async () => {
  await using directory = await mkdtempDisposable(join(tmpdir(), 'flightsim-db-'));
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const database = yield* openDatabase(join(directory.path, 'test.sqlite'));
        const metadata = {name: 'Enriched airport', elevationMeters: 120};
        const enriched = {...airport, ...metadata};
        yield* database.replaceInventory('msfs2020', '/Community', [addon], [airport]);
        yield* database.applyAirportEnrichment('msfs2020', [{airport, metadata}]);
        expect(
          (yield* database.replaceInventory(
            'msfs2020',
            '/Community',
            [addon],
            [],
            [addon.folderName]
          )).airports
        ).toEqual([enriched]);
        expect(
          (yield* database.replaceInventory('msfs2020', '/Community', [addon], [airport]))
            .airports
        ).toEqual([enriched]);
        const downloaded = {
          ...addon,
          folderPath: '/Packages/Official/Steam/sample-aircraft',
        };
        expect(
          (yield* database.replaceInventory(
            'msfs2020',
            '/Packages',
            [downloaded],
            [],
            [addon.folderName]
          )).airports
        ).toEqual([]);
        yield* database.replaceInventory('msfs2020', '/Community', [addon], [airport]);
        yield* database.applyAirportEnrichment('msfs2020', [{airport, metadata}]);
        expect(
          (yield* database.replaceInventory(
            'msfs2020',
            '/Packages',
            [downloaded],
            [airport]
          )).airports
        ).toEqual([airport]);
      })
    )
  );
});

test('keeps repeat flights independent across rescans and restarts', async () => {
  await using directory = await mkdtempDisposable(join(tmpdir(), 'flightsim-db-'));
  const path = join(directory.path, 'test.sqlite');
  const draft = {
    departure: 'KSEA',
    arrival: 'KPDX',
    aircraftType: 'A320',
    callSign: 'ASA23',
    route: 'DCT OLM DCT',
    alternate: 'KEUG',
    altitudeFt: 16000,
    distanceNm: 130,
    durationSec: 2300,
  };
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const database = yield* openDatabase(path);
        const first = yield* database.addFlight(draft);
        expect(first).toEqual({
          ...draft,
          id: 1,
          status: 'planned',
          createdAt: expect.any(String),
        });
        yield* database.addFlight({...draft, alternate: null, route: ''});
        expect(yield* database.setFlightStatus(first.id, 'inFlight')).toEqual({
          ...first,
          status: 'inFlight',
        });
        yield* database.setFlightStatus(first.id, 'completed');
        const missing = yield* database
          .setFlightStatus(999, 'completed')
          .pipe(Effect.flip);
        expect(missing.operation).toBe('set flight status');
        yield* database.replaceInventory('msfs2020', '/Community', [addon]);
      })
    )
  );
  const flights = await Effect.runPromise(
    Effect.scoped(
      openDatabase(path).pipe(Effect.flatMap(database => database.getFlights()))
    )
  );
  expect(flights).toEqual([
    {
      ...draft,
      id: 2,
      alternate: null,
      route: '',
      status: 'planned',
      createdAt: expect.any(String),
    },
    {...draft, id: 1, status: 'completed', createdAt: expect.any(String)},
  ]);
});
