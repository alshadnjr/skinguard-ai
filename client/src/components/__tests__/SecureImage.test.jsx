import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import SecureImage, { normalizeImageUrl } from '../SecureImage';

describe('SecureImage Component (Step 12)', () => {
  it('normalizes hardcoded http://localhost:5050 URLs to relative paths', () => {
    expect(normalizeImageUrl('http://localhost:5050/api/uploads/test.jpg')).toBe('/api/uploads/test.jpg');
    expect(normalizeImageUrl('http://127.0.0.1:5050/api/uploads/test.jpg')).toBe('/api/uploads/test.jpg');
    expect(normalizeImageUrl('/api/uploads/test.jpg')).toBe('/api/uploads/test.jpg');
    expect(normalizeImageUrl('')).toBe('');
    expect(normalizeImageUrl(null)).toBe('');
  });

  it('renders loading skeleton initially while image is loading', () => {
    render(<SecureImage src="/api/uploads/sample.jpg" alt="Test Lesion" />);
    expect(screen.getByRole('status', { name: /loading image/i })).toBeInTheDocument();
  });

  it('transitions to loaded state when image triggers onLoad', () => {
    const handleLoad = vi.fn();
    render(<SecureImage src="/api/uploads/sample.jpg" alt="Test Lesion" onLoad={handleLoad} />);

    const img = screen.getByAltText('Test Lesion');
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute('crossorigin', 'use-credentials');

    fireEvent.load(img);

    expect(handleLoad).toHaveBeenCalled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(img).toHaveStyle({ opacity: '1' });
  });

  it('renders clear fallback and retry button when image triggers onError', () => {
    const handleError = vi.fn();
    render(<SecureImage src="/api/uploads/corrupted.jpg" alt="Test Lesion" onError={handleError} />);

    const img = screen.getByAltText('Test Lesion');
    fireEvent.error(img);

    expect(handleError).toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Image could not be loaded')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('renders error state immediately if src is empty or null', () => {
    render(<SecureImage src="" alt="Missing Image" />);
    expect(screen.getByText('Image could not be loaded')).toBeInTheDocument();
  });

  it('retries loading and returns to loading state when Retry button is clicked', () => {
    render(<SecureImage src="/api/uploads/network_fail.jpg" alt="Test Lesion" />);

    // Trigger error
    const img = screen.getByAltText('Test Lesion');
    fireEvent.error(img);

    expect(screen.getByText('Image could not be loaded')).toBeInTheDocument();

    // Click retry
    const retryBtn = screen.getByRole('button', { name: /retry/i });
    fireEvent.click(retryBtn);

    // Should return to loading skeleton and refresh image src with retry parameter
    expect(screen.getByRole('status')).toBeInTheDocument();
    const refreshedImg = screen.getByAltText('Test Lesion');
    expect(refreshedImg.src).toContain('retry=1');
  });
});

