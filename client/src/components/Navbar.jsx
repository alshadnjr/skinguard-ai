import React, { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { PAGES } from '../utils/constants';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('skinguard-theme') || 'system';
  });

  useEffect(() => {
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', theme);
    }
    localStorage.setItem('skinguard-theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleLogout = async () => {
    navigate('/login', { replace: true, state: null });
    await logout();
  };

  return (
    <nav id="nav">
      <div className="logo" onClick={() => navigate('/')}>
        <i>✚</i>SkinGuard AI
      </div>

      {PAGES.map((page) => (
        <NavLink
          key={page.path}
          to={page.path}
          className={({ isActive }) => `nav-link ${isActive ? 'on' : ''}`}
        >
          {page.label}
        </NavLink>
      ))}

      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px' }}>
        {user ? (
          <>
            <NavLink
              to="/account"
              className={({ isActive }) => `nav-link ${isActive ? 'on' : ''}`}
              title="Manage your profile, data export, and privacy settings"
            >
              👤 {user.name}
            </NavLink>
            <button
              type="button"
              className="btn o s"
              onClick={handleLogout}
              title="Sign out of your account"
            >
              Logout
            </button>
          </>
        ) : (
          <>
            <NavLink to="/login" className={({ isActive }) => `nav-link ${isActive ? 'on' : ''}`}>
              Login
            </NavLink>
            <NavLink to="/register" className={({ isActive }) => `nav-link ${isActive ? 'on' : ''}`}>
              Register
            </NavLink>
          </>
        )}

        <button
          type="button"
          className="theme-toggle"
          onClick={toggleTheme}
          title="Toggle Light / Dark mode"
        >
          {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
        </button>
      </div>
    </nav>
  );
}
