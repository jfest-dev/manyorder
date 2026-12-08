import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** How to reload. Defaults to a full page reload; injectable for tests. */
  onReload?: () => void;
}

interface State {
  hasError: boolean;
}

/**
 * Catches render errors anywhere in the admin or merchant app shell so a bad
 * response shape (or any other render fault) shows a short message with a Reload
 * button instead of a blank page. This is the safety net behind the per-field
 * defaults in the API layer, including the deploy gap when the frontend goes live
 * a few minutes before the backend. React error boundaries must be class components.
 * The same visual style as StorefrontErrorBoundary.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    // Surfaced to the console for debugging; the UI stays graceful.
    console.error('App render error:', error);
  }

  handleReload = () => {
    this.setState({ hasError: false });
    if (this.props.onReload) this.props.onReload();
    else window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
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
