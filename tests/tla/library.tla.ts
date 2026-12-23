import {prepareInventory, flightAirports} from '../../packages/interface/src/library.ts';
import {inventory as emptyInventory, airport as exampleAirport} from './inventory.ts';

let typeOk = true;
let linksOk = true;
let searchable = true;

export function scan(
  contentType: 'AIRCRAFT' | 'LIVERY' | 'SCENERY' | 'other',
  code: 'KSEA' | '52F' | null,
  second: boolean
) {
  const inventory = emptyInventory('msfs2020');
  inventory.addons.push({
    simulator: 'msfs2020',
    name: 'Pkg',
    contentType,
    folderName: 'folder',
    folderPath: '/folder',
    manifestJson: '{}',
    creator: 'Pilot',
    version: null,
  });
  if (contentType === 'SCENERY' && code) {
    inventory.airports.push({...exampleAirport('msfs2020'), icaoCode: code});
  }
  const other = emptyInventory('msfs2024');
  other.airports.push(exampleAirport('msfs2024'));
  const row = prepareInventory(inventory).rows[0];
  const airport = code !== null && contentType === 'SCENERY';
  const kind = airport
    ? 'Airport'
    : contentType === 'AIRCRAFT'
      ? 'Aircraft'
      : contentType === 'LIVERY'
        ? 'Livery'
        : contentType === 'SCENERY'
          ? 'Scenery'
          : 'Other';
  typeOk = row.type === kind;
  const index = flightAirports(second ? [inventory, other] : [inventory]);
  linksOk =
    index.byCode.has('KSEA') === (second || (airport && code === 'KSEA')) &&
    index.byCode.has('52F') === (airport && code === '52F');
  searchable =
    row.search.includes('pilot') &&
    (!airport || row.search.includes('sea')) &&
    index.suggestions('SEA').length === index.byCode.size;
}

export const categoryIsConsistent = () => typeOk;
export const linksOnlyForInstalledCodes = () => linksOk;

export const searchByAlias = () => searchable;
