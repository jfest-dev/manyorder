// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { SkeletonBlock, useSkeletonDelay } from './Skeleton';

afterEach(() => cleanup());

function Probe({ active }: { active: boolean }) {
  const shown = useSkeletonDelay(active);
  return <div data-testid="probe">{shown ? 'shown' : 'hidden'}</div>;
}

describe('SkeletonBlock', () => {
  it('renders a grey block with the given radius, hidden from screen readers', () => {
    const { container } = render(<SkeletonBlock width={40} height={14} radius={8} />);
    const el = container.querySelector('.mo-skeleton') as HTMLElement;
    expect(el).not.toBeNull();
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.style.borderRadius).toBe('8px');
  });
});

describe('useSkeletonDelay', () => {
  it('shows nothing for the first 300ms, then the skeleton', () => {
    vi.useFakeTimers();
    try {
      render(<Probe active />);
      expect(screen.getByTestId('probe').textContent).toBe('hidden');
      act(() => { vi.advanceTimersByTime(299); });
      expect(screen.getByTestId('probe').textContent).toBe('hidden');
      act(() => { vi.advanceTimersByTime(1); });
      expect(screen.getByTestId('probe').textContent).toBe('shown');
    } finally {
      vi.useRealTimers();
    }
  });

  it('stays hidden when inactive, so a fast load or an on-screen refresh never flashes grey', () => {
    vi.useFakeTimers();
    try {
      render(<Probe active={false} />);
      act(() => { vi.advanceTimersByTime(1000); });
      expect(screen.getByTestId('probe').textContent).toBe('hidden');
    } finally {
      vi.useRealTimers();
    }
  });
});
