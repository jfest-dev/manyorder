// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { SkeletonBlock, useSkeletonDelay, FormSkeleton } from './Skeleton';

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

describe('FormSkeleton', () => {
  it('shows a 16px title block and four 44px field blocks each with a 12px label block', () => {
    const { container } = render(<FormSkeleton />);
    const blocks = Array.from(container.querySelectorAll('.mo-skeleton')) as HTMLElement[];
    // 1 title + 4 fields * (label + field) = 9 blocks.
    expect(blocks).toHaveLength(9);
    expect(blocks[0].style.height).toBe('16px'); // title
    const labels = blocks.filter((b) => b.style.height === '12px');
    const fields = blocks.filter((b) => b.style.height === '44px');
    expect(labels).toHaveLength(4);
    expect(fields).toHaveLength(4);
    // Field blocks keep the field radius (8), not a card radius.
    expect(fields[0].style.borderRadius).toBe('8px');
  });

  it('constrains its width when maxWidth is given, so a narrow form does not jump', () => {
    const { container } = render(<FormSkeleton maxWidth={620} />);
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.style.maxWidth).toBe('620px');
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
