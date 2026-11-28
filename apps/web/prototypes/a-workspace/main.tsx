import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ProtoShell } from '../shared/ProtoShell';
import { listenForScenes } from './lib/scene-bus';
import { routes } from './routes';
// oxlint-disable-next-line import/no-unassigned-import
import '@/index.css';
// oxlint-disable-next-line import/no-unassigned-import
import './theme.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element');

listenForScenes();

createRoot(rootElement).render(
  <StrictMode>
    <ProtoShell routes={routes} themeId="workspace" optionId="a-workspace" />
  </StrictMode>,
);
