import {Schema} from 'effect';
import {flightDraftSchema, flightSchema} from '@flightsim-things/contract';
import {normalizeDraft} from './flight-draft.js';

const decodeDraft = Schema.decodeUnknownSync(flightDraftSchema);

export function parseFlightDraft(value: unknown, preview = false) {
  const draft = decodeDraft(value, {onExcessProperty: 'error'});
  return normalizeDraft(draft, preview);
}

export const parseStatusChange = Schema.decodeUnknownSync(
  Schema.Struct({
    id: Schema.Int.check(Schema.isGreaterThan(0)),
    status: flightSchema.fields.status,
  })
);
