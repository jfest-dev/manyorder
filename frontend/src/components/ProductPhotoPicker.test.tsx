// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { ProductPhotoPicker } from './ProductPhotoPicker';

afterEach(cleanup);

describe('ProductPhotoPicker', () => {
  it('is a square box (1:1, max 240, 1px dashed) with the upload prompt when empty', () => {
    render(<ProductPhotoPicker onPickFile={() => {}} onRemove={() => {}} />);
    const box = screen.getByTestId('product-photo-box');
    expect(box.style.aspectRatio).toBe('1 / 1');
    expect(box.style.maxWidth).toBe('240px');
    expect(box.style.border).toContain('dashed');
    expect(box.style.border).toContain('1px');
    expect(screen.getByText('Click to upload')).toBeTruthy();
  });

  it('shows the picked photo cover-cropped with a remove button', () => {
    const onRemove = vi.fn();
    render(<ProductPhotoPicker src="blob:x" onPickFile={() => {}} onRemove={onRemove} />);
    const img = screen.getByRole('img');
    expect(img.style.objectFit).toBe('cover');
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }));
    expect(onRemove).toHaveBeenCalled();
  });

  it('calls onPickFile with the chosen file', () => {
    const onPickFile = vi.fn();
    const { container } = render(<ProductPhotoPicker onPickFile={onPickFile} onRemove={() => {}} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['x'], 'p.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(onPickFile).toHaveBeenCalledWith(file);
  });
});
