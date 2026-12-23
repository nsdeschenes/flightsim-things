import {flightFieldError} from '../../packages/contract/src/flights.ts';
import {accepts} from './draft.ts';

let acceptedByForm = false;
let acceptedByMain = false;
let fits = false;

export function enterRoute(count: 4094 | 4095 | 4096, last: 'a' | 'ß') {
  // Uppercasing ß produces two characters.
  fits = count + (last === 'ß' ? 2 : 1) <= 4096;
  const route = 'A'.repeat(count) + last;
  acceptedByForm = !flightFieldError('route', route);
  acceptedByMain = accepts('route', route);
}

export const normalizedRouteFits = () => acceptedByMain === fits;
export const formAcceptsOnlySavableRoutes = () => !acceptedByForm || acceptedByMain;
