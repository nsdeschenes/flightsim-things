import {normalizeDraft} from '../../packages/electron/src/flight-draft.ts';

export function draft() {
  return {
    departure: 'KSEA',
    arrival: 'KPDX',
    aircraftType: 'B738',
    callSign: 'AB1',
    route: '',
    alternate: null,
    altitudeFt: null,
    distanceNm: null,
    durationSec: null,
  };
}

// The IPC schema has decoded the draft. Exercise the desktop validation that follows.
export function accepts(
  field: 'departure' | 'arrival' | 'aircraftType' | 'callSign' | 'route',
  input: string
) {
  const value = draft();
  value[field] = input;
  try {
    normalizeDraft(value, false);
    return true;
  } catch {
    return false;
  }
}
