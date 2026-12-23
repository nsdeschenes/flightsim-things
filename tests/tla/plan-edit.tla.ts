import {normalizeFlightField} from '../../packages/contract/src/flights.ts';
// One imported plan in routes/flights.tsx, grouped alternate and estimate fields.
let pending = 'idle';
let plan = false;
let alternate = false;
let estimates = false;
let changed = false;

export function request(kind: 'import' | 'save') {
  if (pending !== 'idle') {
    return;
  }
  pending = kind;
}

export function finish(success: boolean) {
  if (pending === 'idle') {
    return;
  }
  if (success) {
    plan = pending === 'import';
    alternate = plan;
    estimates = plan;
    changed = false;
  }
  pending = 'idle';
}

export function edit(
  field: 'departure' | 'arrival' | 'route' | 'aircraftType' | 'callSign',
  value: 'A' | ' a ' | 'B'
) {
  if (pending !== 'idle' || !plan) {
    return;
  }
  if (field !== 'callSign' && normalizeFlightField('A') !== normalizeFlightField(value)) {
    alternate = false;
    estimates = false;
  }
  if (field !== 'callSign' && value === 'B') {
    changed = true;
  }
}

export const clearOnlyWhenChanged = () =>
  alternate === estimates && estimates === (plan && !changed);
