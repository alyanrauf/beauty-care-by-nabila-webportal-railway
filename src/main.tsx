import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './types';

// Initialize bcnSettings for development (AI Studio preview)
if (!window.bcnSettings) {
  window.bcnSettings = {
    root: '/api',
    nonce: '',
  };
}

const rootElement = document.getElementById('bcn-root') || document.getElementById('root');

if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
