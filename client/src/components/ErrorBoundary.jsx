import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Unhandled UI Error caught by ErrorBoundary:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '40px 20px', maxWidth: '600px', margin: '0 auto', textAlign: 'center' }}>
          <div className="card" style={{ border: '2px solid #ef4444' }}>
            <h2 style={{ color: '#dc2626', marginTop: 0 }}>Something went wrong</h2>
            <p className="mut">
              An unexpected interface error occurred. Your clinical data remains secure on the server.
            </p>
            <div
              style={{
                textAlign: 'left',
                backgroundColor: 'var(--bg)',
                padding: '10px',
                borderRadius: '4px',
                fontFamily: 'monospace',
                fontSize: '12px',
                color: '#dc2626',
                overflowX: 'auto',
                marginBottom: '16px',
              }}
            >
              {this.state.error?.message || 'Unknown error'}
            </div>
            <button type="button" className="btn" onClick={this.handleReset}>
              Return to Home
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

