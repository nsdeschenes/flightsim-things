import {
  collectAirportMatches,
  lookupResult,
  type AirportCode,
  type AirportMatches,
} from '../../packages/electron/src/airport-pages.ts';

// Two consecutive provider pages, one item per page. Identity, code and name are the only relevant fields.
export type Row = 'exact' | 'duplicate' | 'conflict' | 'second' | 'fuzzy' | 'noId';

function row(value: Row) {
  return {
    id: value === 'noId' ? undefined : value === 'second' ? 'b' : 'a',
    icaoCode: value === 'fuzzy' ? 'KBBB' : 'KAAA',
    name: value === 'conflict' ? 'Y' : 'X',
  };
}
let expected = 'unmatched';
let actual = 'unmatched';

export function pages(a: Row, b: Row) {
  const matches: AirportMatches = {
    byId: new Map(),
    unidentified: [],
    conflictingIdentity: false,
  };
  const lookup: AirportCode = {field: 'icaoCode', code: 'KAAA'};
  collectAirportMatches(matches, [row(a)], lookup);
  collectAirportMatches(matches, [row(b)], lookup);
  actual = lookupResult(matches).kind;
  if (a === 'fuzzy' || b === 'fuzzy') {
    expected = a === b ? 'unmatched' : 'matched';
    return;
  }
  const same =
    (a === b ||
      (a === 'exact' && b === 'duplicate') ||
      (b === 'exact' && a === 'duplicate')) &&
    a !== 'noId';
  expected = same ? 'matched' : 'ambiguous';
}

export const exactAndUnambiguous = () => actual === expected;
