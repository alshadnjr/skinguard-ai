import React, { useState, useEffect } from 'react';
import ImagePicker from '../components/ImagePicker';
import TrendChart from '../components/TrendChart';
import SecureImage from '../components/SecureImage';
import { STAGES, SIGNS } from '../utils/constants';
import { api } from '../utils/api';

export default function Wound() {
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupLocation, setNewGroupLocation] = useState('');
  const [showAddGroup, setShowAddGroup] = useState(false);

  const [records, setRecords] = useState([]);
  const [trendData, setTrendData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);

  const [imageData, setImageData] = useState(null);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [manualArea, setManualArea] = useState('');
  const [pixelsPerCm, setPixelsPerCm] = useState('');
  const [stage, setStage] = useState(STAGES[0][0]);
  const [signs, setSigns] = useState([]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState(null);

  // Load all wound groups on mount
  const loadGroups = async () => {
    try {
      const res = await api.get('/wound-groups');
      const list = res.data.woundGroups || [];
      setGroups(list);

      // Select first group or keep existing selection
      if (list.length > 0) {
        setSelectedGroupId((prev) => (list.some((g) => g._id === prev) ? prev : list[0]._id));
      } else {
        setSelectedGroupId('');
      }
    } catch {
      setError('Failed to load wound groups.');
    }
  };

  useEffect(() => {
    loadGroups();
  }, []);

  // When selectedGroupId changes, fetch its records and trend
  const loadGroupDetails = async (groupId) => {
    if (!groupId) {
      setRecords([]);
      setTrendData(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [woundsRes, trendRes] = await Promise.all([
        api.get(`/wounds?woundGroupId=${groupId}`),
        api.get(`/wound-groups/${groupId}/trend`),
      ]);
      setRecords(woundsRes.data.wounds || []);
      setTrendData(trendRes.data);
    } catch {
      setError(err.message || 'Failed to load wound tracking history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedGroupId) {
      loadGroupDetails(selectedGroupId);
    }
  }, [selectedGroupId]);

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;

    try {
      const res = await api.post('/wound-groups', {
        name: newGroupName.trim(),
        location: newGroupLocation.trim(),
      });
      setNewGroupName('');
      setNewGroupLocation('');
      setShowAddGroup(false);
      await loadGroups();
      setSelectedGroupId(res.data._id);
    } catch {
      alert('Failed to create wound group: ' + err.message);
    }
  };

  const handleDeleteGroup = async () => {
    if (!selectedGroupId) return;
    const group = groups.find((g) => g._id === selectedGroupId);
    const name = group ? group.name : 'this wound';

    if (!window.confirm(`Are you sure you want to delete "${name}"? All associated entries and images will be permanently removed.`)) {
      return;
    }

    try {
      await api.delete(`/wound-groups/${selectedGroupId}`);
      await loadGroups();
    } catch {
      alert('Failed to delete wound group: ' + err.message);
    }
  };

  const handleSignToggle = (s) => {
    setSigns((prev) =>
      prev.includes(s) ? prev.filter((item) => item !== s) : [...prev, s]
    );
  };

  const handleSaveWound = async () => {
    if (!selectedGroupId) {
      setError('Please create or select a wound tracking site first.');
      return;
    }
    if (!imageData || !imageData.serverImageUrl) {
      setError('Please choose and upload a photograph first.');
      return;
    }

    setSaving(true);
    setError(null);
    setSlowNotice(false);
    const slowTimer = setTimeout(() => setSlowNotice(true), 3500);

    try {
      const payload = {
        woundGroupId: selectedGroupId,
        imageUrl: imageData.serverImageUrl,
        date,
        stage,
        signs: [...signs],
        notes,
        areaCm2: manualArea ? parseFloat(manualArea) : null,
        pixelsPerCm: pixelsPerCm ? parseFloat(pixelsPerCm) : null,
      };

      await api.post('/wounds', payload);

      // Reset form on success
      setImageData(null);
      setManualArea('');
      setPixelsPerCm('');
      setSigns([]);
      setNotes('');
      setError(null);

      // Reload group records and updated trend
      await loadGroupDetails(selectedGroupId);
    } catch (err) {
      setError(err?.message || 'Could not save wound entry.');
    } finally {
      clearTimeout(slowTimer);
      setSaving(false);
      setSlowNotice(false);
    }
  };

  const handleDeleteRecord = async (id) => {
    if (!window.confirm('Delete this wound entry?')) return;
    try {
      await api.delete(`/wounds/${id}`);
      await loadGroupDetails(selectedGroupId);
    } catch {
      alert('Failed to delete entry: ' + err.message);
    }
  };

  const latestRecord = records[records.length - 1];
  const initialRecord = records[0];

  // Prepare chart points
  const chartPoints = trendData?.series?.map((p) => ({
    d: p.date.slice(5),
    v: p.value || 0,
  })) || [];

  return (
    <div>
      <h1>Wound Monitoring</h1>
      <p className="mut">
        Longitudinal healing trajectory analysis with automated visual segmentation and area quantification.
      </p>

      {/* Wound Group Selection & Management Bar */}
      <div
        className="card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '18px',
          backgroundColor: 'var(--c10)',
          borderColor: 'var(--c1)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <label htmlFor="groupSelect" style={{ fontWeight: 600, color: 'var(--fg)', fontSize: '14px' }}>
            Active Wound Site:
          </label>
          {groups.length > 0 ? (
            <select
              id="groupSelect"
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              style={{ minWidth: '180px', padding: '6px 10px', borderRadius: '6px' }}
            >
              {groups.map((g) => (
                <option key={g._id} value={g._id}>
                  {g.name} {g.location ? `(${g.location})` : ''}
                </option>
              ))}
            </select>
          ) : (
            <span style={{ fontSize: '13px', color: 'var(--mut)' }}>No wound sites created yet.</span>
          )}
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className="btn s"
            onClick={() => setShowAddGroup((v) => !v)}
          >
            {showAddGroup ? 'Cancel' : '+ New Wound Site'}
          </button>
          {selectedGroupId && (
            <button
              type="button"
              className="btn o s"
              style={{ color: '#dc2626', borderColor: '#fca5a5' }}
              onClick={handleDeleteGroup}
            >
              Delete Site
            </button>
          )}
        </div>
      </div>

      {/* Inline Form to Add a New Wound Group */}
      {showAddGroup && (
        <form
          onSubmit={handleCreateGroup}
          className="card"
          style={{ marginBottom: '18px', border: '1px solid var(--c1)' }}
        >
          <h3 style={{ margin: '0 0 10px 0', fontSize: '15px' }}>Create New Wound Tracking Site</h3>
          <div className="two" style={{ marginBottom: '10px' }}>
            <div>
              <label className="f">Wound Site Name *</label>
              <input
                type="text"
                placeholder="e.g. Left Forearm Incision"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="f">Anatomical Location (optional)</label>
              <input
                type="text"
                placeholder="e.g. Forearm, Lower Leg, Abdomen"
                value={newGroupLocation}
                onChange={(e) => setNewGroupLocation(e.target.value)}
              />
            </div>
          </div>
          <button type="submit" className="btn s">
            Save Site
          </button>
        </form>
      )}

      {/* Healing Stages Diagram */}
      <div className="st" style={{ marginBottom: '20px' }}>
        {STAGES.map(([s, d]) => (
          <div key={s} className={latestRecord && latestRecord.stage === s ? 'on' : ''}>
            <b>{s}</b>
            <div className="mut">{d}</div>
          </div>
        ))}
      </div>

      {/* Add New Record Form */}
      <h2>Record an Observation</h2>
      <div className="card" style={{ marginBottom: '22px' }}>
        <div className="two">
          <div>
            <ImagePicker
              image={imageData}
              onImagePick={(f, d) => {
                setImageData(d);
                setError(null);
              }}
              onImageRemove={() => setImageData(null)}
              onError={setError}
            />
          </div>
          <div>
            <label className="f" htmlFor="wd">
              Date of Photograph *
            </label>
            <input
              id="wd"
              type="date"
              max={new Date().toISOString().slice(0, 10)}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={saving}
            />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label className="f" htmlFor="wa">
                  Manual Area (cm²)
                </label>
                <input
                  id="wa"
                  type="number"
                  min="0"
                  step="0.1"
                  value={manualArea}
                  onChange={(e) => setManualArea(e.target.value)}
                  placeholder="e.g. 4.2"
                  disabled={saving}
                />
              </div>
              <div>
                <label className="f" htmlFor="wcal">
                  Calibration (px/cm)
                </label>
                <input
                  id="wcal"
                  type="number"
                  min="1"
                  step="0.5"
                  value={pixelsPerCm}
                  onChange={(e) => setPixelsPerCm(e.target.value)}
                  placeholder="e.g. 20 (from coin/scale)"
                  disabled={saving}
                />
              </div>
            </div>

            <label className="f" htmlFor="ws">
              Current Healing Stage *
            </label>
            <select id="ws" value={stage} onChange={(e) => setStage(e.target.value)} disabled={saving}>
              {STAGES.map(([s]) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <label className="f">Observed Warning Signs</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '6px' }}>
              {SIGNS.map((s) => (
                <label key={s} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    value={s}
                    checked={signs.includes(s)}
                    onChange={() => handleSignToggle(s)}
                    disabled={saving}
                  />
                  {s}
                </label>
              ))}
            </div>

            <label className="f" htmlFor="wn" style={{ marginTop: '10px' }}>
              Clinical / Self-Care Notes
            </label>
            <textarea
              id="wn"
              rows="2"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Dressing change, exudate amount, pain levels..."
              disabled={saving}
            />
          </div>
        </div>

        {error && <div className="err" style={{ marginTop: '12px' }}>{error}</div>}

        <button
          type="button"
          className="btn"
          style={{ marginTop: '14px' }}
          disabled={!imageData || !imageData.serverImageUrl || !selectedGroupId || saving}
          onClick={handleSaveWound}
        >
          {saving ? 'Analyzing & Segmenting Wound...' : 'Save Observation Entry'}
        </button>

        {slowNotice && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              backgroundColor: 'rgba(245, 158, 11, 0.1)',
              border: '1px solid #f59e0b',
              color: '#b45309',
              fontSize: '12px',
              marginTop: '10px',
              lineHeight: '1.4',
            }}
          >
            ⚡ <strong>AI Service Initializing:</strong> Free-tier cloud instances (Render) take ~30–50s to wake up on the first request. Segmentation in progress...
          </div>
        )}
      </div>

      {/* Progress & Trend Section */}
      <h2>Progress &amp; Healing Trajectory</h2>
      {loading ? (
        <div className="card empty">Loading longitudinal records...</div>
      ) : records.length === 0 ? (
        <div className="card empty">
          No records logged for this wound site yet. Upload a photo above to begin tracking.
        </div>
      ) : (
        <>
          {/* Trend Banner */}
          {trendData && (
            <div
              className={`tr ${trendData.trend}`}
              style={{
                padding: '12px 16px',
                borderRadius: '8px',
                marginBottom: '14px',
                fontSize: '14px',
                fontWeight: 600,
              }}
            >
              <span>{trendData.message}</span>
              {trendData.trend !== 'insufficient' && (
                <span style={{ marginLeft: '10px', fontSize: '12px', fontWeight: 'normal', opacity: 0.9 }}>
                  ({trendData.percentChange > 0 ? '+' : ''}{trendData.percentChange}% · Basis: {trendData.measurementBasis})
                </span>
              )}
            </div>
          )}

          {/* Critical Clinical Review Warning Banner */}
          {trendData?.clinicalReviewRecommended && (
            <div
              style={{
                backgroundColor: '#fef2f2',
                borderLeft: '4px solid #ef4444',
                color: '#991b1b',
                padding: '12px 16px',
                borderRadius: '6px',
                marginBottom: '14px',
                fontSize: '13px',
              }}
            >
              <b>🚨 Clinical Review Strongly Recommended:</b> Either persistent wound expansion (&ge; 10%) or high-risk clinical warning signs
              (such as failure to heal, reopening, or expanding margins) have been detected. Prompt in-person medical evaluation is advised.
            </div>
          )}

          {/* All Recorded Signs Summary */}
          {trendData?.warningSigns && trendData.warningSigns.length > 0 && (
            <div className="ban" style={{ marginBottom: '14px' }}>
              <b>Warning signs recorded across timeline:</b> {trendData.warningSigns.join(', ')}.
            </div>
          )}

          {/* SVG Line Chart */}
          <div className="card" style={{ marginBottom: '20px' }}>
            <h3 style={{ margin: '0 0 10px 0', fontSize: '14px', color: 'var(--mut)' }}>
              Area Over Time ({trendData?.measurementBasis || 'relative estimate'})
            </h3>
            <TrendChart
              points={chartPoints}
              unit={trendData?.measurementBasis === 'calibrated cm²' || trendData?.measurementBasis === 'measured cm²' ? 'cm²' : '% of image'}
            />
          </div>

          {/* Initial vs Latest Comparison with Segmentation Mask */}
          {records.length > 1 && (
            <>
              <h2>Initial vs Latest Comparison</h2>
              <div className="two cmp" style={{ marginBottom: '22px' }}>
                {[
                  ['Initial Observation', initialRecord],
                  ['Latest Observation', latestRecord],
                ].map(([label, r]) => (
                  <div key={label} className="card">
                    <span className="tag">{label}</span>
                    <div style={{ display: 'grid', gridTemplateColumns: r.maskOverlayUrl ? '1fr 1fr' : '1fr', gap: '8px', margin: '10px 0' }}>
                      <div>
                        <SecureImage
                          src={r.imageUrl}
                          alt={`${label} photo`}
                          height="140px"
                          objectFit="cover"
                          style={{ width: '100%', borderRadius: '4px' }}
                        />
                        <div style={{ fontSize: '10px', color: 'var(--mut)', textAlign: 'center', marginTop: '2px' }}>Photo</div>
                      </div>
                      {r.maskOverlayUrl && (
                        <div>
                          <SecureImage
                            src={r.maskOverlayUrl}
                            alt={`${label} segmentation`}
                            height="140px"
                            objectFit="cover"
                            style={{ width: '100%', borderRadius: '4px' }}
                          />
                          <div style={{ fontSize: '10px', color: 'var(--c1)', textAlign: 'center', marginTop: '2px', fontWeight: 600 }}>Mask Overlay</div>
                        </div>
                      )}
                    </div>
                    <b>{r.date}</b> &mdash; <span style={{ fontSize: '13px' }}>Stage: {r.stage}</span>
                    <div className="mut" style={{ fontSize: '12px', marginTop: '4px' }}>
                      Area: {r.areaCm2 !== null
                        ? `${r.areaCm2} cm² (${r.measurementBasis})`
                        : (r.autoAreaPct > 0 && r.measurementBasis !== 'unreliable outline'
                            ? `Approx. ${r.autoAreaPct}% (relative estimate)`
                            : 'Outline may be inaccurate – enter size manually')}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* All Records Table */}
          <h2>All Timeline Observations</h2>
          <div className="card" style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Visual</th>
                  <th>Date</th>
                  <th>Stage</th>
                  <th>Area Measurement</th>
                  <th>Warning Signs / Notes</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => {
                  let areaDisplay = 'Outline may be inaccurate – enter size manually';
                  if (r.areaCm2 !== null && r.areaCm2 !== undefined) {
                    areaDisplay = `${r.areaCm2} cm² (${r.measurementBasis})`;
                  } else if (r.autoAreaPct > 0 && r.measurementBasis !== 'unreliable outline') {
                    areaDisplay = `Approx. ${r.autoAreaPct}% (relative estimate)`;
                  }

                  return (
                    <tr key={r._id}>
                      <td>
                        <SecureImage
                          src={r.maskOverlayUrl || r.imageUrl}
                          width="48px"
                          height="48px"
                          style={{ borderRadius: '6px', objectFit: 'cover', display: 'block' }}
                          alt="Wound thumbnail"
                        />
                      </td>
                      <td><b>{r.date}</b></td>
                      <td>{r.stage}</td>
                      <td>
                        <span style={{ fontSize: '13px' }}>{areaDisplay}</span>
                      </td>
                      <td>
                        {r.signs && r.signs.length > 0 && (
                          <div style={{ color: '#dc2626', fontSize: '12px', fontWeight: 600 }}>
                            ⚠ {r.signs.join(', ')}
                          </div>
                        )}
                        {r.notes && <div className="mut" style={{ fontSize: '12px' }}>{r.notes}</div>}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn o s"
                          style={{ color: '#dc2626', borderColor: '#fca5a5' }}
                          onClick={() => handleDeleteRecord(r._id)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
