import type {
  OpenAiPreferences,
  SimulatorId,
  SimulatorInventory,
} from '@flightsim-things/contract';
import {
  mutationOptions,
  queryOptions,
  type MutationFunction,
  type QueryClient,
} from '@tanstack/react-query';
import {hasCurrentScan} from './library';

const library = queryOptions({
  queryKey: ['desktop', 'library'],
  queryFn: () => window.desktop!.getAddonLibrary(),
  enabled: Boolean(window.desktop),
});

export const desktopQueries = {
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
