import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import RiskBanner from '../RiskBanner';

describe('RiskBanner Component', () => {
  it('renders specified risk level correctly', () => {
    render(<RiskBanner risk="HIGH" modelVersion="v1.0.0-mobilenetv2" />);
    expect(screen.getByText('DEMO ONLY: HIGH RISK SCORE')).toBeInTheDocument();
  });

  it('renders NONE risk as a demo result, not a clean bill of health', () => {
    render(<RiskBanner risk="NONE" modelVersion="v1.0.0-mobilenetv2" />);
    expect(screen.getByText('DEMO ONLY: NO LESION FOUND')).toBeInTheDocument();
  });

  it('renders RETAKE risk as IMAGE QUALITY RETAKE', () => {
    render(<RiskBanner risk="RETAKE" modelVersion="v1.0.0-mobilenetv2" />);
    expect(screen.getByText('IMAGE QUALITY RETAKE')).toBeInTheDocument();
  });

  it('renders NOT ASSESSED risk as UNABLE TO ASSESS', () => {
    render(<RiskBanner risk="NOT ASSESSED" modelVersion="v1.0.0-mobilenetv2" />);
    expect(screen.getByText('UNABLE TO ASSESS (NOT ASSESSED)')).toBeInTheDocument();
  });

  it('renders untrained demo badge and model version', () => {
    render(<RiskBanner risk="LOW" modelVersion="v1.0.0-mobilenetv2" />);
    expect(screen.getByText('Barely trained demo model')).toBeInTheDocument();
    expect(screen.getByText(/v1.0.0-mobilenetv2/)).toBeInTheDocument();
  });

  it('does NOT render legacy Demonstration mode banner', () => {
    render(<RiskBanner risk="MODERATE" />);
    expect(screen.queryByText(/Demonstration mode/i)).not.toBeInTheDocument();
  });
});

