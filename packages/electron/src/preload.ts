import {contextBridge, ipcRenderer} from 'electron';
import {Option, Schema} from 'effect';

import {
  addonLibraryChannel,
  getFlightsChannel,
  addFlightChannel,
  setFlightStatusChannel,
  importSimBriefChannel,
  suggestFlightChannel,
  flightSuggestionSchema,
  flightsSchema,
  flightSchema,
  flightDraftSchema,
  addonLibrarySchema,
  enrichAirportsChannel,
  enrichmentProgressChannel,
  enrichmentProgressSchema,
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

function invokeError(channel: string, error: unknown): never {
  const prefix = `Error invoking remote method '${channel}': `;
  if (error instanceof Error && error.message.startsWith(prefix)) {
    throw new Error(error.message.slice(prefix.length).replace(/^\w*Error: /, ''));
  }
  throw error;
}

const decodeProgress = Schema.decodeUnknownOption(enrichmentProgressSchema);

const enrichAirports: DesktopApi['enrichAirports'] = async (
  simulator,
  apiKey,
  onProgress
) => {
  const requestId = onProgress ? crypto.randomUUID() : undefined;
  const receive = (_event: Electron.IpcRendererEvent, id: unknown, data: unknown) => {
    if (id === requestId) {
      const progress = decodeProgress(data);
      if (Option.isSome(progress)) {
        onProgress?.(progress.value);
      }
    }
  };
  if (onProgress) {
    ipcRenderer.on(enrichmentProgressChannel, receive);
  }
  try {
    return await invoke(
      enrichmentResultSchema,
      enrichAirportsChannel,
      simulator,
      apiKey,
      ...(requestId ? [requestId] : [])
    );
  } catch (error) {
    invokeError(enrichAirportsChannel, error);
  } finally {
    if (onProgress) {
      ipcRenderer.off(enrichmentProgressChannel, receive);
    }
  }
};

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
  enrichAirports,
  getFlights: () => invoke(flightsSchema, getFlightsChannel),
  addFlight: draft => invoke(flightSchema, addFlightChannel, draft),
  setFlightStatus: (id, status) =>
    invoke(flightSchema, setFlightStatusChannel, id, status),
  importSimBrief: pilot =>
    invoke(flightDraftSchema, importSimBriefChannel, pilot).catch(error =>
      invokeError(importSimBriefChannel, error)
    ),
  suggestFlight: request =>
    invoke(flightSuggestionSchema, suggestFlightChannel, request).catch(error =>
      invokeError(suggestFlightChannel, error)
    ),
};
contextBridge.exposeInMainWorld('desktop', desktop);
