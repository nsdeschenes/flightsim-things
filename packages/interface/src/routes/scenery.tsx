import {normalizeAirportCode} from '@flightsim-things/contract/flights';
import {createFileRoute, lazyRouteComponent} from '@tanstack/react-router';

const SceneryLibrary = lazyRouteComponent(
  () => import('../components/scenery/scenery-library'),
  'SceneryLibrary'
);

// Vite serves modules over HTTP. Fetch this one before going offline in development.
// Packaged builds can always read the chunk from the local filesystem.
if (import.meta.env.DEV) {
  await SceneryLibrary.preload?.();
}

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
