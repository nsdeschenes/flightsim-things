// airport-enrichment.ts and the progress schema in contract/src/index.ts
let checked = 0;
let staged = 0;
let unmatched = 0;
let ambiguous = 0;
let skipped = 0;
let enriched = 0;
let done = false;
let failed = false;

export function checkGroup(
  size: 1 | 2 | 3,
  result: 'match' | 'unmatched' | 'ambiguous' | 'skip' | 'requestFailed'
) {
  if (done || checked + size > 3) {
    return;
  }
  if (result === 'requestFailed') {
    failed = true;
    done = true;
    return;
  }
  checked += size;
  if (result === 'match') {
    staged += size;
  }
  if (result === 'unmatched') {
    unmatched += size;
  }
  if (result === 'ambiguous') {
    ambiguous += size;
  }
  if (result === 'skip') {
    skipped += size;
  }
}

export function apply(changed: 0 | 1 | 2 | 3, success: boolean) {
  if (done || checked !== 3 || changed > staged) {
    return;
  }
  done = true;
  if (!success) {
    failed = true;
    return;
  }
  enriched = changed;
  skipped += staged - enriched;
}

export const noPartialApplication = () => !failed || enriched === 0;
export const progressBound = () => checked >= 0 && checked <= 3;

export const countedOnce = () =>
  !done || failed || enriched + skipped + ambiguous + unmatched === 3;
