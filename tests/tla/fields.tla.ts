import {flightFieldError} from '../../packages/contract/src/flights.ts';
import {accepts} from './draft.ts';

let formAccepts = false;
let mainAccepts = false;
let expands = false;

export function validate(
  field: 'departure' | 'arrival' | 'aircraftType' | 'callSign',
  input: 'Aß' | 'KSEA' | 'x' | '' | '52f' | ' 12345678 ' | '123456789' | 'AS-123' | 'ab12'
) {
  expands = input === 'Aß';
  formAccepts = !flightFieldError(field, input);
  mainAccepts = accepts(field, input);
}

export const rejectExpandingIdentifiers = () =>
  !expands || (!formAccepts && !mainAccepts);
export const consistentFieldRules = () => formAccepts === mainAccepts;
