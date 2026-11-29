import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../utils/api';
import Modal from '../components/Modal';

export default function Account() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [exporting, setExporting] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);

  const handleExportData = async () => {
    setExporting(true);
    setError(null);
    try {
      const res = await api.get('/me/export');
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(res.data, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', `skinguard_patient_export_${Date.now()}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } catch (err) {
      setError('Could not export clinical data: ' + err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (confirmInput.trim() !== 'DELETE') {
      return;
    }

    setDeleting(true);
    setError(null);

    try {
      await api.delete('/me');
      await logout();
      navigate('/login');
      alert('Your account and all associated medical images and observations have been permanently deleted.');
    } catch (err) {
      setError('Account deletion failed: ' + err.message);
      setDeleting(false);
    }
  };

  return (
    <div style={{ maxWidth: '640px', margin: '0 auto' }}>
      <h1>Account &amp; Privacy</h1>
      <p className="mut">Manage your authenticated patient profile, data export, and privacy controls.</p>

      {error && <div className="err" style={{ marginBottom: '16px' }}>{error}</div>}

      {/* User Profile Card */}
      <div className="card" style={{ marginBottom: '20px' }}>
        <h3 style={{ margin: '0 0 12px 0', fontSize: '16px' }}>Patient Profile</h3>
        <table style={{ width: '100%', margin: 0 }}>
          <tbody>
            <tr>
              <th style={{ width: '140px' }}>Full Name</th>
              <td>{user?.name || 'N/A'}</td>
            </tr>
            <tr>
              <th>Email Address</th>
              <td>{user?.email || 'N/A'}</td>
            </tr>
            <tr>
              <th>Privacy Consent</th>
              <td>
                <span style={{ color: '#10b981', fontWeight: 600 }}>✓ Granted</span>
                {user?.consentAcceptedAt && (
                  <span className="mut" style={{ marginLeft: '8px', fontSize: '12px' }}>
                    ({new Date(user.consentAcceptedAt).toLocaleDateString()})
                  </span>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* GDPR Data Portability */}
      <div className="card" style={{ marginBottom: '20px' }}>
        <h3 style={{ margin: '0 0 8px 0', fontSize: '16px' }}>Export Your Clinical Data</h3>
        <p className="mut" style={{ fontSize: '13px', lineHeight: '1.4', margin: '0 0 14px 0' }}>
          Download an archival copy of all your skin lesion screening results, wound observation entries,
          and timeline metadata as machine-readable JSON.
        </p>
        <button
          type="button"
          className="btn o"
          onClick={handleExportData}
          disabled={exporting}
        >
          {exporting ? 'Preparing Archive...' : '📦 Export My Data (JSON)'}
        </button>
      </div>

      {/* Destructive Account Deletion Section */}
      <div className="card" style={{ border: '1px solid #f87171', backgroundColor: 'var(--bg2)' }}>
        <h3 style={{ margin: '0 0 8px 0', color: '#dc2626', fontSize: '16px' }}>Danger Zone: Delete Account</h3>
        <p className="mut" style={{ fontSize: '13px', lineHeight: '1.4', margin: '0 0 14px 0' }}>
          Permanent deletion will purge your profile, remove all skin cancer screening analyses,
          delete every wound tracking site, and erase all private uploaded photos from the server disk.
          <b> This action cannot be reversed.</b>
        </p>
        <button
          type="button"
          className="btn"
          style={{ backgroundColor: '#dc2626', color: '#fff' }}
          onClick={() => {
            setConfirmInput('');
            setShowDeleteModal(true);
          }}
        >
          Delete My Account Permanently
        </button>
      </div>

      {/* Confirmation Modal */}
      <Modal isOpen={showDeleteModal} onClose={() => setShowDeleteModal(false)}>
        <div style={{ maxWidth: '440px' }}>
          <h3 style={{ color: '#dc2626', marginTop: 0 }}>Confirm Irreversible Deletion</h3>
          <p style={{ fontSize: '13px', lineHeight: '1.4' }}>
            Are you absolutely sure? All your records, uploaded photos, and Grad-CAM overlays will be unlinked and purged permanently.
          </p>
          <p style={{ fontSize: '13px', fontWeight: 600 }}>
            Type <span style={{ fontFamily: 'monospace', color: '#dc2626' }}>DELETE</span> below to confirm:
          </p>

          <input
            type="text"
            value={confirmInput}
            onChange={(e) => setConfirmInput(e.target.value)}
            placeholder="DELETE"
            style={{ marginBottom: '14px', width: '100%', borderColor: confirmInput === 'DELETE' ? '#dc2626' : undefined }}
            disabled={deleting}
            autoFocus
          />

          <div className="row" style={{ justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              className="btn o"
              onClick={() => setShowDeleteModal(false)}
              disabled={deleting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn"
              style={{ backgroundColor: '#dc2626', color: '#fff' }}
              disabled={confirmInput.trim() !== 'DELETE' || deleting}
              onClick={handleDeleteAccount}
            >
              {deleting ? 'Deleting Everything...' : 'Confirm Deletion'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

