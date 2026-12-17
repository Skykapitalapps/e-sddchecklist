import { Component } from 'react';

// Catches an error thrown while a page renders, so one bad record shows a
// message on that page instead of unmounting the whole app. React 18 removes
// the entire tree on an uncaught render error, which is how a single map
// feature with malformed coordinates used to blank the app for every user.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    // Detail for whoever opens the console; nothing sensitive is shown on screen.
    console.error('Page error:', error, info?.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="max-w-xl mx-auto px-6 py-16 text-center">
        <h1 className="text-lg font-bold text-[#152238] mb-2">This page could not be displayed.</h1>
        <p className="text-sm text-gray-500 mb-6">Something in the data could not be shown. The rest of the app still works.</p>
        <button
          onClick={() => { this.setState({ failed: false }); window.location.reload(); }}
          className="px-4 py-2 bg-[#152238] text-white text-sm font-bold rounded-lg">
          Reload
        </button>
      </div>
    );
  }
}
