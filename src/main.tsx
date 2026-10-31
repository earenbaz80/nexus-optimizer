import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/common/ErrorBoundary';
import './index.css';
import { registerSW } from 'virtual:pwa-register';

// Register PWA service worker with auto-update in production
if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator && window.self === window.top) {
  try {
    registerSW({
      immediate: true,
      onNeedRefresh() {
        console.log('[PWA] Nueva versión disponible.');
      },
      onOfflineReady() {
        console.log('[PWA] Aplicación lista para funcionar sin conexión.');
      },
      onRegisterError(error: unknown) {
        console.warn('[PWA] Service worker registration error:', error);
      }
    });
  } catch (err) {
    console.warn('[PWA] SW registration failed:', err);
  }
}

// Render root with error boundary
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={<App />}>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
