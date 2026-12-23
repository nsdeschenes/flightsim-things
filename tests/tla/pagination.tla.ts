import {validatePagination} from '../../packages/electron/src/airport-pages.ts';

// First response states 3 total, limit 2. The second response may disagree.
let accepted = false;
let complete = false;

export function fetchBoth(
  firstSize: 0 | 1 | 2 | 3,
  secondSize: 0 | 1 | 2 | 3,
  page: 1 | 2,
  totalCount: 2 | 3 | 4,
  nextPage: 2 | 3 | undefined
) {
  const first = {
    items: Array(firstSize).fill({}),
    page: 1,
    totalCount: 3,
    totalPages: 2,
    limit: 2,
    nextPage,
  };
  const second = {
    items: Array(secondSize).fill({}),
    page,
    totalCount,
    totalPages: 2,
    limit: 2,
  };
  complete =
    firstSize <= 2 &&
    secondSize <= 2 &&
    firstSize + secondSize === 3 &&
    page === 2 &&
    totalCount === 3 &&
    nextPage !== 3;
  try {
    validatePagination(first, 1, undefined);
    validatePagination(second, 2, first);
    accepted = firstSize + secondSize === second.totalCount;
  } catch {
    accepted = false;
  }
}

export const noInconsistentTotal = () => accepted === complete;
