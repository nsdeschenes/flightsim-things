import {contextBridge, ipcRenderer} from 'electron';
import {Schema} from 'effect';

import {
  addonLibraryChannel,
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
};
contextBridge.exposeInMainWorld('desktop', desktop);
