import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ErrorBoundary from './components/ErrorBoundary';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ProtectedRoute from './components/ProtectedRoute';

import Home from './pages/Home';
import { DEMO_WARNING } from './utils/constants';

// Lazy-loaded secondary page components for optimal bundle splitting
const Detect = lazy(() => import('./pages/Detect'));
const Wound = lazy(() => import('./pages/Wound'));
const History = lazy(() => import('./pages/History'));
const Account = lazy(() => import('./pages/Account'));
const About = lazy(() => import('./pages/About'));
const ResponsibleAI = lazy(() => import('./pages/ResponsibleAI'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));

function PageFallback() {
  return (
    <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--muted)' }}>
      <div
        style={{
          display: 'inline-block',
          width: '28px',
          height: '28px',
          border: '3px solid var(--border)',
          borderTopColor: 'var(--teal)',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }}
      />
      <p style={{ marginTop: '12px', fontSize: '14px' }}>Loading module...</p>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Navbar />
          <main id="app">
            <div className="ban" role="note">
              <b>⚠️ {DEMO_WARNING}</b>
            </div>
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/about" element={<About />} />
                <Route path="/responsible-ai" element={<ResponsibleAI />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route
                  path="/detect"
                  element={
                    <ProtectedRoute>
                      <Detect />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/wound"
                  element={
                    <ProtectedRoute>
                      <Wound />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/history"
                  element={
                    <ProtectedRoute>
                      <History />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/account"
                  element={
                    <ProtectedRoute>
                      <Account />
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </main>
          <Footer />
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
