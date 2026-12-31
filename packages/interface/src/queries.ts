import type {
  EnrichmentProgress,
  EnrichmentSummary,
  FlightDraft,
  FlightRequest,
  FlightStatus,
  OpenAiPreferences,
  SimulatorId,
  SimulatorInventory,
} from '@flightsim-things/contract';
import {
  mutationOptions,
  queryOptions,
  skipToken,
  type MutationFunction,
  type QueryClient,
} from '@tanstack/react-query';
import {hasCurrentScan} from './library';

export type RouterContext = {queryClient: QueryClient};

export function desktopLoader(read: (client: QueryClient) => Promise<unknown>[]) {
  return ({context}: {context: RouterContext}) => {
    if (window.desktop) {
      void Promise.allSettled(read(context.queryClient));
    }
  };
}

const library = queryOptions({
  queryKey: ['desktop', 'library'],
  queryFn: () => window.desktop!.getAddonLibrary(),
  enabled: Boolean(window.desktop),
});

export const desktopQueries = {
  flights: queryOptions({
    queryKey: ['desktop', 'flights'],
    queryFn: () => window.desktop!.getFlights(),
    enabled: Boolean(window.desktop),
  }),
  health: queryOptions({
    queryKey: ['desktop', 'health'],
    queryFn: () => window.desktop!.getRuntimeHealth(),
    enabled: Boolean(window.desktop),
  }),
  library,
  scannedLibrary: queryOptions({
    ...library,
    select: inventories => inventories.filter(hasCurrentScan),
  }),
  openAiPreferences: queryOptions({
    queryKey: ['desktop', 'openai-preferences'],
    queryFn: () => window.desktop!.getOpenAiPreferences(),
    enabled: Boolean(window.desktop),
  }),
};

export const apiKeys = {
  OpenAIP: {
    status: queryOptions({
      queryKey: ['desktop', 'openaip-key-status'],
      queryFn: () => window.desktop!.getOpenAipKeyStatus(),
      enabled: Boolean(window.desktop),
    }),
    save: (key: string) => window.desktop!.saveOpenAipKey(key),
    remove: () => window.desktop!.removeOpenAipKey(),
  },
  OpenAI: {
    status: queryOptions({
      queryKey: ['desktop', 'openai-key-status'],
      queryFn: () => window.desktop!.getOpenAiKeyStatus(),
      enabled: Boolean(window.desktop),
    }),
    save: (key: string) => window.desktop!.saveOpenAiKey(key),
    remove: () => window.desktop!.removeOpenAiKey(),
  },
};

export function apiKeyMutationOptions(
  queryClient: QueryClient,
  provider: keyof typeof apiKeys,
  getKey: () => string
) {
  const {status, save, remove} = apiKeys[provider];
  return mutationOptions({
    gcTime: 0,
    mutationFn: (action: 'save' | 'remove') =>
      action === 'save' ? save(getKey()) : remove(),
    onSuccess: async value => {
      await queryClient.cancelQueries({queryKey: status.queryKey});
      queryClient.setQueryData(status.queryKey, value);
    },
  });
}

export function openAiPreferencesMutationOptions(queryClient: QueryClient) {
  const {queryKey} = desktopQueries.openAiPreferences;
  return mutationOptions({
    mutationFn: (value: OpenAiPreferences) =>
      window.desktop!.saveOpenAiPreferences(value),
    onSuccess: async value => {
      await queryClient.cancelQueries({queryKey});
      queryClient.setQueryData(queryKey, value);
    },
  });
}

export const simulatorMutationOptions = <
  TData extends {inventory: SimulatorInventory},
  TVariables = void,
>(
  queryClient: QueryClient,
  simulator: SimulatorId,
  mutationFn: MutationFunction<TData, TVariables>
) =>
  mutationOptions({
    mutationKey: ['desktop', 'simulator', simulator],
    scope: {id: simulator},
    mutationFn,
    onSuccess: result => updateLibraryInventory(queryClient, result.inventory),
  });

export type EnrichmentNotice =
  | {phase: 'waiting'}
  | {phase: 'checking'; progress: EnrichmentProgress}
  | {phase: 'complete'; summary: EnrichmentSummary}
  | {phase: 'failed'; message: string};

export function enrichmentNoticeOptions(simulator: SimulatorId) {
  return queryOptions<EnrichmentNotice | null>({
    queryKey: ['desktop', 'enrichment', simulator],
    queryFn: skipToken,
    initialData: null,
  });
}

export function enrichmentMutationOptions(
  queryClient: QueryClient,
  simulator: SimulatorId
) {
  const {queryKey} = enrichmentNoticeOptions(simulator);
  const notify = (notice: EnrichmentNotice) => {
    queryClient.setQueryData(queryKey, notice);
  };
  return mutationOptions({
    ...simulatorMutationOptions(queryClient, simulator, (request: {apiKey?: string}) => {
      // The mutation cache retains variables after Settings unmounts.
      const {apiKey} = request;
      delete request.apiKey;
      return window.desktop!.enrichAirports(simulator, apiKey, progress =>
        notify({phase: 'checking', progress})
      );
    }),
    onMutate: () => notify({phase: 'waiting'}),
    onSettled: (result, error) => {
      if (result) {
        notify({phase: 'complete', summary: result.summary});
      } else if (error) {
        notify({phase: 'failed', message: error.message});
      }
    },
  });
}

async function updateLibraryInventory(
  queryClient: QueryClient,
  inventory: SimulatorInventory
) {
  await queryClient.cancelQueries({queryKey: desktopQueries.library.queryKey});
  queryClient.setQueryData(
    desktopQueries.library.queryKey,
    (current: SimulatorInventory[] | undefined) =>
      current?.map(item => (item.simulator === inventory.simulator ? inventory : item))
  );
}

export const importSimBriefOptions = mutationOptions({
  mutationFn: (pilot: string) => window.desktop!.importSimBrief(pilot),
  gcTime: 0,
});

export const suggestFlightOptions = mutationOptions({
  mutationFn: (request: FlightRequest) => window.desktop!.suggestFlight(request),
  gcTime: 0,
});

async function refreshFlights(client: QueryClient) {
  const {queryKey} = desktopQueries.flights;
  await client.cancelQueries({queryKey});
  await client.invalidateQueries({queryKey});
}

export function addFlightOptions(client: QueryClient) {
  return mutationOptions({
    mutationFn: (draft: FlightDraft) => window.desktop!.addFlight(draft),
    onSuccess: () => refreshFlights(client),
  });
}

export function setFlightStatusOptions(client: QueryClient, id: number) {
  return mutationOptions({
    mutationFn: (status: FlightStatus) => window.desktop!.setFlightStatus(id, status),
    onSuccess: () => refreshFlights(client),
  });
}
