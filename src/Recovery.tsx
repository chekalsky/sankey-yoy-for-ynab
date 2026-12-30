import { Component, type ReactNode } from "react";
import { clearSession } from "./auth";

export class Recovery extends Component<
  { children: ReactNode },
  { failed: boolean; clearFailed: boolean }
> {
  state = { failed: false, clearFailed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="document recovery" role="alert">
        <a href="/">Sankey YoY for YNAB</a>
        <h1>The dashboard could not open.</h1>
        <p>
          Reload the page to try again, or disconnect and clear this app’s data
          in this browser.
        </p>
        <div className="recovery-actions">
          <a href={location.pathname}>Reload page</a>
          <button onClick={() => {
            if (clearSession()) location.replace("/");
            else this.setState({ clearFailed: true });
          }}>
            Disconnect and clear data
          </button>
          <a href="/privacy">Privacy</a>
        </div>
        {this.state.clearFailed && (
          <p>Browser storage could not be cleared. Clear this site’s data in your browser settings.</p>
        )}
      </main>
    );
  }
}
