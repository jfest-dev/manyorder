// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../test-utils/matchMedia';
import { PhoneField } from './PhoneField';

function Harness({ initial }: { initial: string }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <PhoneField value={v} onChange={setV} label="Phone" />
      <div data-testid="val">{v}</div>
    </>
  );
}

beforeEach(() => { cleanup(); mockMatchMedia(false); /* desktop menu */ });

describe('PhoneField', () => {
  it('splits a +65 phone into code and number and does not rewrite it on mount', () => {
    const onChange = vi.fn();
    render(<PhoneField value="+6598887777" onChange={onChange} />);
    expect((screen.getByLabelText('Phone number') as HTMLInputElement).value).toBe('98887777');
    expect(screen.getByRole('button', { name: /Country Singapore \+65/ })).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled(); // untouched phone is never rewritten
  });

  it('shows a legacy value unchanged in the number box with no code selected', () => {
    const onChange = vi.fn();
    render(<PhoneField value="12345" onChange={onChange} />);
    expect((screen.getByLabelText('Phone number') as HTMLInputElement).value).toBe('12345');
    expect(screen.getByRole('button', { name: 'Select country code' })).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('the closed field shows the same country (name + code) as the open list', async () => {
    const user = userEvent.setup();
    render(<PhoneField value="+6598887777" onChange={vi.fn()} />);
    // Closed field: flag + full name + code.
    const trigger = screen.getByRole('button', { name: /Country Singapore \+65/ });
    expect(trigger.textContent).toContain('Singapore');
    expect(trigger.textContent).toContain('+65');

    // Open list: each row shows the same, with the current one selected.
    await user.click(trigger);
    const option = await screen.findByRole('option', { name: /Singapore \+65/ });
    expect(option.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('option', { name: /Indonesia \+62/ })).toBeTruthy();
  });

  it('emits the combined value when the number is edited', async () => {
    const user = userEvent.setup();
    render(<Harness initial="+6591112222" />);
    const input = screen.getByLabelText('Phone number');
    await user.clear(input);
    await user.type(input, '93334444');
    await waitFor(() => expect(screen.getByTestId('val').textContent).toBe('+6593334444'));
  });

  it('switching the country from the list updates the dial code but keeps the number', async () => {
    const user = userEvent.setup();
    render(<Harness initial="+6591112222" />);
    await user.click(screen.getByRole('button', { name: /Country Singapore \+65/ }));
    await user.click(await screen.findByRole('option', { name: /Indonesia \+62/ }));
    await waitFor(() => expect(screen.getByTestId('val').textContent).toBe('+6291112222'));
    expect(screen.getByRole('button', { name: /Country Indonesia \+62/ })).toBeTruthy();
  });
});
