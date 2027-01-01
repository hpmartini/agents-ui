import React from 'react';
import { useLabels } from '../../labels';

interface BoundaryProps {
  children: React.ReactNode;
  fallback: (error: Error, retry: () => void) => React.ReactNode;
}

class Boundary extends React.Component<BoundaryProps, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error('[agents-ui] part of the view failed:', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    return error
      ? this.props.fallback(error, () => this.setState({ error: null }))
      : this.props.children;
  }
}

interface PartBoundaryProps {
  /** What stopped, as the user knows it ("Terminal view of docs-site") */
  name: string;
  /** Another way on beside opening it again */
  action?: { label: string; onClick: () => void };
  children: React.ReactNode;
}

/** An error while rendering stops this part only: it says so and opens again, the rest runs on */
export const PartBoundary: React.FC<PartBoundaryProps> = ({ name, action, children }) => {
  const t = useLabels().shell;
  const button =
    'rounded border border-gray-600 px-3 py-1 text-gray-200 hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400';
  return (
    <Boundary
      fallback={(error, retry) => (
        <div
          data-part-failed={name}
          className="flex h-full w-full flex-1 flex-col items-center justify-center gap-3 bg-gray-900 p-4 text-center text-sm text-gray-400"
        >
          <div role="alert" className="max-w-prose">
            <p className="text-red-300">{t.partFailed(name)}</p>
            <p className="mt-1 break-words">{error.message}</p>
            <p className="mt-1">{t.partFailedRest}</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={retry} className={button}>
              {t.partOpenAgain}
            </button>
            {action && (
              <button type="button" onClick={action.onClick} className={button}>
                {action.label}
              </button>
            )}
          </div>
        </div>
      )}
    >
      {children}
    </Boundary>
  );
};
