import {normalizeAirportCode} from '@flightsim-things/contract/flights';
import type {
  Addon,
  Airport,
  SimulatorId,
  SimulatorInventory,
} from '@flightsim-things/contract';

export const simulatorLabel = (simulator: SimulatorId) =>
  simulator === 'msfs2020' ? 'MSFS 2020' : 'MSFS 2024';

export function countLabel(
  count: number,
  noun: 'installation' | 'map location' | 'package'
) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function simulatorOptions(inventories: {simulator: SimulatorId}[]) {
  return {
    all: 'All simulators',
    ...Object.fromEntries(
      inventories.map(({simulator}) => [simulator, simulatorLabel(simulator)])
    ),
  };
}

export const enrichmentControlId = (simulator: SimulatorId) =>
  `enrich-airports-${simulator}`;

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
      const matchesCode = (code: string) =>
        code.includes(query) ||
        groups.get(code)?.some(airport => matchesAirportAlias(airport, query));
      const matches: string[] = [];
      for (const code of codes) {
        if (matchesCode(code)) {
          matches.push(code);
          if (matches.length === 12) {
            break;
          }
        }
      }
      return matches;
    },
  };
}

export type FlightAirports = ReturnType<typeof flightAirports>;

export function flightDuration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes} min`;
}

export type AddonType = 'Aircraft' | 'Airport' | 'Livery' | 'Scenery' | 'Other';
export type LibraryRow = {
  addon: Addon;
  airports: Airport[];
  type: AddonType;
  search: string;
};

const contentTypes = new Map<string, AddonType>([
  ['AIRCRAFT', 'Aircraft'],
  ['LIVERY', 'Livery'],
  ['SCENERY', 'Scenery'],
]);

function category(addon: Addon, airports: Airport[]): AddonType {
  if (airports.length) {
    return 'Airport';
  }
  return contentTypes.get(addon.contentType?.toUpperCase() ?? '') ?? 'Other';
}

export function prepareInventory(inventory: SimulatorInventory) {
  const byFolder = Map.groupBy(inventory.airports, airport => airport.folderName);
  const rows = inventory.addons.map((addon): LibraryRow => {
    const airports = byFolder.get(addon.folderName) ?? [];
    const type = category(addon, airports);
    const search = [
      addon.name,
      addon.folderName,
      addon.creator,
      addon.version,
      addon.contentType,
      type,
      ...airports.flatMap(a => [a.icaoCode, a.iataCode, a.name]),
    ]
      .join(' ')
      .toLowerCase();
    return {addon, airports, type, search};
  });
  return {simulator: inventory.simulator, rows};
}
