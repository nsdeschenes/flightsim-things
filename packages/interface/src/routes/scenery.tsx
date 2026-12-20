import {normalizeAirportCode} from '@flightsim-things/contract/flights';
import {createFileRoute} from '@tanstack/react-router';
import {SceneryLibrary} from '../components/scenery/scenery-library';

export const Route = createFileRoute('/scenery')({
  validateSearch: ({airport}): {airport?: string} => ({
    airport: normalizeAirportCode(airport),
  }),
  component: Scenery,
});

function Scenery() {
  const {airport} = Route.useSearch();
  return <SceneryLibrary key={airport} airport={airport} />;
}
