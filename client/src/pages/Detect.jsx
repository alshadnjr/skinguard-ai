import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ImagePicker from '../components/ImagePicker';
import ReportTable from '../components/ReportTable';
import { api } from '../utils/api';

export default function Detect() {
  const navigate = useNavigate();
  const [imageData, setImageData] = useState(null);
  const [diameter, setDiameter] = useState('');
  const [hasChanged, setHasChanged] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);
  const [result, setResult] = useState(null);

  const handleImagePick = (file, data) => {
    setImageData(data);
    setError(null);
    setResult(null);
  };

  const handleImageRemove = () => {
    setImageData(null);
    setError(null);
    setResult(null);
  };

  const handleRunAnalysis = async () => {
    if (!imageData || !imageData.serverImageUrl) {
      setError('Please select and upload an image first.');
      return;
    }

    setBusy(true);
    setError(null);
    setSlowNotice(false);
    const slowTimer = setTimeout(() => setSlowNotice(true), 3500);

    try {
      const payload = {
        imageUrl: imageData.serverImageUrl,
        diameterMm: diameter ? parseFloat(diameter) : null,
        recentChange: hasChanged,
      };

      const res = await api.post('/analyses', payload);
      setResult(res.data);
    } catch (err) {
      if (err.status === 401) {
        setError('Your session has expired. Redirecting to login...');
        setTimeout(() => navigate('/login'), 1500);
      } else if (err.status === 503) {
        setError(
          'The AI analysis microservice is currently unavailable or initializing. Please verify that the ML service is running and retry.'
        );
      } else {
        setError(err.message || 'An unexpected error occurred during analysis.');
      }
    } finally {
      clearTimeout(slowTimer);
      setBusy(false);
      setSlowNotice(false);
    }
  };

  return (
    <div>
      <h1>Skin Disease Detection</h1>
      <p className="mut">Upload a photograph of a skin lesion for AI-assisted visual screening and Grad-CAM attention analysis.</p>

      <div className="two">
        <div className="card">
          <ImagePicker
            image={imageData}
            onImagePick={handleImagePick}
            onImageRemove={handleImageRemove}
            onError={setError}
          />

          <label className="f" htmlFor="dia">
            Approximate diameter in mm (optional)
          </label>
          <input
            id="dia"
            type="number"
            min="0"
            step="0.5"
            value={diameter}
            onChange={(e) => setDiameter(e.target.value)}
            placeholder="e.g. 5"
            disabled={busy}
          />

          <label className="f" style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={hasChanged}
              onChange={(e) => setHasChanged(e.target.checked)}
              disabled={busy}
            />
            Lesion has recently changed in size, shape or colour
          </label>

          {error && (
            <div className="err" style={{ marginTop: '12px' }}>
              {error}
            </div>
          )}

          {busy && (
            <div style={{ margin: '14px 0' }}>
              <div className="bar" style={{ height: '6px', borderRadius: '3px', overflow: 'hidden' }}>
                <b />
              </div>
              <div className="mut" style={{ fontSize: '12px', marginTop: '4px' }}>
                Executing neural network transfer learning inference &amp; Grad-CAM extraction…
              </div>
              {slowNotice && (
                <div
                  style={{
                    padding: '8px 12px',
                    borderRadius: '6px',
                    backgroundColor: 'rgba(245, 158, 11, 0.1)',
                    border: '1px solid #f59e0b',
                    color: '#b45309',
                    fontSize: '12px',
                    marginTop: '8px',
                    lineHeight: '1.4',
                  }}
                >
                  ⚡ <strong>AI Service Initializing:</strong> Free-tier cloud instances (Render) take ~30–50s to wake up on the first request. Your analysis is processing...
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            className="btn"
            style={{ width: '100%', marginTop: '14px' }}
            disabled={!imageData || !imageData.serverImageUrl || busy}
            onClick={handleRunAnalysis}
          >
            {busy ? 'Running AI Screening...' : 'Analyse Lesion'}
          </button>
        </div>

        <div className="card" id="res">
          {result ? (
            <ReportTable report={result} />
          ) : (
            <div className="empty">Your analysis report will appear here once submitted.</div>
          )}
        </div>
      </div>
    </div>
  );
}
