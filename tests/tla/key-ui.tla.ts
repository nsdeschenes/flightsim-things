import {keyPermissions} from '../../packages/interface/src/settings-permissions.ts';

let savable = false;
let removable = false;
let inputDisabled = false;
let shouldSave = false;
let shouldRemove = false;
let shouldDisable = false;

export function settings(
  provider: 'OpenAI' | 'OpenAIP',
  value: '' | '  ' | 'dummy',
  saved: boolean,
  available: boolean,
  pending: boolean
) {
  const permissions = keyPermissions(provider, value, pending, {saved, available});
  savable = permissions.canSave;
  removable = permissions.canRemove;
  inputDisabled = permissions.inputDisabled;
  shouldSave = available && !pending && value === 'dummy';
  shouldRemove = saved && !pending;
  shouldDisable = pending || (!available && provider === 'OpenAI');
}

export const savesOnlyWhenAvailable = () => savable === shouldSave;
export const removalIndependentOfAvailability = () => removable === shouldRemove;

export const canEnterSessionKey = () => inputDisabled === shouldDisable;
