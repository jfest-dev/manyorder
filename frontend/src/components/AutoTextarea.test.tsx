// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../test-utils/matchMedia';
import { AutoTextarea } from './AutoTextarea';

function Harness(props: Partial<React.ComponentProps<typeof AutoTextarea>> & { initial?: string }) {
  const [value, setValue] = useState(props.initial ?? '');
  return (
    <AutoTextarea
      value={value}
      onChange={setValue}
      ariaLabel="Notes"
      maxLength={20}
      {...props}
    />
  );
}

beforeEach(() => cleanup());

describe('AutoTextarea', () => {
  it('shows a character counter that updates and reflects the server limit', async () => {
    mockMatchMedia(false); // desktop
    const user = userEvent.setup();
    render(<Harness maxLength={500} />);
    expect(screen.getByText('0 / 500')).toBeTruthy();
    await user.type(screen.getByLabelText('Notes'), 'hello');
    expect(screen.getByText('5 / 500')).toBeTruthy();
  });

  it('never exceeds the limit', async () => {
    mockMatchMedia(false);
    const user = userEvent.setup();
    render(<Harness maxLength={5} />);
    await user.type(screen.getByLabelText('Notes'), 'abcdefghij');
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('abcde');
    expect(screen.getByText('5 / 5')).toBeTruthy();
  });

  it('offers "Write more" on phones only, opening a full-screen editor that edits the same text', async () => {
    mockMatchMedia(true); // phone
    const user = userEvent.setup();
    render(<Harness maxLength={500} writeMore editorTitle="Product description" initial="Start" />);

    await user.click(screen.getByRole('button', { name: /Write more/ }));
    const editor = await screen.findByRole('dialog', { name: 'Product description' });
    expect(editor).toBeTruthy();

    const big = screen.getByRole('textbox', { name: 'Product description' });
    await user.type(big, '!');
    // Done closes the editor; the edit is kept.
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Product description' })).toBeNull());
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('Start!');
  });

  it('hides "Write more" on desktop', () => {
    mockMatchMedia(false);
    render(<Harness writeMore />);
    expect(screen.queryByRole('button', { name: /Write more/ })).toBeNull();
  });

  it('renders text at 16px on phones so iOS does not zoom', () => {
    mockMatchMedia(true);
    render(<Harness />);
    const ta = screen.getByLabelText('Notes') as HTMLTextAreaElement;
    expect(ta.style.fontSize).toBe('16px');
  });
});
