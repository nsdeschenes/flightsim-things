import type {SimulatorId, SimulatorInventory} from '@flightsim-things/contract';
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
  keyStatus: queryOptions({
    queryKey: ['desktop', 'openaip-key-status'],
    queryFn: () => window.desktop!.getOpenAipKeyStatus(),
    enabled: Boolean(window.desktop),
  }),
};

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
