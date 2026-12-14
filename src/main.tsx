import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

function isBenignExternalError(message?: unknown, filename?: unknown, stack?: unknown): boolean {
  const combined = `${String(message ?? '')} ${String(filename ?? '')} ${String(stack ?? '')}`;
  return (
    combined.includes('chrome-extension://') ||
    combined.includes('moz-extension://') ||
    combined.includes('safari-extension://') ||
    combined.includes('Failed to connect to MetaMask') ||
    (combined.includes('WebSocket closed without opened') && combined.includes('@vite/client'))
  );
}

window.addEventListener(
  'error',
  (event) => {
    const err = event.error as { message?: string; stack?: string } | undefined;
    if (isBenignExternalError(event.message || err?.message, event.filename, err?.stack)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true
);

window.addEventListener(
  'unhandledrejection',
  (event) => {
    const reason = event.reason as { message?: string; stack?: string } | string | undefined;
    const msg = typeof reason === 'object' && reason !== null ? reason.message : reason;
    const stack = typeof reason === 'object' && reason !== null ? reason.stack : '';
    if (isBenignExternalError(msg, '', stack)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true
);

// Register PWA Service Worker only in production builds; in dev mode, evict any stale dev-sw.js cache
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    try {
      registerSW({ immediate: true });
    } catch {
      // Service worker registration skipped in restricted preview contexts
    }
  } else {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
    if ('caches' in window) {
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.startsWith('vibex-app-') || k.startsWith('vibex-pages-') || k.startsWith('workbox-'))
              .map((k) => caches.delete(k))
          )
        )
        .catch(() => {});
    }
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
