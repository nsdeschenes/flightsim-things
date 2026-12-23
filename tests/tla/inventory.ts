import type {SimulatorId, SimulatorInventory} from '../../packages/contract/src/index.ts';

export function inventory(simulator: SimulatorId): SimulatorInventory {
  return {
    simulator,
    communityPath: null,
    scannedPath: null,
    scannedAt: null,
    addons: [],
    airports: [],
  };
}

export function airport(simulator: SimulatorId) {
  return {
    simulator,
    folderName: 'folder',
    sourceKey: 'test.xml',
    icaoCode: 'KSEA',
    iataCode: 'SEA',
    name: 'Sample',
    longitude: null,
    latitude: null,
    elevationMeters: null,
  };
}
