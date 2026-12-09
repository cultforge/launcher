import { Component, type ErrorInfo, type ReactNode } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";

interface Props {
  children: ReactNode;
  /** Changing this clears the error (e.g. the route key). */
  resetKey?: string;
  label?: string;
}

interface State {
  error: Error | null;
  key?: string;
}

/**
 * Keeps one broken page from blanking the whole window: the shell (title bar,
 * rail, dock) stays up and the page shows what went wrong with a retry.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey !== state.key) return { error: null, key: props.resetKey };
    return null;
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.label ?? "page"}]`, error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="grid h-full min-h-[320px] place-items-center p-8">
        <div className="max-w-md rounded-2xl border border-line bg-ink-1 p-6 text-center">
          <div className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl border border-bad/30 bg-bad/10 text-bad">
            <TriangleAlert className="size-5" />
          </div>
          <div className="text-[15px] font-semibold">This part of CultForge hit a snag</div>
          <p className="mt-1 text-[12.5px] text-fg-3">The rest of the launcher still works. Try again, or go to another page.</p>
          <pre className="selectable mt-4 max-h-28 overflow-auto rounded-lg border border-line bg-ink-2 p-2.5 text-left font-mono text-[11px] text-fg-3">{error.message}</pre>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="mx-auto mt-4 inline-flex h-9 items-center gap-2 rounded-[10px] border border-line bg-ink-3 px-3.5 text-[13px] font-medium hover:bg-ink-4"
          >
            <RotateCcw className="size-4" /> Try again
          </button>
        </div>
      </div>
    );
  }
}
