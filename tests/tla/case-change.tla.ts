import {isScenery} from '../../packages/electron/src/package-sources.ts';
import {installations} from '../../packages/interface/src/components/scenery/model.ts';
import {inventory} from './inventory.ts';

// A readable Community package with one valid airport in its layout.

let manifest = '';
let showsScenery = false;
let airportCount = 0;
let lastCount = 0;
let caseChange = false;

export function scan(contentType: 'SCENERY' | 'Scenery' | 'AIRCRAFT') {
  lastCount = airportCount;
  caseChange =
    manifest !== contentType && manifest.toUpperCase() === contentType.toUpperCase();
  manifest = contentType;
  const library = inventory('msfs2020');
  library.addons.push({
    simulator: 'msfs2020',
    name: 'Pkg',
    folderName: 'folder',
    folderPath: '/folder',
    manifestJson: '{}',
    contentType,
    creator: null,
    version: null,
  });
  showsScenery = installations([library]).length === 1;
  airportCount = isScenery(manifest) ? 1 : 0;
}

export const caseOnlyChangeKeepsAirports = () => !caseChange || airportCount >= lastCount;
export const sceneryWithValidAirportIsDiscovered = () =>
  !showsScenery || airportCount === 1;
