import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyMode, readMode } from './lib/theme';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Root element #root not found');

// public/mode.js already set the mode before first paint; this keeps the
// theme-color meta in step.
applyMode(readMode());

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
