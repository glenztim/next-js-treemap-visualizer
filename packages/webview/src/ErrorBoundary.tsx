import { Component, type ReactNode } from 'react';

/**
 * Without this, any error while drawing leaves an empty panel with no hint why. React only offers
 * this as a class component.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { message?: string }> {
  state: { message?: string } = {};

  static getDerivedStateFromError(error: unknown) {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  render() {
    return this.state.message === undefined ? (
      this.props.children
    ) : (
      <p className="problem">The map stopped working: {this.state.message}. Close this tab and open the map again.</p>
    );
  }
}
