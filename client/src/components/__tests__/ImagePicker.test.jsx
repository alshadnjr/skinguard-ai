import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ImagePicker from '../ImagePicker';

describe('ImagePicker Component', () => {
  it('renders upload instructions and file input', () => {
    render(<ImagePicker image={null} onImagePick={vi.fn()} onImageRemove={vi.fn()} />);
    expect(screen.getByText(/Click or drag a photo here/i)).toBeInTheDocument();
    expect(screen.getByText(/JPG, JPEG or PNG/i)).toBeInTheDocument();
  });

  it('renders image preview and action buttons when image is selected', () => {
    const mockImage = {
      url: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      serverImageUrl: 'http://localhost:5050/api/uploads/img_123.jpg',
    };
    render(<ImagePicker image={mockImage} onImagePick={vi.fn()} onImageRemove={vi.fn()} />);
    expect(screen.getByText('Replace')).toBeInTheDocument();
    expect(screen.getByText('Remove')).toBeInTheDocument();
    expect(screen.getByAltText('Lesion / Wound preview')).toBeInTheDocument();
  });
});
