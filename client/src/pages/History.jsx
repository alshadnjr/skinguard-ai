import React, { useState, useEffect } from 'react';
import Modal from '../components/Modal';
import ReportTable from '../components/ReportTable';
import SecureImage from '../components/SecureImage';
import { fmt } from '../utils/constants';
import { api } from '../utils/api';

export default function History() {
  const [analyses, setAnalyses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedReport, setSelectedReport] = useState(null);
  const [comparedIds, setComparedIds] = useState([]);
  const [comparisonData, setComparisonData] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const fetchAnalyses = async (p = 1) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/analyses?page=${p}&limit=12`);
      setAnalyses(res.data.analyses || []);
      setPage(res.data.pagination?.page || 1);
      setTotalPages(res.data.pagination?.totalPages || 1);
    } catch (err) {
      setError(err.message || 'Failed to load analyses.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalyses(1);
  }, []);

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this analysis? The record and all private images will be permanently removed.')) {
      return;
    }

    try {
      await api.delete(`/analyses/${id}`);
      setAnalyses((prev) => prev.filter((item) => item._id !== id));
      setComparedIds((prev) => prev.filter((i) => i !== id));
      if (selectedReport && selectedReport._id === id) {
        setSelectedReport(null);
      }
    } catch (err) {
      alert('Failed to delete analysis: ' + err.message);
    }
  };

  const handleCompareToggle = async (id) => {
    let next;
    if (comparedIds.includes(id)) {
      next = comparedIds.filter((i) => i !== id);
    } else {
      if (comparedIds.length >= 2) return;
      next = [...comparedIds, id];
    }
    setComparedIds(next);

    if (next.length === 2) {
      try {
        const res = await api.get(`/analyses/compare?a=${next[0]}&b=${next[1]}`);
        setComparisonData(res.data);
      } catch (err) {
        alert('Could not compare records: ' + err.message);
      }
    } else {
      setComparisonData(null);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <h1>Analysis History</h1>
          <p className="mut">Review, compare, and manage past skin lesion evaluations.</p>
        </div>
        <button
          type="button"
          className="btn o s"
          onClick={() => fetchAnalyses(page)}
          disabled={loading}
        >
          {loading ? 'Refreshing...' : '🔄 Refresh'}
        </button>
      </div>

      {error && <div className="err" style={{ margin: '14px 0' }}>{error}</div>}

      {/* Comparison View */}
      {comparisonData && (
        <div className="card" style={{ marginBottom: '18px', border: '2px solid var(--c1)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <h3 style={{ margin: 0, color: 'var(--c1)' }}>Side-by-Side Comparison</h3>
            <button
              type="button"
              className="btn o s"
              onClick={() => {
                setComparedIds([]);
                setComparisonData(null);
              }}
            >
              Clear Comparison
            </button>
          </div>
          <div className="two">
            {[comparisonData.a, comparisonData.b].map((r, i) => (
              <div key={r._id || i} style={{ border: '1px solid var(--line)', borderRadius: '6px', padding: '12px' }}>
                <SecureImage
                  src={r.imageUrl}
                  alt="Compared lesion"
                  height="180px"
                  objectFit="contain"
                  style={{ width: '100%', backgroundColor: '#000', borderRadius: '4px' }}
                />
                <p style={{ marginTop: '8px' }}>
                  <b>Date:</b> {fmt(r.createdAt)}
                  <br />
                  <span className={`pill ${r.risk}`}>{r.risk}</span>{' '}
                  <b>{r.modelResult?.display_name || r.modelResult?.label || 'Inconclusive'}</b>
                </p>
                <div style={{ fontSize: '12px', color: 'var(--mut)' }}>
                  <div><b>Diameter:</b> {r.diameterMm ? `${r.diameterMm} mm` : 'Not specified'}</div>
                  <div><b>Recent Evolution:</b> {r.recentChange ? 'Yes' : 'No'}</div>
                  <div><b>Flags:</b> {r.abcdeFeatures?.filter((f) => f.flag).length || 0} of 6</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading && analyses.length === 0 ? (
        <div className="card empty">Loading saved analysis records...</div>
      ) : analyses.length === 0 ? (
        <div className="card empty">
          No saved analyses yet. Submit a skin photograph on the <b>Skin Disease Detection</b> page to view your history.
        </div>
      ) : (
        <>
          <p className="mut" style={{ fontSize: '13px' }}>
            Check any <b>two</b> records to display a longitudinal side-by-side comparison.
          </p>

          <div className="grid">
            {analyses.map((r) => {
              const isChecked = comparedIds.includes(r._id);
              const isDisabled = comparedIds.length >= 2 && !isChecked;
              const label = r.modelResult?.display_name || r.modelResult?.label || 'Inconclusive';

              return (
                <div key={r._id} className="card" style={{ display: 'flex', flexDirection: 'column' }}>
                  <SecureImage
                    className="th"
                    src={r.thumbUrl || r.imageUrl}
                    alt="Lesion thumbnail"
                    height="140px"
                    objectFit="cover"
                    style={{ width: '100%', borderRadius: '4px' }}
                  />
                  <p className="mut" style={{ fontSize: '12px', margin: '8px 0 4px 0' }}>{fmt(r.createdAt)}</p>
                  <p style={{ margin: '4px 0' }}>
                    <span className={`pill ${r.risk}`}>{r.risk}</span>
                    {r.affectedArea && r.affectedArea.isReliable && r.affectedArea.photoPct !== null && (
                      <span style={{ fontSize: '11px', color: 'var(--mut)', marginLeft: '6px' }}>
                        Area: ~{r.affectedArea.photoPct}% photo
                      </span>
                    )}
                  </p>
                  <p style={{ fontSize: '14px', fontWeight: 600, margin: '4px 0', flex: 1 }}>{label}</p>
                  <p className="mut" style={{ fontSize: '12px', margin: '4px 0 10px 0' }}>
                    {r.summary ? r.summary.split('.')[0] + '.' : ''}
                  </p>

                  <div className="row" style={{ marginTop: 'auto', paddingTop: '8px', borderTop: '1px solid var(--line)' }}>
                    <button
                      type="button"
                      className="btn s"
                      onClick={() => setSelectedReport(r)}
                    >
                      Open report
                    </button>
                    <label className="mut" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={isDisabled}
                        onChange={() => handleCompareToggle(r._id)}
                      />
                      Compare
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '12px', marginTop: '20px' }}>
              <button
                type="button"
                className="btn o s"
                disabled={page <= 1}
                onClick={() => fetchAnalyses(page - 1)}
              >
                &larr; Previous
              </button>
              <span style={{ fontSize: '13px', color: 'var(--mut)' }}>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className="btn o s"
                disabled={page >= totalPages}
                onClick={() => fetchAnalyses(page + 1)}
              >
                Next &rarr;
              </button>
            </div>
          )}
        </>
      )}

      {/* Modal View */}
      <Modal isOpen={!!selectedReport} onClose={() => setSelectedReport(null)}>
        {selectedReport && (
          <div>
            <ReportTable report={selectedReport} />
            <div className="row" style={{ marginTop: '16px', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="btn o"
                onClick={() => setSelectedReport(null)}
              >
                Close
              </button>
              <button
                type="button"
                className="btn"
                style={{ backgroundColor: '#dc2626', color: '#fff' }}
                onClick={() => handleDelete(selectedReport._id)}
              >
                Delete record
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
