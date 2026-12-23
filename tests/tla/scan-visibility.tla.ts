import {scanPermissions} from '../../packages/interface/src/settings-permissions.ts';
import {hasCurrentScan} from '../../packages/interface/src/library.ts';
import {inventory} from './inventory.ts';

let draft = '';
let saved = '';
let scanned = '';
let busy = false;
let requested = '';

export function edit(value: '' | '/A' | '/B') {
  if (busy) {
    return;
  }
  draft = value;
}

export function savePath() {
  if (!scanPermissions(busy, draft, saved).canSave) {
    return;
  }
  saved = draft;
}

export function startScan() {
  if (!scanPermissions(busy, draft, saved).canScan) {
    return;
  }
  busy = true;
  requested = saved;
}

export function finishScan(success: boolean) {
  if (!busy) {
    return;
  }
  if (success) {
    scanned = requested;
  }
  busy = false;
  requested = '';
}

export const scanOnlySaved = () =>
  !busy || (requested !== '' && requested === saved && saved === draft);

export const onlyCurrentVisible = () =>
  hasCurrentScan({
    ...inventory('msfs2020'),
    communityPath: saved || null,
    scannedPath: scanned || null,
    scannedAt: scanned ? 'time' : null,
  }) === (saved !== '' && saved === scanned);
