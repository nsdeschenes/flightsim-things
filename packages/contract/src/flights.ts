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
