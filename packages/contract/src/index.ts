import {createSelectSchema} from 'drizzle-orm/effect-schema';
import {Schema, Struct} from 'effect';

import {reasoningEfforts} from './openai.js';
import {simulators} from './simulators.js';
import type {SimulatorId} from './simulators.js';
import {addons, airports, flights} from './tables.js';

export const getFlightsChannel = 'flights:list';
export const addFlightChannel = 'flights:add';
export const setFlightStatusChannel = 'flights:set-status';
export const suggestFlightChannel = 'flights:suggest';
export const importSimBriefChannel = 'flights:import-simbrief';

export const runtimeHealthChannel = 'runtime:health';
export const addonLibraryChannel = 'addons:library';
export const saveCommunityPathChannel = 'addons:save-community-path';
export const scanAddonsChannel = 'addons:scan';
export const enrichAirportsChannel = 'airports:enrich';
export const enrichmentProgressChannel = 'airports:progress';
export const openAipKeyStatusChannel = 'openaip:key-status';
export const saveOpenAipKeyChannel = 'openaip:save-key';
export const removeOpenAipKeyChannel = 'openaip:remove-key';

export const openAiKeyStatusChannel = 'openai:key-status';
export const saveOpenAiKeyChannel = 'openai:save-key';
export const removeOpenAiKeyChannel = 'openai:remove-key';
export const openAiPreferencesChannel = 'openai:preferences';
export const saveOpenAiPreferencesChannel = 'openai:save-preferences';

export {simulators} from './simulators.js';
export type {SimulatorId} from './simulators.js';
const simulatorIdSchema = Schema.Literals(simulators);

export const flightSchema = createSelectSchema(flights).mapFields(
  Struct.map(Schema.mutableKey)
);
export const flightDraftSchema = flightSchema.mapFields(
  Struct.omit(['id', 'status', 'createdAt'])
);
export const flightsSchema = Schema.mutable(Schema.Array(flightSchema));
export type Flight = typeof flightSchema.Type;
export type FlightDraft = typeof flightDraftSchema.Type;
export type FlightStatus = Flight['status'];

export const flightRequestSchema = Schema.Union([
  Schema.Struct({simulator: simulatorIdSchema, mode: Schema.Literal('random')}),
  Schema.Struct({
    simulator: simulatorIdSchema,
    mode: Schema.Literal('departure'),
    departure: Schema.String,
  }),
  Schema.Struct({
    simulator: simulatorIdSchema,
    mode: Schema.Literal('aircraft'),
    aircraft: Schema.String,
    livery: Schema.optional(Schema.String),
  }),
]);
export type FlightRequest = typeof flightRequestSchema.Type;

export const flightSuggestionSchema = Schema.Struct({
  draft: flightDraftSchema,
  departureIata: Schema.NullOr(Schema.String),
  arrivalIata: Schema.NullOr(Schema.String),
  airline: Schema.String,
  iataCallSign: Schema.String,
  aircraftPackage: Schema.String,
  liveryPackage: Schema.String,
  rationale: Schema.String,
  source: Schema.NullOr(Schema.String),
});
export type FlightSuggestion = typeof flightSuggestionSchema.Type;

const addonSchema = createSelectSchema(addons, {
  aircraftContainers: Schema.NullOr(Schema.mutable(Schema.Array(Schema.String))),
  simulator: simulatorIdSchema,
})
  .mapFields(Struct.omit(['manifestJson']))
  .mapFields(Struct.map(Schema.mutableKey));
export type Addon = typeof addonSchema.Type;

const airportSchema = createSelectSchema(airports, {
  simulator: simulatorIdSchema,
})
  .mapFields(Struct.omit(['nameEnriched', 'iataEnriched']))
  .mapFields(Struct.map(Schema.mutableKey));
export type Airport = typeof airportSchema.Type;

export const enrichmentProgressSchema = Schema.Struct({
  checked: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  total: Schema.Int.check(Schema.isGreaterThan(0)),
}).check(Schema.makeFilter(({checked, total}) => checked <= total));
export type EnrichmentProgress = typeof enrichmentProgressSchema.Type;

const enrichmentSummarySchema = Schema.Struct({
  airports: Schema.Number,
  enriched: Schema.Number,
  unmatched: Schema.Number,
  ambiguous: Schema.Number,
  skipped: Schema.Number,
}).mapFields(Struct.map(Schema.mutableKey));
export type EnrichmentSummary = typeof enrichmentSummarySchema.Type;

export const simulatorInventorySchema = Schema.Struct({
  simulator: simulatorIdSchema,
  communityPath: Schema.NullOr(Schema.String),
  scannedPath: Schema.NullOr(Schema.String),
  scannedAt: Schema.NullOr(Schema.String),
  addons: Schema.mutable(Schema.Array(addonSchema)),
  airports: Schema.mutable(Schema.Array(airportSchema)),
}).mapFields(Struct.map(Schema.mutableKey));
export type SimulatorInventory = typeof simulatorInventorySchema.Type;

export const addonLibrarySchema = Schema.mutable(Schema.Array(simulatorInventorySchema));

export const enrichmentResultSchema = Schema.Struct({
  inventory: simulatorInventorySchema,
  summary: enrichmentSummarySchema,
}).mapFields(Struct.map(Schema.mutableKey));
export type EnrichmentResult = typeof enrichmentResultSchema.Type;

const scanWarningSchema = Schema.Struct({
  folderName: Schema.String,
  message: Schema.String,
}).mapFields(Struct.map(Schema.mutableKey));
export type ScanWarning = typeof scanWarningSchema.Type;

export const scanResultSchema = Schema.Struct({
  inventory: simulatorInventorySchema,
  warnings: Schema.mutable(Schema.Array(scanWarningSchema)),
}).mapFields(Struct.map(Schema.mutableKey));
export type ScanResult = typeof scanResultSchema.Type;

export const runtimeHealthSchema = Schema.Struct({
  status: Schema.Literal('ready'),
  database: Schema.Literal('connected'),
}).mapFields(Struct.map(Schema.mutableKey));
export type RuntimeHealth = typeof runtimeHealthSchema.Type;

export type ApiKeyProvider = 'OpenAIP' | 'OpenAI';

export const apiKeyStatusSchema = Schema.Struct({
  saved: Schema.Boolean,
  available: Schema.Boolean,
}).mapFields(Struct.map(Schema.mutableKey));
export type ApiKeyStatus = typeof apiKeyStatusSchema.Type;

export const openAiPreferencesSchema = Schema.Struct({
  reasoningEffort: Schema.Literals(reasoningEfforts),
});
export type OpenAiPreferences = typeof openAiPreferencesSchema.Type;

export interface DesktopApi {
  getOpenAipKeyStatus(): Promise<ApiKeyStatus>;
  saveOpenAipKey(key: string): Promise<ApiKeyStatus>;
  removeOpenAipKey(): Promise<ApiKeyStatus>;
  getOpenAiKeyStatus(): Promise<ApiKeyStatus>;
  saveOpenAiKey(key: string): Promise<ApiKeyStatus>;
  removeOpenAiKey(): Promise<ApiKeyStatus>;
  getOpenAiPreferences(): Promise<OpenAiPreferences>;
  saveOpenAiPreferences(preferences: OpenAiPreferences): Promise<OpenAiPreferences>;
  getRuntimeHealth(): Promise<RuntimeHealth>;
  getAddonLibrary(): Promise<SimulatorInventory[]>;
  saveCommunityPath(simulator: SimulatorId, path: string): Promise<SimulatorInventory>;
  scanAddons(simulator: SimulatorId): Promise<ScanResult>;
  enrichAirports(
    simulator: SimulatorId,
    apiKey?: string,
    onProgress?: (progress: EnrichmentProgress) => void
  ): Promise<EnrichmentResult>;
  getFlights(): Promise<Flight[]>;
  addFlight(draft: FlightDraft): Promise<Flight>;
  setFlightStatus(id: number, status: FlightStatus): Promise<Flight>;
  suggestFlight(request: FlightRequest): Promise<FlightSuggestion>;
  importSimBrief(pilot: string): Promise<FlightDraft>;
}
