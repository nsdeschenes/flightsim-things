import {airport, inventory} from './inventory.ts';
import {
  installations,
  locationGroups,
} from '../../packages/interface/src/components/scenery/model.ts';

let mapped = 0;
let expected = 0;
let markers = 0;
let uniqueIds = true;

export function load(lon: 0 | 180 | 181 | null, lat: 0 | -90 | -91 | null) {
  const first = inventory('msfs2020');
  const second = inventory('msfs2024');
  first.airports.push({...airport('msfs2020'), longitude: lon, latitude: lat});
  second.airports.push({...airport('msfs2024'), longitude: lon, latitude: lat});
  // Map each simulator separately so the check is independent of locale sorting.
  const records = installations([first]).concat(installations([second]));
  const groups = locationGroups(records);
  uniqueIds = records.length === 2 && records[0].id !== records[1].id;
  expected = (lon === 0 || lon === 180) && (lat === 0 || lat === -90) ? 2 : 0;
  mapped = groups.reduce((n, g) => n + g.records.length, 0);
  markers = groups.length;
}

export const locationCount = () => mapped === expected;
export const oneCoincidentMarker = () => markers * 2 === expected;

export const simulatorIsolation = () => uniqueIds;
