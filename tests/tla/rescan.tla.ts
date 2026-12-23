import {mergeAirportMetadata} from '../../packages/db/src/airport-metadata.ts';
import {airport} from './inventory.ts';

// Same path, source and ident, no enrichment; only the XML name can change.
let lastXml = '';
let storedName: string | null = '';
let localFlag = false;
let providerName: string | null = 'Provider';
let providerFlag = true;

export function completeScan(name: 'North' | 'South') {
  const row = {...airport('msfs2020'), name};
  const previous = storedName
    ? {...row, name: storedName, nameEnriched: localFlag}
    : undefined;
  const merged = mergeAirportMetadata(row, previous, 'msfs2020');
  storedName = merged.name;
  localFlag = merged.nameEnriched;
  const enriched = mergeAirportMetadata(
    row,
    {...row, name: providerName, nameEnriched: providerFlag},
    'msfs2020'
  );
  providerName = enriched.name;
  providerFlag = enriched.nameEnriched;
  lastXml = name;
}

export const unEnrichedNameFollowsXML = () => lastXml === storedName;
export const preserveProvider = () =>
  providerFlag && providerName === 'Provider' && !localFlag;
