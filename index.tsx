import React, { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
// Before the router: it has to hear the Back button first.
import './services/backButton';
import App from './App';
import { letGoIfIdle } from './services/loadingScreen';
import './index.css';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .catch(error => console.warn('Academy offline support could not start:', error));
  }, { once: true });
}

/** The first page is up: the loading screen in index.html can go, unless a gate is still holding it. */
const Started: React.FC = () => {
  useEffect(letGoIfIdle, []);
  return null;
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <Started />
  </React.StrictMode>
);
