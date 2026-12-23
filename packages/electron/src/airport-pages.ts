import type {AirportMetadata} from '@flightsim-things/db';

export interface AirportCode {
  field: 'icaoCode' | 'iataCode';
  code: string;
}

export interface ProviderAirport {
  id?: string;
  icaoCode?: string;
  iataCode?: string;
  name?: string;
  elevationMeters?: number;
  latitude?: number;
  longitude?: number;
}

export interface AirportPage {
  items: ProviderAirport[];
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
  nextPage?: number;
}

export type LookupResult =
  | {kind: 'matched'; metadata: AirportMetadata}
  | {kind: 'unmatched'}
  | {kind: 'ambiguous'};

function consistentPageTotal(response: AirportPage, page: number) {
  if (response.totalCount === 0) {
    return response.items.length === 0 && response.totalPages <= 1;
  }
  return (
    response.totalPages === Math.ceil(response.totalCount / response.limit) &&
    page <= response.totalPages
  );
}

function consistentPageSize(response: AirportPage, expected: AirportPage | undefined) {
  return (
    !expected ||
    (response.limit === expected.limit &&
      response.totalCount === expected.totalCount &&
      response.totalPages === expected.totalPages)
  );
}

function consistentNextPage(
  nextPage: number | undefined,
  page: number,
  totalPages: number
) {
  return nextPage === undefined || (nextPage === page + 1 && nextPage <= totalPages);
}

export function validatePagination(
  response: AirportPage,
  page: number,
  expected: AirportPage | undefined
) {
  if (
    response.page !== page ||
    response.items.length > response.limit ||
    !consistentPageSize(response, expected) ||
    !consistentPageTotal(response, page) ||
    !consistentNextPage(response.nextPage, page, response.totalPages)
  ) {
    throw new Error(
      'OpenAIP returned inconsistent pagination. No airports were updated.'
    );
  }
}

function metadataFor(airport: ProviderAirport, lookup: AirportCode): AirportMetadata {
  const metadata: AirportMetadata = {};
  if (lookup.field === 'icaoCode' && airport.iataCode !== undefined) {
    metadata.iataCode = airport.iataCode;
  }
  if (lookup.field === 'iataCode' && airport.icaoCode !== undefined) {
    metadata.icaoCode = airport.icaoCode;
  }
  if (airport.name?.trim()) {
    metadata.name = airport.name.trim();
  }
  if (airport.elevationMeters !== undefined) {
    metadata.elevationMeters = airport.elevationMeters;
  }
  if (airport.latitude !== undefined && airport.longitude !== undefined) {
    metadata.latitude = airport.latitude;
    metadata.longitude = airport.longitude;
  }
  return metadata;
}

export type AirportMatches = {
  byId: Map<string, AirportMetadata>;
  unidentified: AirportMetadata[];
  conflictingIdentity: boolean;
};

export function collectAirportMatches(
  matches: AirportMatches,
  airports: ProviderAirport[],
  lookup: AirportCode
) {
  for (const airport of airports) {
    if (airport[lookup.field] !== lookup.code) {
      continue;
    }
    const metadata = metadataFor(airport, lookup);
    if (!airport.id) {
      matches.unidentified.push(metadata);
      continue;
    }
    const previous = matches.byId.get(airport.id);
    if (previous) {
      matches.conflictingIdentity ||=
        JSON.stringify(previous) !== JSON.stringify(metadata);
    } else {
      matches.byId.set(airport.id, metadata);
    }
  }
}

export function lookupResult(matches: AirportMatches): LookupResult {
  const candidates = [...matches.byId.values(), ...matches.unidentified];
  if (matches.conflictingIdentity || candidates.length > 1) {
    return {kind: 'ambiguous'};
  }
  return candidates[0] ? {kind: 'matched', metadata: candidates[0]} : {kind: 'unmatched'};
}
