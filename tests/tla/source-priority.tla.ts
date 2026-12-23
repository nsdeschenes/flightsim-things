import {sourceNames} from '../../packages/electron/src/package-sources.ts';

// Same folder with case variants in each source, MSFS 2024.

let expected = '';
let chosen = '';
let count = 0;

export function scan(
  community2024: boolean,
  community: boolean,
  official2024: boolean,
  official2020: boolean
) {
  const sources = [
    {id: 'Community2024', name: 'One', readable: community2024},
    {id: 'Community', name: 'one', readable: community},
    {id: 'Official2024', name: 'ONE', readable: official2024},
    {id: 'Official2020', name: 'oNe', readable: official2020},
  ];
  const installed = new Map<string, string>();
  for (const id of sourceNames.msfs2024) {
    const source = sources.find(item => item.id === id);
    if (!source) {
      continue;
    }
    const key = source.name.toLowerCase();
    if (installed.has(key)) {
      continue;
    }
    if (source.readable) {
      installed.set(key, source.id);
    }
  }
  chosen = installed.get('one') ?? '';
  count = installed.size;
  expected = community2024
    ? 'Community2024'
    : community
      ? 'Community'
      : official2024
        ? 'Official2024'
        : official2020
          ? 'Official2020'
          : '';
}

export const preferCommunity = () => chosen === expected;
export const uniqueFolder = () => count === (expected === '' ? 0 : 1);
