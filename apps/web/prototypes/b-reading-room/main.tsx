import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ProtoShell } from '../shared/ProtoShell';
import { routes } from './routes';
import { listenForScenes } from './scenes';
// oxlint-disable-next-line import/no-unassigned-import
import '@/index.css';
// oxlint-disable-next-line import/no-unassigned-import
import './theme.css';
// oxlint-disable-next-line import/no-unassigned-import
import './toast.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element');

listenForScenes();

createRoot(rootElement).render(
  <StrictMode>
    <ProtoShell routes={routes} themeId="reading-room" optionId="b-reading-room" />
  </StrictMode>,
);
