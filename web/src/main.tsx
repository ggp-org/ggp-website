import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { GgpAuthProvider } from '@ggp/ui';
import '@ggp/ui/styles/tokens.css';
import './styles.css';
import { App } from './App.js';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GgpAuthProvider apiBaseUrl="https://tiltyard.ggp.org">
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </GgpAuthProvider>
  </StrictMode>
);
