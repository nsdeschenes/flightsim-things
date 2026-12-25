import {cp, mkdtemp, readdir, rm, stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {sql} from 'drizzle-orm';
import {drizzle} from 'drizzle-orm/tursodatabase/database';
import {migrate} from 'drizzle-orm/tursodatabase/migrator';
import {Effect} from 'effect';
import {expect, test} from 'vitest';

import {DatabaseError, openDatabase} from './index.js';
import {addons} from './schema.js';

const addon = {
  simulator: 'msfs2020' as const,
  folderName: 'sample-aircraft',
  folderPath: '/Community/sample-aircraft',
  name: 'Sample Aircraft',
  version: '1.0.0',
  creator: 'Test Creator',
  contentType: 'AIRCRAFT',
  manifestJson: '{"title":"Sample Aircraft"}',
};

test('lazily migrates once, closes its scope, and preserves inventory across connections', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'flightsim-db-'));
  const path = join(directory, 'test.sqlite');
  try {
    const acquisition = openDatabase(path);
    await expect(stat(path)).rejects.toMatchObject({code: 'ENOENT'});
    const first = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const database = yield* acquisition;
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
            expect.objectContaining({
              name: expect.stringMatching(/^\d{14}_addon-library$/),
              hash: expect.stringMatching(/^[a-f0-9]{64}$/),
            }),
            expect.objectContaining({
              name: expect.stringMatching(/^\d{14}_airport-metadata$/),
              hash: expect.stringMatching(/^[a-f0-9]{64}$/),
            }),
            expect.objectContaining({
              name: expect.stringMatching(/^\d{14}_flights$/),
              hash: expect.stringMatching(/^[a-f0-9]{64}$/),
            }),
            expect.objectContaining({
              name: expect.stringMatching(/^\d{14}_airport-name-source$/),
              hash: expect.stringMatching(/^[a-f0-9]{64}$/),
            }),
            expect.objectContaining({
              name: expect.stringMatching(/^\d{14}_airport-iata-source$/),
              hash: expect.stringMatching(/^[a-f0-9]{64}$/),
            }),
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
            addons: [addon],
            airports: [],
          });
          expect(
            yield* Effect.promise(() =>
              second.db.all(sql`SELECT * FROM __drizzle_migrations`)
            )
          ).toEqual(first.migrations);
        })
      )
    );
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});

test('upgrading keeps XML names editable after metadata-only enrichment', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'flightsim-upgrade-'));
  const path = join(directory, 'test.sqlite');
  try {
    const source = join(import.meta.dirname, '../drizzle');
    const migrationsFolder = join(directory, 'legacy');
    for (const name of await readdir(source)) {
      if (name < '20261222203806_airport-name-source') {
        await cp(join(source, name), join(migrationsFolder, name), {recursive: true});
      }
    }
    const legacy = drizzle(path);
    try {
      await migrate(legacy, {migrationsFolder});
      await legacy.insert(addons).values(addon);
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
          const {airports} = yield* database.getInventory('msfs2020');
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
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});

test('returns typed connection failures', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'flightsim-db-'));
  try {
    const error = await Effect.runPromise(
      Effect.scoped(openDatabase(join(directory, 'missing', 'test.sqlite'))).pipe(
        Effect.flip
      )
    );
    expect(error).toBeInstanceOf(DatabaseError);
    expect(error._tag).toBe('DatabaseError');
    expect(error.operation).toBe('connect');
    expect(error.cause).toBeDefined();
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});

test('rolls back a failed inventory replacement and keeps the connection usable', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'flightsim-db-'));
  try {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const database = yield* openDatabase(join(directory, 'test.sqlite'));
          yield* database.saveCommunityPath('msfs2020', '/Community');
          const previous = yield* database.replaceInventory('msfs2020', '/Community', [
            addon,
          ]);
          const failure = yield* database
            .replaceInventory('msfs2020', '/Broken', [{...addon, name: 'Partial'}, addon])
            .pipe(Effect.flip);
          expect(failure).toBeInstanceOf(DatabaseError);
          expect(failure.operation).toBe('insert addon');
          expect(yield* database.getInventory('msfs2020')).toEqual(previous);
          yield* database.saveCommunityPath('msfs2020', '/Updated');
          expect((yield* database.getInventory('msfs2020')).communityPath).toBe(
            '/Updated'
          );
        })
      )
    );
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});

test('serializes concurrent inventory transactions on the shared connection', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'flightsim-db-'));
  try {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const database = yield* openDatabase(join(directory, 'test.sqlite'));
          const nextAddon = {...addon, simulator: 'msfs2024' as const};
          const inventories = yield* Effect.all(
            [
              database.replaceInventory('msfs2020', '/Community/2020', [addon]),
              database.replaceInventory('msfs2024', '/Community/2024', [nextAddon]),
            ],
            {concurrency: 'unbounded'}
          );
          expect(inventories.map(inventory => inventory.addons)).toEqual([
            [addon],
            [nextAddon],
          ]);
          expect(yield* database.getLibrary()).toEqual(inventories);
        })
      )
    );
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});

test('retains airport metadata only while the installed package folder stays the same', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'flightsim-db-airport-provider-'));
  try {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const database = yield* openDatabase(join(directory, 'test.sqlite'));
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
            (yield* database.replaceInventory(
              'msfs2020',
              '/Community',
              [addon],
              [airport]
            )).airports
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
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});

test('keeps repeat flights independent across rescans and restarts', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'flightsim-db-'));
  const path = join(directory, 'test.sqlite');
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
  try {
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
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});
