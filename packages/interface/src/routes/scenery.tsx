import {normalizeAirportCode} from '@flightsim-things/contract/flights';
import {createFileRoute, lazyRouteComponent} from '@tanstack/react-router';

const SceneryLibrary = lazyRouteComponent(
  () => import('../components/scenery/scenery-library'),
  'SceneryLibrary'
);

Scenery.preload = () => SceneryLibrary.preload?.();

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
