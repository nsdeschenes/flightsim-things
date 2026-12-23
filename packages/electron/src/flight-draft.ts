import type {FlightDraft} from '@flightsim-things/contract';
import {
  flightFieldError,
  flightFields,
  normalizeAirportCode,
  normalizeFlightField,
} from '@flightsim-things/contract/flights';

export function normalizeDraft(draft: FlightDraft, preview: boolean) {
  for (const field of flightFields) {
    if (preview && field === 'callSign' && !draft.callSign.trim()) {
      draft.callSign = '';
      continue;
    }
    const error = flightFieldError(field, draft[field]);
    if (error) {
      throw new Error(error);
    }
    draft[field] = normalizeFlightField(draft[field]);
  }
  const alternate = normalizeAirportCode(draft.alternate);
  if (draft.alternate?.trim() && !alternate) {
    throw new Error('Invalid alternate airport.');
  }
  draft.alternate = alternate ?? null;
  for (const [estimate, max] of [
    [draft.altitudeFt, 100000],
    [draft.distanceNm, 50000],
    [draft.durationSec, 604800],
  ] as const) {
    if (estimate !== null && (estimate < 0 || estimate > max)) {
      throw new Error('Invalid flight plan estimate.');
    }
  }
  return draft;
}
