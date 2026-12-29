import React from 'react';

export default function RiskBanner({ risk = 'MODERATE', modelVersion = 'v1.0.0-mobilenetv2' }) {
  const getRiskLabel = () => {
    if (risk === 'NONE') return 'DEMO ONLY: NO LESION FOUND';
    if (risk === 'RETAKE') return 'IMAGE QUALITY RETAKE';
    if (risk === 'NOT ASSESSED') return 'UNABLE TO ASSESS (NOT ASSESSED)';
    return `DEMO ONLY: ${risk} RISK SCORE`;
  };

  return (
    <div style={{ marginBottom: '16px' }}>
      <div className={`risk ${risk}`}>{getRiskLabel()}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
        <span
          style={{
            display: 'inline-block',
            fontSize: '11px',
            fontWeight: 600,
            padding: '2px 8px',
            borderRadius: '12px',
            backgroundColor: 'var(--c10)',
            color: 'var(--c1)',
            border: '1px solid var(--c1)',
          }}
        >
          Barely trained demo model
        </span>
        <span style={{ fontSize: '12px', color: 'var(--mut)' }}>
          {modelVersion} (HAM10000 Transfer Learning)
        </span>
      </div>
    </div>
  );
}
