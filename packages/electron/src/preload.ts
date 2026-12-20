import {contextBridge, ipcRenderer} from 'electron';
import {Schema} from 'effect';

import {
  addonLibraryChannel,
  getFlightsChannel,
  addFlightChannel,
  setFlightStatusChannel,
  importSimBriefChannel,
  flightsSchema,
  flightSchema,
  flightDraftSchema,
  addonLibrarySchema,
  enrichAirportsChannel,
  enrichmentResultSchema,
  openAipKeyStatusChannel,
  apiKeyStatusSchema,
  saveOpenAipKeyChannel,
  removeOpenAipKeyChannel,
  openAiKeyStatusChannel,
  saveOpenAiKeyChannel,
  removeOpenAiKeyChannel,
  openAiPreferencesSchema,
  openAiPreferencesChannel,
  saveOpenAiPreferencesChannel,
  runtimeHealthChannel,
  runtimeHealthSchema,
  saveCommunityPathChannel,
  scanAddonsChannel,
  scanResultSchema,
  simulatorInventorySchema,
} from '@flightsim-things/contract';
import type {DesktopApi} from '@flightsim-things/contract';

function invoke<S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  channel: string,
  ...args: unknown[]
): Promise<S['Type']> {
  return ipcRenderer.invoke(channel, ...args).then(Schema.decodeUnknownPromise(schema));
}

const desktop: DesktopApi = {
  getOpenAipKeyStatus: () => invoke(apiKeyStatusSchema, openAipKeyStatusChannel),
  saveOpenAipKey: key => invoke(apiKeyStatusSchema, saveOpenAipKeyChannel, key),
  removeOpenAipKey: () => invoke(apiKeyStatusSchema, removeOpenAipKeyChannel),
  getOpenAiKeyStatus: () => invoke(apiKeyStatusSchema, openAiKeyStatusChannel),
  saveOpenAiKey: key => invoke(apiKeyStatusSchema, saveOpenAiKeyChannel, key),
  removeOpenAiKey: () => invoke(apiKeyStatusSchema, removeOpenAiKeyChannel),
  getOpenAiPreferences: () => invoke(openAiPreferencesSchema, openAiPreferencesChannel),
  saveOpenAiPreferences: preferences =>
    invoke(openAiPreferencesSchema, saveOpenAiPreferencesChannel, preferences),
  getRuntimeHealth: () => invoke(runtimeHealthSchema, runtimeHealthChannel),
  getAddonLibrary: () => invoke(addonLibrarySchema, addonLibraryChannel),
  saveCommunityPath: (simulator, path) =>
    invoke(simulatorInventorySchema, saveCommunityPathChannel, simulator, path),
  scanAddons: simulator => invoke(scanResultSchema, scanAddonsChannel, simulator),
  enrichAirports: (simulator, apiKey) =>
    invoke(enrichmentResultSchema, enrichAirportsChannel, simulator, apiKey),
  getFlights: () => invoke(flightsSchema, getFlightsChannel),
  addFlight: draft => invoke(flightSchema, addFlightChannel, draft),
  setFlightStatus: (id, status) =>
    invoke(flightSchema, setFlightStatusChannel, id, status),
  importSimBrief: pilot =>
    invoke(flightDraftSchema, importSimBriefChannel, pilot).catch(error => {
      const prefix = `Error invoking remote method '${importSimBriefChannel}': Error: `;
      if (error instanceof Error && error.message.startsWith(prefix)) {
        throw new Error(error.message.slice(prefix.length));
      }
      throw error;
    }),
};
contextBridge.exposeInMainWorld('desktop', desktop);
