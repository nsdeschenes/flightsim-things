import {duration} from '../../packages/electron/src/simbrief-values.ts';

import {normalizeDraft} from '../../packages/electron/src/flight-draft.ts';
import {draft} from './draft.ts';

let ok = true;
let withinLimit = true;

export function parse(
  value: '00:00:00' | '01:02:03' | '168:00:00' | '00:99:00' | '2400' | '' | '168:00:01'
) {
  const seconds = duration(value);
  try {
    normalizeDraft({...draft(), durationSec: seconds}, false);
    withinLimit = value !== '168:00:01';
  } catch {
    withinLimit = value === '168:00:01' || value === '00:99:00';
  }
  if (value === '00:99:00') {
    ok = Number.isNaN(seconds);
    return;
  }
  const expected = {
    '': null,
    '00:00:00': 0,
    '01:02:03': 3723,
    '2400': 2400,
    '168:00:00': 604800,
    '168:00:01': 604801,
  };
  ok = seconds === expected[value];
}

export const parsedDurationMatchesInput = () => ok;
export const durationWithinLimit = () => withinLimit;
