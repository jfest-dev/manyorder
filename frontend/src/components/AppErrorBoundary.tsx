import { Component, type ReactNode } from 'react';
import { isChunkLoadError, reloadOnceForChunkError } from '../lib/chunkReload';

interface Props {
  children: ReactNode;
  /** How to reload. Defaults to a full page reload; injectable for tests. */
  onReload?: () => void;
}

type Phase = 'ok' | 'reloading' | 'error';

interface State {
  phase: Phase;
}

/**
 * Catches render errors anywhere in the admin or merchant app shell so a bad
 * response shape (or any other render fault) shows a short message with a Reload
 * button instead of a blank page. This is the safety net behind the per-field
 * defaults in the API layer, including the deploy gap when the frontend goes live
 * a few minutes before the backend. React error boundaries must be class components.
 * The same visual style as StorefrontErrorBoundary.
 *
 * A failed dynamic import (a stale chunk after a deploy) is handled specially: the
 * page reloads itself once to pick up the new chunk names, guarded so it can never
 * loop. If it fails again inside the guard window, the normal error screen shows.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { phase: 'ok' };

  static getDerivedStateFromError(error: unknown): State {
    // A chunk error goes to a quiet "reloading" placeholder; componentDidCatch then
    // either reloads the page or, if it already reloaded recently, flips to 'error'.
    return { phase: isChunkLoadError(error) ? 'reloading' : 'error' };
  }

  componentDidCatch(error: unknown) {
    // Surfaced to the console for debugging; the UI stays graceful.
    console.error('App render error:', error);
    if (isChunkLoadError(error)) {
      const reloaded = reloadOnceForChunkError(this.props.onReload);
      if (!reloaded) this.setState({ phase: 'error' }); // reloaded too recently: show the error screen
    }
  }

  handleReload = () => {
    this.setState({ phase: 'ok' });
    if (this.props.onReload) this.props.onReload();
    else window.location.reload();
  };

  render() {
    if (this.state.phase === 'ok') return this.props.children;

    // A chunk reload is imminent: show a calm placeholder, not the error card.
    if (this.state.phase === 'reloading') {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-app)' }}>
          <p className="text-small" style={{ color: 'var(--text-secondary)' }}>Loading…</p>
        </div>
      );
    }

    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '32px', gap: '12px', background: 'var(--bg-app)' }}>
        <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>Something went wrong</div>
        <div style={{ fontSize: '13px', color: 'var(--text-secondary)', maxWidth: '320px' }}>
          We hit a snag displaying this page. Reload to try again.
        </div>
        <button
          onClick={this.handleReload}
          style={{ marginTop: '4px', height: '44px', padding: '0 20px', borderRadius: '12px', border: 'none', cursor: 'pointer', background: 'var(--primary-solid)', color: 'white', fontSize: '14px', fontWeight: 600 }}
        >
          Reload
        </button>
      </div>
    );
  }
}
