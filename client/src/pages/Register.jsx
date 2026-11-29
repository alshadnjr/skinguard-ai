import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!consent) {
      setError('You must acknowledge and provide consent for server-side image processing to proceed.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await register({ name, email, password, consent });
      navigate('/detect', { replace: true });
    } catch (err) {
      setError(err.message || 'Registration failed. Please review your details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: '480px', margin: '40px auto' }}>
      <div className="card">
        <h1 style={{ fontSize: '24px', marginTop: 0, marginBottom: '6px' }}>Create your Account</h1>
        <p className="mut" style={{ marginBottom: '20px' }}>
          Secure, private, AI-assisted skin and wound monitoring.
        </p>

        {error && <div className="err">{error}</div>}

        <form onSubmit={handleSubmit}>
          <label className="f" htmlFor="name">
            Full name
          </label>
          <input
            id="name"
            type="text"
            required
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Dr. Jane Doe"
          />

          <label className="f" htmlFor="email">
            Email address
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />

          <label className="f" htmlFor="password">
            Password (at least 8 characters)
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />

          {/* Privacy & Consent Checkbox */}
          <div
            style={{
              marginTop: '16px',
              padding: '12px',
              borderRadius: '10px',
              background: 'var(--tint)',
              border: '1px solid var(--line)',
            }}
          >
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                cursor: 'pointer',
                fontSize: '13px',
                lineHeight: '1.45',
              }}
            >
              <input
                type="checkbox"
                required
                style={{ marginTop: '3px' }}
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              <span>
                <strong>Privacy &amp; Data Consent:</strong> I understand and explicitly consent that my
                uploaded skin and wound images are securely sent to and stored on the server for automated
                AI screening and private tracking under my account.
              </span>
            </label>
          </div>

          <button
            type="submit"
            className="btn"
            style={{ width: '100%', marginTop: '20px' }}
            disabled={submitting}
          >
            {submitting ? 'Creating account...' : 'Agree & Create Account'}
          </button>
        </form>

        <p className="mut" style={{ textAlign: 'center', marginTop: '18px', fontSize: '13.5px' }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: 'var(--teal)', fontWeight: 600 }}>
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

