import {normalizeAirportCode} from '@flightsim-things/contract/flights';
import type {Airport, SimulatorId, SimulatorInventory} from '@flightsim-things/contract';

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

function airportLabel(matches: Airport[]) {
  const name = matches.find(match => match.name)?.name ?? matches[0].folderName;
  const simulators = new Set(matches.map(match => simulatorLabel(match.simulator)));
  return [name, ...simulators].join(' · ');
}

function matchesAirportAlias(airport: Airport, query: string) {
  return (
    airport.iataCode?.toUpperCase().includes(query) ||
    airport.name?.toUpperCase().includes(query)
  );
}

export function flightAirports(scans: SimulatorInventory[]) {
  const airports = scans.flatMap(scan => scan.airports);
  const groups = Map.groupBy(airports, airport => normalizeAirportCode(airport.icaoCode));
  const byCode = new Map<string, string>();
  for (const [code, matches] of groups) {
    if (code) {
      byCode.set(code, airportLabel(matches));
    }
  }
  const codes = [...byCode.keys()].sort();
  return {
    byCode,
    suggestions(query: string) {
      return codes
        .filter(
          code =>
            code.includes(query) ||
            groups.get(code)?.some(airport => matchesAirportAlias(airport, query))
        )
        .slice(0, 12);
    },
  };
}

export type FlightAirports = ReturnType<typeof flightAirports>;
