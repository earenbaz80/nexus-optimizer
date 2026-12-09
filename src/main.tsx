import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/common/ErrorBoundary';
import './index.css';
import { registerSW } from 'virtual:pwa-register';
import { translateStored } from './i18n/translations';

// The packaged app runs from file:// inside Electron: there is no origin to
// scope a service worker there, so `register()` only produced a "Failed to
// fetch" in the console. Register it on the web only.
const electronApi = typeof window !== 'undefined'
  ? (window as unknown as { electronAPI?: { isElectron?: boolean } }).electronAPI
  : undefined;
const isElectronShell = Boolean(electronApi?.isElectron) ||
  (typeof window !== 'undefined' && window.location?.protocol === 'file:');

// Register PWA service worker with auto-update in production
if (import.meta.env.PROD && !isElectronShell && typeof window !== 'undefined' && 'serviceWorker' in navigator && window.self === window.top) {
  try {
    registerSW({
      immediate: true,
      onNeedRefresh() {
        console.log(`[PWA] ${translateStored('pwaUpdateReady')}`);
      },
      onOfflineReady() {
        console.log(`[PWA] ${translateStored('pwaOfflineReady')}`);
      },
      onRegisterError(error: unknown) {
        console.warn('[PWA] Service worker registration error:', error);
      }
    });
  } catch (err) {
    console.warn('[PWA] SW registration failed:', err);
  }
}

// Render root with error boundary. No fallback prop: `fallback={<App />}`
// remounted the tree that just failed, and a second throw left the window
// blank. The boundary now shows its own retry panel.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
