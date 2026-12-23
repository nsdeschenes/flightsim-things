import type {Airport, SimulatorId} from '@flightsim-things/contract';
import type {airports} from './schema.js';

export type StoredAirport = typeof airports.$inferSelect;

export function mergeAirportMetadata(
  airport: Airport,
  previous: StoredAirport | undefined,
  simulator: SimulatorId
): StoredAirport {
  if (!previous) {
    return {...airport, simulator, nameEnriched: false};
  }
  return {
    ...airport,
    simulator,
    icaoCode: airport.icaoCode ?? previous.icaoCode,
    iataCode: airport.iataCode ?? previous.iataCode,
    name: previous.nameEnriched ? previous.name : airport.name,
    nameEnriched: previous.nameEnriched,
    elevationMeters: airport.elevationMeters ?? previous.elevationMeters,
    latitude: airport.latitude ?? previous.latitude,
    longitude: airport.longitude ?? previous.longitude,
  };
}
