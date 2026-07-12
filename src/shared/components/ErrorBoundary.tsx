import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Catches render-time errors in the routed pages so a single thrown error shows
 * the actual message in-app instead of blanking the entire window.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Surface full details in the console for debugging.
    console.error("Render error caught by ErrorBoundary:", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="page-body" style={{ padding: 32 }}>
        <div className="page-header">
          <h1 className="page-title">Something went wrong</h1>
        </div>
        <p style={{ color: "var(--color-danger, #e53935)", fontWeight: 600, margin: "0 0 8px" }}>
          {error.name}: {error.message}
        </p>
        <pre
          style={{
            background: "var(--color-surface, #f6f6f6)",
            border: "1px solid var(--color-border, #e8e8e8)",
            borderRadius: 6,
            padding: 16,
            fontSize: 12,
            overflow: "auto",
            maxHeight: 360,
            whiteSpace: "pre-wrap",
          }}
        >
          {error.stack}
        </pre>
        <button
          className="btn btn-secondary"
          style={{ marginTop: 12 }}
          onClick={() => this.setState({ error: null })}
        >
          Try again
        </button>
      </div>
    );
  }
}
