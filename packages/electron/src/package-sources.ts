import type {SimulatorId} from '@flightsim-things/contract';

export const sourceNames: Record<SimulatorId, string[]> = {
  msfs2020: ['Community', 'Official'],
  msfs2024: ['Community2024', 'Community', 'Official2024', 'Official2020'],
};

export function isScenery(contentType: string | null) {
  return contentType?.toUpperCase() === 'SCENERY';
}
