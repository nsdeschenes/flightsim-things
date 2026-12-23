// One request. A durable version changes only on successful SQL commit, rename or rm.
// See db/src/index.ts writeInventory and applyAirportEnrichment, electron/src/api-key.ts.
// Renderer onSuccess publishes the successful result. A failed probe does not block removal.
let operation = 'idle';
let outcome = 'idle';
let stored = 0;
let staged = 0;
let cached = 0;
let available = true;

export function request(
  kind: 'savePath' | 'scan' | 'enrich' | 'replaceKey' | 'removeKey'
) {
  if (outcome !== 'idle') {
    return;
  }
  operation = kind;
  outcome = kind === 'replaceKey' || kind === 'removeKey' ? 'probing' : 'writing';
}

export function checkKeyStatus(ok: boolean) {
  if (outcome !== 'probing') {
    return;
  }
  available = ok;
  outcome = !ok && operation === 'replaceKey' ? 'readFailed' : 'writing';
}

export function failBeforeCommit() {
  if (outcome !== 'writing') {
    return;
  }
  outcome = 'rejectedBeforeWrite';
}

export function write() {
  if (outcome !== 'writing') {
    return;
  }
  if (operation === 'replaceKey' || operation === 'removeKey') {
    stored = 1;
    outcome = 'publishing';
    return;
  }
  staged = 1;
  outcome = 'reading';
}

export function readInventory(ok: boolean) {
  if (outcome !== 'reading') {
    return;
  }
  if (ok) {
    outcome = 'ready';
  } else {
    staged = 0;
    outcome = 'readFailed';
  }
}

export function commit(ok: boolean) {
  if (outcome !== 'ready') {
    return;
  }
  if (ok) {
    stored = staged;
    outcome = 'publishing';
  } else {
    outcome = 'commitFailed';
  }
  staged = 0;
}

export function publish() {
  if (outcome !== 'publishing') {
    return;
  }
  cached = stored;
  outcome = 'success';
}

export const failureLeavesOldData = () =>
  !['readFailed', 'rejectedBeforeWrite', 'commitFailed'].includes(outcome) ||
  (stored === 0 && cached === 0 && staged === 0);

export const noReplacementWithoutAvailability = () =>
  operation !== 'replaceKey' || available || stored === 0;

export const failedPathSaveKeepsPath = () =>
  operation !== 'savePath' || outcome !== 'readFailed' || stored === cached;

export const failedScanKeepsInventory = () =>
  operation !== 'scan' || outcome !== 'readFailed' || stored === cached;

export const failedEnrichmentKeepsMetadata = () =>
  operation !== 'enrich' || outcome !== 'readFailed' || stored === cached;

export const failedReplacementKeepsKey = () =>
  operation !== 'replaceKey' || outcome !== 'readFailed' || stored === cached;

export const failedRemovalKeepsKey = () =>
  operation !== 'removeKey' || outcome !== 'readFailed' || stored === cached;

export const successfulWriteIsVisible = () => outcome !== 'success' || stored === cached;
export const rollbackKeepsOldVersion = () =>
  outcome !== 'rejectedBeforeWrite' || stored === 0;
