import type {SimulatorId, SimulatorInventory} from '@flightsim-things/contract';

export const simulatorLabel = (simulator: SimulatorId) =>
  simulator === 'msfs2020' ? 'MSFS 2020' : 'MSFS 2024';

export const hasCurrentScan = (
  inventory: SimulatorInventory
): inventory is SimulatorInventory & {
  communityPath: string;
  scannedPath: string;
  scannedAt: string;
} =>
  Boolean(
    inventory.communityPath?.trim() &&
    inventory.scannedAt &&
    inventory.scannedPath === inventory.communityPath
  );
