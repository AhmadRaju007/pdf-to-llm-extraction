import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { routes } from '@/routes';
import { ProtoShell } from '../shared/ProtoShell';
import { listenForScenes } from './scenes';
// oxlint-disable-next-line import/no-unassigned-import
import '@/index.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element');

listenForScenes();

createRoot(rootElement).render(
  <StrictMode>
    <ProtoShell routes={routes} themeId="neutral" optionId="baseline" useAppThemeProvider />
  </StrictMode>,
);
