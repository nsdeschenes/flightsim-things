import {fileURLToPath} from 'node:url';

import {connect} from '@tursodatabase/database';
import {and, defineRelations, desc, eq, getColumns, isNull} from 'drizzle-orm';
import {drizzle} from 'drizzle-orm/tursodatabase/database';
import {migrate} from 'drizzle-orm/tursodatabase/migrator';
import {Array, Effect, Semaphore, Struct} from 'effect';
import type {Scope} from 'effect';

import {simulators} from '@flightsim-things/contract';
import type {
  Addon,
  Airport,
  Flight,
  FlightDraft,
  FlightStatus,
  SimulatorId,
  SimulatorInventory,
} from '@flightsim-things/contract';

import * as schema from './schema.js';

export type ScannedAddon = typeof schema.addons.$inferSelect;

// Even the widest insert (11 airport columns) stays below 999 bind parameters.
const insertBatchSize = 80;

const airportColumns = Struct.omit(getColumns(schema.airports), [
  'nameEnriched',
  'iataEnriched',
]);
const enrichmentFields = [
  'simulator',
  'folderName',
  'sourceKey',
  'icaoCode',
  'iataCode',
] as const;
type StoredAirport = typeof schema.airports.$inferSelect;

export type EnrichmentAirport = Pick<Airport, (typeof enrichmentFields)[number]>;
export type AirportMetadata = Partial<
  Pick<
    Airport,
    'icaoCode' | 'iataCode' | 'name' | 'elevationMeters' | 'latitude' | 'longitude'
  >
>;
export interface AirportUpdate {
  airport: EnrichmentAirport;
  metadata: AirportMetadata;
}

export class DatabaseError extends Error {
  readonly _tag = 'DatabaseError';

  constructor(
    readonly operation: string,
    cause: unknown
  ) {
    super(`Database ${operation} failed`, {cause});
  }
}

function native<A>(operation: string, work: () => PromiseLike<A>) {
  // Turso cannot cancel in-flight queries. Wait before rollback or connection cleanup.
  return Effect.uninterruptible(
    Effect.tryPromise({
      try: () => Promise.resolve(work()),
      catch: cause => new DatabaseError(operation, cause),
    })
  );
}

function createDatabase(client: Awaited<ReturnType<typeof connect>>) {
  return drizzle({client, relations: defineRelations(schema)});
}

// SQLite's BINARY collation compares UTF-8 bytes. JS string order agrees for BMP text.
function compareText(left: string, right: string) {
  if (left === right) {
    return 0;
  }
  const supplementary = /[\u{10000}-\u{10ffff}]/u;
  if (supplementary.test(left) || supplementary.test(right)) {
    return Buffer.compare(Buffer.from(left), Buffer.from(right));
  }
  return left < right ? -1 : 1;
}

function airportIdentity(airport: EnrichmentAirport) {
  return and(
    eq(schema.airports.simulator, airport.simulator),
    eq(schema.airports.folderName, airport.folderName),
    eq(schema.airports.sourceKey, airport.sourceKey)
  );
}

function previousAirport(airport: Airport, folder?: Map<string, StoredAirport>) {
  const exact = folder?.get(airport.sourceKey);
  if (exact && (airport.icaoCode === null || exact.icaoCode === airport.icaoCode)) {
    return exact;
  }
  const inferred = folder?.get('#package-name-airport');
  return inferred?.icaoCode === airport.icaoCode ? inferred : undefined;
}

function mergeAirportMetadata(
  airport: Airport,
  previous: StoredAirport | undefined,
  simulator: SimulatorId
): StoredAirport {
  if (!previous) {
    return {...airport, simulator, nameEnriched: false, iataEnriched: false};
  }
  const iataEnriched = airport.iataCode === null && previous.iataEnriched;
  return {
    ...airport,
    simulator,
    icaoCode: airport.icaoCode ?? previous.icaoCode,
    iataCode: iataEnriched ? previous.iataCode : airport.iataCode,
    iataEnriched,
    name: previous.nameEnriched ? previous.name : airport.name,
    nameEnriched: previous.nameEnriched,
    elevationMeters: airport.elevationMeters ?? previous.elevationMeters,
    latitude: airport.latitude ?? previous.latitude,
    longitude: airport.longitude ?? previous.longitude,
  };
}

export function openDatabase(
  path: string
): Effect.Effect<AddonDatabase, DatabaseError, Scope.Scope> {
  return Effect.gen(function* () {
    const client = yield* Effect.acquireRelease(
      native('connect', () => connect(path)),
      client => Effect.sync(() => client.close())
    );
    const db = createDatabase(client);
    yield* native('migrate', () =>
      migrate(db, {
        migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
      })
    );
    const exclusive = Semaphore.withPermit(yield* Semaphore.make(1));

    function transaction<A>(body: Effect.Effect<A, DatabaseError>) {
      return Effect.uninterruptibleMask(restore =>
        Effect.gen(function* () {
          yield* native('begin transaction', () => db.run('BEGIN'));
          return yield* restore(body).pipe(
            Effect.flatMap(result =>
              native('commit transaction', () => db.run('COMMIT')).pipe(Effect.as(result))
            ),
            Effect.catchCause(cause =>
              native('rollback transaction', () => db.run('ROLLBACK')).pipe(
                Effect.flatMap(() => Effect.failCause(cause))
              )
            )
          );
        })
      );
    }

    function readInventoryRows(simulator?: SimulatorId) {
      return Effect.gen(function* () {
        const settings = yield* native('read settings', () =>
          db
            .select()
            .from(schema.simulatorSettings)
            .where(simulator && eq(schema.simulatorSettings.simulator, simulator))
        );
        const addons = yield* native('read addons', () => {
          const query = db
            .select(Struct.omit(getColumns(schema.addons), ['manifestJson']))
            .from(schema.addons)
            .where(simulator && eq(schema.addons.simulator, simulator));
          return simulator
            ? query.orderBy(schema.addons.name, schema.addons.folderName)
            : query;
        });
        const airports = yield* native('read airports', () =>
          db
            .select(airportColumns)
            .from(schema.airports)
            .where(simulator && eq(schema.airports.simulator, simulator))
            .orderBy(
              schema.airports.simulator,
              schema.airports.folderName,
              schema.airports.sourceKey
            )
        );
        return {settings, addons, airports};
      });
    }

    function inventory(
      simulator: SimulatorId,
      settings: typeof schema.simulatorSettings.$inferSelect | undefined,
      addons: Addon[],
      airports: Airport[]
    ): SimulatorInventory {
      return {
        simulator,
        communityPath: settings?.communityPath ?? null,
        scannedPath: settings?.scannedPath ?? null,
        scannedAt: settings?.scannedAt ?? null,
        addons,
        airports,
      };
    }

    function getInventory(simulator: SimulatorId) {
      return Effect.map(readInventoryRows(simulator), ({settings, addons, airports}) =>
        inventory(simulator, settings[0], addons, airports)
      );
    }

    function getLibrary() {
      return Effect.map(readInventoryRows(), ({settings, addons, airports}) => {
        const addonsBySimulator = Map.groupBy(addons, addon => addon.simulator);
        // Sort per simulator to avoid a global sort for large libraries.
        for (const group of addonsBySimulator.values()) {
          group.sort(
            (a, b) =>
              compareText(a.name, b.name) || compareText(a.folderName, b.folderName)
          );
        }
        const airportsBySimulator = Map.groupBy(airports, airport => airport.simulator);
        return simulators.map(simulator =>
          inventory(
            simulator,
            settings.find(row => row.simulator === simulator),
            addonsBySimulator.get(simulator) ?? [],
            airportsBySimulator.get(simulator) ?? []
          )
        );
      });
    }

    // A failed result read must roll back the mutation as well.
    function writeInventory(
      simulator: SimulatorId,
      write: Effect.Effect<void, DatabaseError>
    ) {
      return exclusive(transaction(write.pipe(Effect.andThen(getInventory(simulator)))));
    }

    return {
      db,
      checkHealth: () =>
        exclusive(native('check health', () => db.get('SELECT 1')).pipe(Effect.asVoid)),
      getFlights: () =>
        exclusive(
          native('read flights', () =>
            db.select().from(schema.flights).orderBy(desc(schema.flights.id))
          )
        ),
      addFlight: draft =>
        exclusive(
          native('add flight', async () => {
            const [flight] = await db
              .insert(schema.flights)
              .values({...draft, createdAt: new Date().toISOString()})
              .returning();
            return flight;
          })
        ),
      setFlightStatus: (id, status) =>
        exclusive(
          native('set flight status', async () => {
            const [flight] = await db
              .update(schema.flights)
              .set({status})
              .where(eq(schema.flights.id, id))
              .returning();
            if (!flight) {
              throw new Error('Flight not found.');
            }
            return flight;
          })
        ),
      getCommunityPath: simulator =>
        exclusive(
          native('read community path', async () => {
            const [settings] = await db
              .select({communityPath: schema.simulatorSettings.communityPath})
              .from(schema.simulatorSettings)
              .where(eq(schema.simulatorSettings.simulator, simulator));
            return settings?.communityPath ?? null;
          })
        ),
      getInventory: simulator => exclusive(getInventory(simulator)),
      getAirportsForEnrichment: simulator =>
        exclusive(
          native('read airports for enrichment', () =>
            db
              .select(Struct.pick(airportColumns, enrichmentFields))
              .from(schema.airports)
              .where(eq(schema.airports.simulator, simulator))
              .orderBy(schema.airports.folderName, schema.airports.sourceKey)
          )
        ),
      getLibrary: () => exclusive(getLibrary()),
      saveCommunityPath: (simulator, communityPath) =>
        writeInventory(
          simulator,
          native('save community path', () =>
            db
              .insert(schema.simulatorSettings)
              .values({simulator, communityPath})
              .onConflictDoUpdate({
                target: schema.simulatorSettings.simulator,
                set: {communityPath},
              })
          ).pipe(Effect.asVoid)
        ),
      replaceInventory: (
        simulator,
        scannedPath,
        addons,
        airports = [],
        incompleteAirportFolders = []
      ) =>
        writeInventory(
          simulator,
          Effect.gen(function* () {
            const scannedAt = new Date().toISOString();
            const previousAddons = yield* native('read previous addons', () =>
              db
                .select({
                  folderName: schema.addons.folderName,
                  folderPath: schema.addons.folderPath,
                })
                .from(schema.addons)
                .where(eq(schema.addons.simulator, simulator))
            );
            const previousFolders = new Map(
              previousAddons.map(addon => [addon.folderName, addon.folderPath])
            );
            const unchangedFolders = new Set(
              addons
                .filter(
                  addon => previousFolders.get(addon.folderName) === addon.folderPath
                )
                .map(addon => addon.folderName)
            );
            const previousAirports = yield* native('read previous airports', () =>
              db
                .select()
                .from(schema.airports)
                .where(eq(schema.airports.simulator, simulator))
            );
            yield* native('delete addons', () =>
              db.delete(schema.addons).where(eq(schema.addons.simulator, simulator))
            );
            for (const batch of Array.chunksOf(addons, insertBatchSize)) {
              const rows = batch.map(addon => ({...addon, simulator}));
              yield* native('insert addon', () => db.insert(schema.addons).values(rows));
            }
            yield* native('delete airports', () =>
              db.delete(schema.airports).where(eq(schema.airports.simulator, simulator))
            );
            const incomplete = new Set(incompleteAirportFolders);
            const airportRows: StoredAirport[] = [];
            const previousByFolder = new Map<string, Map<string, StoredAirport>>();
            for (const airport of previousAirports) {
              if (!unchangedFolders.has(airport.folderName)) {
                continue;
              }
              if (incomplete.has(airport.folderName)) {
                airportRows.push(airport);
                continue;
              }
              const folder =
                previousByFolder.get(airport.folderName) ??
                new Map<string, StoredAirport>();
              folder.set(airport.sourceKey, airport);
              previousByFolder.set(airport.folderName, folder);
            }
            for (const airport of airports) {
              const previous = previousAirport(
                airport,
                previousByFolder.get(airport.folderName)
              );
              airportRows.push(mergeAirportMetadata(airport, previous, simulator));
            }
            for (const batch of Array.chunksOf(airportRows, insertBatchSize)) {
              yield* native('insert airport', () =>
                db.insert(schema.airports).values(batch)
              );
            }
            yield* native('save scan settings', () =>
              db
                .insert(schema.simulatorSettings)
                .values({simulator, scannedPath, scannedAt})
                .onConflictDoUpdate({
                  target: schema.simulatorSettings.simulator,
                  set: {scannedPath, scannedAt},
                })
            );
          })
        ),
      applyAirportEnrichment: (simulator, updates) =>
        exclusive(
          transaction(
            Effect.gen(function* () {
              let enriched = 0;
              for (const {airport, metadata} of updates) {
                if (airport.simulator !== simulator) {
                  continue;
                }
                const changed = yield* native('enrich airport', () =>
                  db
                    .update(schema.airports)
                    .set({
                      ...metadata,
                      iataEnriched:
                        metadata.iataCode === undefined
                          ? undefined
                          : metadata.iataCode !== null,
                      nameEnriched:
                        metadata.name === undefined ? undefined : metadata.name !== null,
                    })
                    .where(
                      and(
                        airportIdentity(airport),
                        airport.icaoCode === null
                          ? isNull(schema.airports.icaoCode)
                          : eq(schema.airports.icaoCode, airport.icaoCode),
                        airport.iataCode === null
                          ? isNull(schema.airports.iataCode)
                          : eq(schema.airports.iataCode, airport.iataCode)
                      )
                    )
                    .returning({sourceKey: schema.airports.sourceKey})
                );
                enriched += changed.length;
              }
              return {enriched, inventory: yield* getInventory(simulator)};
            })
          )
        ),
    } satisfies AddonDatabase;
  });
}

export interface AddonDatabase {
  readonly db: ReturnType<typeof createDatabase>;
  checkHealth(): Effect.Effect<void, DatabaseError>;
  getFlights(): Effect.Effect<Flight[], DatabaseError>;
  addFlight(draft: FlightDraft): Effect.Effect<Flight, DatabaseError>;
  setFlightStatus(id: number, status: FlightStatus): Effect.Effect<Flight, DatabaseError>;
  getCommunityPath(simulator: SimulatorId): Effect.Effect<string | null, DatabaseError>;
  getInventory(simulator: SimulatorId): Effect.Effect<SimulatorInventory, DatabaseError>;
  getAirportsForEnrichment(
    simulator: SimulatorId
  ): Effect.Effect<EnrichmentAirport[], DatabaseError>;
  getLibrary(): Effect.Effect<SimulatorInventory[], DatabaseError>;
  saveCommunityPath(
    simulator: SimulatorId,
    communityPath: string
  ): Effect.Effect<SimulatorInventory, DatabaseError>;
  replaceInventory(
    simulator: SimulatorId,
    scannedPath: string,
    addons: ScannedAddon[],
    airports?: Airport[],
    incompleteAirportFolders?: string[]
  ): Effect.Effect<SimulatorInventory, DatabaseError>;
  applyAirportEnrichment(
    simulator: SimulatorId,
    updates: AirportUpdate[]
  ): Effect.Effect<{enriched: number; inventory: SimulatorInventory}, DatabaseError>;
}
