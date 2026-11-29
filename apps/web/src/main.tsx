import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyMode, readMode } from './lib/theme';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Root element #root not found');

// Paint the saved (or system) mode before React's first frame.
applyMode(readMode());

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
