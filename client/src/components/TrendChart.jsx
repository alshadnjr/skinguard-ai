import React from 'react';

export default function TrendChart({ points = [], unit = 'cm²' }) {
  if (!points || points.length < 2) {
    return <div className="empty">Add at least two records with an area to see the chart.</div>;
  }

  const W = 600;
  const H = 220;
  const P = 36;
  const maxVal = Math.max(...points.map((a) => a.v)) * 1.15 || 1;

  const x = (i) => P + (i * (W - 2 * P)) / (points.length - 1);
  const y = (v) => H - P - (v / maxVal) * (H - 2 * P);

  const polylinePoints = points.map((a, i) => `${x(i)},${y(a.v)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%' }}>
      {/* Horizontal gridlines */}
      {[0, 0.5, 1].map((t) => {
        const val = maxVal * t;
        const yPos = y(val);
        return (
          <React.Fragment key={t}>
            <line
              x1={P}
              x2={W - P}
              y1={yPos}
              y2={yPos}
              stroke="var(--line)"
            />
            <text x="2" y={yPos + 4} fontSize="11" fill="var(--mut)">
              {val.toFixed(1)}
            </text>
          </React.Fragment>
        );
      })}

      {/* Trend polyline */}
      <polyline
        fill="none"
        stroke="#0d9488"
        strokeWidth="3"
        points={polylinePoints}
      />

      {/* Data points */}
      {points.map((a, i) => (
        <React.Fragment key={i}>
          <circle cx={x(i)} cy={y(a.v)} r="5" fill="#0ea5e9" />
          <text
            x={x(i)}
            y={H - 10}
            fontSize="10"
            textAnchor="middle"
            fill="var(--mut)"
          >
            {a.d}
          </text>
        </React.Fragment>
      ))}

      {/* Axis title */}
      <text x={W - P} y="14" fontSize="11" textAnchor="end" fill="var(--mut)">
        Wound area ({unit})
      </text>
    </svg>
  );
}

