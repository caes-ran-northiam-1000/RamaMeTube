import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props { children: ReactNode; }
interface State { failed: boolean; }

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("RamaMeTube render error", error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="page app-crash" role="alert">
          <h1>Something went wrong</h1>
          <p className="muted">
            RamaMeTube hit an unexpected problem while displaying this screen. Your saved videos and upload files have not been deleted.
          </p>
          <button type="button" onClick={() => window.location.reload()}>Reload RamaMeTube</button>
        </main>
      );
    }
    return this.props.children;
  }
}
