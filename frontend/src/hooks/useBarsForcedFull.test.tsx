// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup, act, waitFor } from '@testing-library/react';
import { useBarsForcedFull } from './useBarsForcedFull';

function Harness() {
  const forced = useBarsForcedFull();
  return <span data-testid="state">{forced ? 'full' : 'free'}</span>;
}

function state() {
  return screen.getByTestId('state').textContent;
}

beforeEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('useBarsForcedFull', () => {
  it('forces full while a real editable field is focused', () => {
    render(<Harness />);
    const input = document.createElement('input');
    document.body.appendChild(input);
    act(() => { input.focus(); });
    expect(state()).toBe('full');
  });

  it('ignores the off-screen readonly helper the copy fallback focuses', () => {
    // Fails before the fix: a readonly/aria-hidden helper textarea used to count
    // as a field, so focusing it (as copyText does) forced the bars full.
    render(<Harness />);
    const helper = document.createElement('textarea');
    helper.setAttribute('readonly', '');
    helper.setAttribute('aria-hidden', 'true');
    helper.tabIndex = -1;
    document.body.appendChild(helper);
    act(() => { helper.focus(); helper.select(); });
    expect(state()).toBe('free');
  });

  it('clears the forced-full state when the focused field is removed from the DOM', async () => {
    // Fails before the fix: removing a focused field fires no focusout on iOS,
    // so the state stayed stuck full. The MutationObserver reconcile clears it.
    render(<Harness />);
    const input = document.createElement('input');
    document.body.appendChild(input);
    act(() => { input.focus(); });
    expect(state()).toBe('full');

    // Remove without dispatching focusout, mimicking the iOS gap.
    act(() => { input.remove(); });
    await waitFor(() => expect(state()).toBe('free'));
  });
});
