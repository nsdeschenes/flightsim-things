import * as stylex from '@stylexjs/stylex';
import {documentStyles} from './styles/document';
import {Tooltip} from '@base-ui/react/tooltip';
import {StrictMode} from 'react';
import {RouterProvider} from '@tanstack/react-router';
import {createRoot} from 'react-dom/client';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {router} from './router';
import '@fontsource-variable/dm-sans/standard.css';
import '@fontsource-variable/dm-sans/standard-italic.css';
import '@fontsource/share-tech-mono/latin-400.css';
import './reset.css';

document.documentElement.classList.add(
  ...stylex.props(documentStyles.root).className!.split(' ')
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {staleTime: Infinity, retry: false, networkMode: 'always'},
    mutations: {retry: false, networkMode: 'always'},
  },
});

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing root element');
}
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Tooltip.Provider>
        <RouterProvider router={router} />
      </Tooltip.Provider>
    </QueryClientProvider>
  </StrictMode>
);
