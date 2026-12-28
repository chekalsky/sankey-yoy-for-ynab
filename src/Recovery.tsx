import { Component, type ReactNode } from "react";
import { clearSession } from "./auth";

export class Recovery extends Component<
  { children: ReactNode },
  { failed: boolean; cleared: boolean | null }
> {
  state = { failed: false, cleared: null as boolean | null };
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
          <a href="/">Reload page</a>
          <button onClick={() => this.setState({ cleared: clearSession() })}>
            Disconnect and clear data
          </button>
          <a href="/privacy">Privacy</a>
        </div>
        {this.state.cleared !== null && (
          <p>
            {this.state.cleared
              ? "Local data cleared. Reload to connect again."
              : "Browser storage could not be cleared. Clear this site’s data in your browser settings."}
          </p>
        )}
      </main>
    );
  }
}
