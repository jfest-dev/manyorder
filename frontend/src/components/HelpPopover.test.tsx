// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HelpPopover } from './HelpPopover';

beforeEach(() => cleanup());

describe('HelpPopover', () => {
  it('toggles the note on click and reflects state in aria-expanded and the label', async () => {
    const user = userEvent.setup();
    render(<HelpPopover text="Completed orders only." />);
    const btn = screen.getByRole('button', { name: 'Show help' });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('note')).toBeNull();

    await user.click(btn);
    const open = screen.getByRole('button', { name: 'Hide help' });
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('note').textContent).toBe('Completed orders only.');

    // Clicking the "?" again closes it.
    await user.click(open);
    expect(screen.getByRole('button', { name: 'Show help' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('closes when the user clicks outside the popover', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <HelpPopover text="Help text." />
        <button type="button">Elsewhere</button>
      </div>,
    );
    await user.click(screen.getByRole('button', { name: 'Show help' }));
    expect(screen.getByRole('note')).toBeTruthy();

    // A pointer press anywhere outside dismisses it (mousedown is what the component listens for).
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show help' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('closes when the user taps outside (touch)', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <HelpPopover text="Help text." />
        <span data-testid="outside">outside area</span>
      </div>,
    );
    await user.click(screen.getByRole('button', { name: 'Show help' }));
    expect(screen.getByRole('note')).toBeTruthy();

    fireEvent.touchStart(screen.getByTestId('outside'));
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('stays open when the press is inside the popover', async () => {
    const user = userEvent.setup();
    render(<HelpPopover text="Help text." />);
    await user.click(screen.getByRole('button', { name: 'Show help' }));
    const note = screen.getByRole('note');
    fireEvent.mouseDown(note);
    expect(screen.getByRole('note')).toBeTruthy();
  });

  it('closes on Escape', async () => {
    const user = userEvent.setup();
    render(<HelpPopover text="Help text." />);
    await user.click(screen.getByRole('button', { name: 'Show help' }));
    expect(screen.getByRole('note')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show help' }).getAttribute('aria-expanded')).toBe('false');
  });
});
