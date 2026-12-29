import { readFileSync } from 'node:fs';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import App from '../../App';
import { DEMO_WARNING } from '../../utils/constants';

vi.mock('../../utils/api', () => ({ api: { get: () => Promise.reject(new Error('offline')) } }));

it('shows the not-a-health-tool warning, with figures that match the saved test', () => {
  render(<App />);
  expect(screen.getByText(new RegExp(DEMO_WARNING.slice(0, 40)))).toBeInTheDocument();

  const m = JSON.parse(readFileSync('../ml-service/models/metrics_report.json', 'utf8'));
  const classes = Object.values(m.per_class_metrics);
  expect(DEMO_WARNING).toContain(`${(m.overall_accuracy * 100).toFixed(1)}%`);
  expect(DEMO_WARNING).toContain(`${classes.reduce((n, c) => n + c.support, 0)} images`);
  expect(DEMO_WARNING).toContain(`all ${m.per_class_metrics.mel.support} melanomas`);
  expect(m.melanoma_vs_rest_sensitivity).toBe(0);
});
