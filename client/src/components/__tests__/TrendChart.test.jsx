import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import TrendChart from '../TrendChart';

describe('TrendChart Component', () => {
  it('renders empty message when fewer than 2 points are provided', () => {
    render(<TrendChart points={[{ d: '11-01', v: 10 }]} />);
    expect(screen.getByText(/Add at least two records/i)).toBeInTheDocument();
  });

  it('renders SVG chart with polyline and points when data is provided', () => {
    const points = [
      { d: '11-01', v: 15 },
      { d: '11-07', v: 10 },
      { d: '11-14', v: 6 },
    ];
    const { container } = render(<TrendChart points={points} unit="cm²" />);
    const polyline = container.querySelector('polyline');
    expect(polyline).toBeInTheDocument();
    expect(screen.getByText(/Wound area \(cm²\)/i)).toBeInTheDocument();
    expect(screen.getByText('11-01')).toBeInTheDocument();
    expect(screen.getByText('11-14')).toBeInTheDocument();
  });
});

