import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/common/ErrorBoundary';
import './index.css';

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
