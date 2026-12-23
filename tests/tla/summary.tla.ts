import {summaryFlight} from '../../packages/interface/src/library.ts';
import type {Flight} from '../../packages/contract/src/index.ts';
import {draft} from './draft.ts';

// The database lists the newest entries first.

let newestFirst: Flight[] = [];

export function save() {
  if (newestFirst.length >= 3) {
    return;
  }
  newestFirst = [
    {...draft(), createdAt: 'today', id: newestFirst.length + 1, status: 'planned'},
    ...newestFirst,
  ];
}

export function setStatus(id: 1 | 2 | 3, status: 'planned' | 'inFlight' | 'completed') {
  if (id > newestFirst.length) {
    return;
  }
  newestFirst = newestFirst.map(f => (f.id === id ? {...f, status} : f));
}

export function mostRecentHighestPriority() {
  let best = 0;
  let result = null;
  for (const flight of newestFirst) {
    const score =
      (flight.status === 'inFlight' ? 8 : flight.status === 'planned' ? 4 : 0) +
      flight.id;
    if (score > best) {
      best = score;
      result = flight.id;
    }
  }
  return (summaryFlight(newestFirst)?.id ?? null) === result;
}
