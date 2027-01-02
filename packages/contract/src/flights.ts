import type {Addon, SimulatorInventory} from './index.js';

export const flightFields = [
  'departure',
  'arrival',
  'aircraftType',
  'callSign',
  'route',
] as const;

export function normalizeFlightField(value: string) {
  return value.trim().toUpperCase();
}

export function normalizeAirportCode(value: unknown) {
  const code = typeof value === 'string' ? value.trim() : '';
  return /^[a-z0-9]{3,8}$/i.test(code) ? code.toUpperCase() : undefined;
}

export function flightFieldError(field: (typeof flightFields)[number], value: string) {
  const text = value.trim();
  switch (field) {
    case 'departure':
    case 'arrival':
      return normalizeAirportCode(text)
        ? undefined
        : 'Enter an airport code with 3 to 8 letters or digits.';
    case 'aircraftType':
      return /^[a-z0-9]{2,4}$/i.test(text)
        ? undefined
        : 'Enter a 2 to 4 character aircraft code.';
    case 'callSign':
      return /^[a-z0-9][a-z0-9-]{0,11}$/i.test(text)
        ? undefined
        : 'Use up to 12 letters, digits or hyphens.';
    case 'route':
      return normalizeFlightField(text).length > 4096
        ? 'Use up to 4096 characters.'
        : undefined;
  }
}

export function pilotError(value: string) {
  return !value.trim() || value.trim().length > 100
    ? 'Enter a SimBrief Pilot ID or username.'
    : undefined;
}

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

export function plannerChoices(inventory: SimulatorInventory) {
  const airports = new Map<string, string | null>();
  if (!hasCurrentScan(inventory)) {
    return {airports, aircraft: [], liveries: []};
  }
  const {addons} = inventory;
  for (const airport of inventory.airports) {
    const code = airport.icaoCode?.trim().toUpperCase();
    if (!code || !/^[A-Z]{4}$/.test(code) || airports.get(code)) {
      continue;
    }
    const iata = airport.iataCode?.trim().toUpperCase();
    airports.set(code, iata && /^[A-Z]{3}$/.test(iata) ? iata : null);
  }
  const installedLiveries = addons.filter(
    addon => addon.contentType?.toUpperCase() === 'LIVERY'
  );
  const matched = new Set<Addon>();
  const aircraft = addons.filter(addon => {
    if (addon.contentType?.toUpperCase() !== 'AIRCRAFT') {
      return false;
    }
    const matches = compatibleLiveries(addon, installedLiveries);
    for (const livery of matches) {
      matched.add(livery);
    }
    return matches.length > 0;
  });
  return {
    airports,
    aircraft,
    liveries: installedLiveries.filter(item => matched.has(item)),
  };
}

const modelCodes = new Map([
  ['737-700', 'B737'],
  ['737-800', 'B738'],
  ['737-900', 'B739'],
  ['777-300ER', 'B77W'],
  ['787-8', 'B788'],
  ['787-9', 'B789'],
  ['787-10', 'B78X'],
  ['A350-900', 'A359'],
  ['A350-1000', 'A35K'],
  ['A380-800', 'A388'],
  ['A319NEO', 'A19N'],
  ['A320NEO', 'A20N'],
  ['A321NEO', 'A21N'],
]);

const aircraftCodes = new Set([
  ...modelCodes.values(),
  'A318',
  'A319',
  'A320',
  'A321',
  'A332',
  'A333',
  'A339',
  'A346',
  'B38M',
  'B39M',
  'B744',
  'B748',
  'B752',
  'B763',
  'B772',
  'B77L',
  'C152',
  'C172',
  'E170',
  'E190',
]);

export function packageAircraftType(name: string) {
  const title = name
    .toUpperCase()
    .replace(/(A32[01]|A319)[ -]NEO/g, '$1NEO')
    .replace(/(A32[01]|A319)(?:[ -]?CEO|-[12]00)\b/g, '$1')
    .replace(/B?737[ -]?MAX[ -]?([89])\b/g, 'B3$1M');
  const codes = new Set<string>();
  for (const word of title.split(/[^A-Z0-9-]+/)) {
    const code = modelCodes.get(word.replace(/^B(?=7)/, '')) ?? word;
    if (aircraftCodes.has(code)) {
      codes.add(code);
    }
  }
  return codes.size === 1 ? codes.values().next().value : undefined;
}

function matchesAircraftContainer(aircraft: Addon, livery: Addon) {
  return (
    livery.aircraftContainers === null ||
    livery.aircraftContainers.some(target =>
      aircraft.aircraftContainers?.includes(target)
    )
  );
}

export function isCompatibleLivery(
  aircraft: Addon,
  livery: Addon,
  suggestedType?: string
) {
  if (!matchesAircraftContainer(aircraft, livery)) {
    return false;
  }
  const planeType = packageAircraftType(aircraft.name);
  const liveryType = packageAircraftType(livery.name);
  const type = suggestedType ?? planeType ?? liveryType;
  return (!planeType || planeType === type) && (!liveryType || liveryType === type);
}

export function compatibleLiveries(aircraft: Addon, liveries: Addon[]) {
  return liveries.filter(livery => isCompatibleLivery(aircraft, livery));
}
