import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ProtoShell } from '../shared/ProtoShell';
import { routes } from './routes';
import { listenForScenes } from './lib/scenes';
// oxlint-disable-next-line import/no-unassigned-import
import '@/index.css';
// oxlint-disable-next-line import/no-unassigned-import
import './theme.css';
// oxlint-disable-next-line import/no-unassigned-import
import './console.css';

/** The console is designed dark first: without a ?mode= from the outer page, start dark. */
function defaultToDarkMode(): void {
  const url = new URL(window.location.href);
  if (url.searchParams.has('mode')) return;
  url.searchParams.set('mode', 'dark');
  window.history.replaceState(null, '', url);
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element');

defaultToDarkMode();
listenForScenes();

createRoot(rootElement).render(
  <StrictMode>
    <ProtoShell routes={routes} themeId="console" optionId="c-console" />
  </StrictMode>,
);
