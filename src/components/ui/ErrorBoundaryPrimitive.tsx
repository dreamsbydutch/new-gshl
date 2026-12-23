"use client";

import { reportBrowserError } from "@gshl-hooks/main/useTrafficDiagnostics";
import { Component } from "react";
import type { ErrorBoundaryProps, ErrorBoundaryState } from "@gshl-types";

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      error:
        error instanceof Error
          ? error
          : new Error(
              typeof error === "string" ? error : "Unexpected rendering error",
            ),
    };
  }

  componentDidCatch(error: Error) {
    reportBrowserError(error, "React");
  }

  private reset = () => {
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    const error =
      this.props.fallbackMessage &&
      this.state.error.message === "Unexpected rendering error"
        ? new Error(this.props.fallbackMessage)
        : this.state.error;

    return typeof this.props.fallback === "function"
      ? this.props.fallback(error, this.reset)
      : this.props.fallback;
  }
}
