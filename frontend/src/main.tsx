import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { ConfirmProvider } from './components/ConfirmDialog';
import { loadCloudflareAnalytics } from './lib/analytics';
import { installZoomLock } from './lib/zoomLock';
import { reloadOnceForChunkError } from './lib/chunkReload';
import './index.css';

loadCloudflareAnalytics();
installZoomLock();

// Vite fires this when a lazy chunk's preload fails (the usual case after a deploy
// renames the hashed chunks). Preventing the default stops Vite from rethrowing, and
// we reload the tab once to fetch the new chunk names. The guard stops any loop.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  reloadOnceForChunkError();
});

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <AuthProvider>
      <ConfirmProvider>
        <App />
      </ConfirmProvider>
    </AuthProvider>
  </BrowserRouter>,
);
