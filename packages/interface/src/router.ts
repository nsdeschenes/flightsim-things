import {QueryClient} from '@tanstack/react-query';
import {createHashHistory, createRouter} from '@tanstack/react-router';
import {routeTree} from './routeTree.gen';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {staleTime: Infinity, retry: false, networkMode: 'always'},
    mutations: {retry: false, networkMode: 'always'},
  },
});

export const router = createRouter({
  routeTree,
  history: createHashHistory(),
  context: {queryClient},
  defaultPreload: 'intent',
  defaultPreloadStaleTime: 0,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
