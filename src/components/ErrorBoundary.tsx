import React from 'react';
import { RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'An unexpected error occurred while rendering the board.';
    return { hasError: true, message };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh w-full flex items-center justify-center p-6 bg-[#160D08] text-[#F5ECD9]">
          <div className="w-full max-w-md rounded-2xl rosewood-board border border-[#D4AF37]/45 p-6 text-center space-y-4">
            <h1 className="font-display text-2xl font-semibold text-[#FFF7E6]">
              Pallankuzhi
            </h1>
            <p className="text-sm text-[#D5BC9B]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C14D] text-[#1A0D06] text-sm font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload Board</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
