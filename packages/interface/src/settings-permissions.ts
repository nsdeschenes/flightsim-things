import type {ApiKeyProvider, ApiKeyStatus} from '@flightsim-things/contract';

export function keyPermissions(
  provider: ApiKeyProvider,
  apiKey: string,
  pending: boolean,
  status: ApiKeyStatus = {saved: false, available: false}
) {
  if (pending) {
    return {canSave: false, canRemove: false, inputDisabled: true};
  }
  return {
    canSave: status.available && Boolean(apiKey.trim()),
    canRemove: status.saved,
    inputDisabled: provider === 'OpenAI' && !status.available,
  };
}

export function scanPermissions(busy: boolean, draft: string, savedPath: string) {
  const dirty = draft !== savedPath;
  return {
    dirty,
    canSave: !busy && Boolean(draft.trim()),
    canScan: !busy && !dirty && Boolean(savedPath),
  };
}
