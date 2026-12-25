// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider, useConfirm, useConfirmReason, useConfirmChoice, useAlert, type ConfirmOptions, type ConfirmReasonOptions, type ConfirmReasonResult } from './ConfirmDialog';

function Harness({ opts }: { opts: ConfirmReasonOptions }) {
  const confirmReason = useConfirmReason();
  const [result, setResult] = useState('none');
  return (
    <>
      <button onClick={async () => {
        const r: ConfirmReasonResult | null = await confirmReason(opts);
        setResult(r == null ? 'null' : `${r.reason}|${r.emailOwner}`);
      }}>open</button>
      <div data-testid="result">{result}</div>
    </>
  );
}

const RESTRICTING: ConfirmReasonOptions = {
  title: 'Suspend store?', message: 'The owner will be emailed.',
  confirmLabel: 'Suspend', reasonLabel: 'Reason (shown to the owner)',
};
const RESTORING: ConfirmReasonOptions = {
  title: 'Unsuspend store?', message: 'The store comes back.',
  confirmLabel: 'Unsuspend', reasonLabel: 'Reason (shown to the owner)',
  reasonOptional: true, emailOwnerDefault: true,
};

function AlertHarness() {
  const notify = useAlert();
  const [done, setDone] = useState('pending');
  return (
    <>
      <button onClick={async () => { await notify({ title: 'Order created', message: 'Order #7 is created for Mei.', buttonLabel: 'View order' }); setDone('acknowledged'); }}>open-alert</button>
      <div data-testid="alert-result">{done}</div>
    </>
  );
}

beforeEach(() => cleanup());

describe('the one-button styled dialog', () => {
  it('shows a single-button dialog and resolves when the button is pressed', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><AlertHarness /></ConfirmProvider>);

    await user.click(screen.getByRole('button', { name: 'open-alert' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Order created');
    expect(dialog.textContent).toContain('Order #7 is created for Mei.');
    // Exactly one action button, labelled as given.
    const viewBtn = screen.getByRole('button', { name: 'View order' });
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();

    await user.click(viewBtn);
    await waitFor(() => expect(screen.getByTestId('alert-result').textContent).toBe('acknowledged'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('confirmReason dialog', () => {
  it('requires a reason before confirming, then resolves with it (emailOwner defaults true)', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><Harness opts={RESTRICTING} /></ConfirmProvider>);

    await user.click(screen.getByRole('button', { name: 'open' }));
    const confirmBtn = await screen.findByRole('button', { name: 'Suspend' });
    expect((confirmBtn as HTMLButtonElement).disabled).toBe(true); // nothing typed yet
    expect(screen.queryByLabelText('Email the owner')).toBeNull(); // no checkbox on restricting

    await user.type(screen.getByLabelText('Reason (shown to the owner)'), 'Spam listings');
    expect((confirmBtn as HTMLButtonElement).disabled).toBe(false);

    await user.click(confirmBtn);
    await waitFor(() => expect(screen.getByTestId('result').textContent).toBe('Spam listings|true'));
  });

  it('resolves null when cancelled', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><Harness opts={RESTRICTING} /></ConfirmProvider>);

    await user.click(screen.getByRole('button', { name: 'open' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.getByTestId('result').textContent).toBe('null'));
  });

  it('restoring: confirms with no reason and lets the Email-the-owner box be unticked', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><Harness opts={RESTORING} /></ConfirmProvider>);

    await user.click(screen.getByRole('button', { name: 'open' }));
    const confirmBtn = await screen.findByRole('button', { name: 'Unsuspend' });
    expect((confirmBtn as HTMLButtonElement).disabled).toBe(false); // optional reason: enabled immediately

    await user.click(screen.getByLabelText('Email the owner')); // untick
    await user.click(confirmBtn);
    await waitFor(() => expect(screen.getByTestId('result').textContent).toBe('|false'));
  });
});

function ConfirmHarness({ opts }: { opts: ConfirmOptions }) {
  const confirm = useConfirm();
  return <button onClick={() => { void confirm(opts); }}>open-confirm</button>;
}

describe('dialog button layout', () => {
  it('puts Cancel on the left and the main action on the right, and the main action is primary by default', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><ConfirmHarness opts={{ message: 'Proceed?', confirmLabel: 'Confirm' }} /></ConfirmProvider>);
    await user.click(screen.getByRole('button', { name: 'open-confirm' }));

    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    const confirm = screen.getByRole('button', { name: 'Confirm' });
    // Cancel precedes the main action in the DOM (so it sits on the left of the row).
    expect(cancel.compareDocumentPosition(confirm) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Default main action is the primary (black) button; Cancel is the plain button.
    expect((confirm as HTMLButtonElement).style.background).toContain('--primary-solid');
    expect((cancel as HTMLButtonElement).style.background).toBe('transparent');
  });

  it('uses the destructive (red) button for the main action of a danger dialog', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><ConfirmHarness opts={{ message: 'Delete it?', confirmLabel: 'Delete', tone: 'danger' }} /></ConfirmProvider>);
    await user.click(screen.getByRole('button', { name: 'open-confirm' }));

    const del = await screen.findByRole('button', { name: 'Delete' });
    expect((del as HTMLButtonElement).style.background).toContain('--error-color');
  });
});

function CloseHarness() {
  const confirm = useConfirm();
  const choose = useConfirmChoice();
  const [result, setResult] = useState('none');
  return (
    <>
      <button onClick={async () => setResult(`confirm:${await confirm({ title: 'Update order #7', message: 'Mark it?', confirmLabel: 'Update' })}`)}>open-confirm</button>
      <button onClick={async () => setResult(`choice:${await choose({ title: 'Also refund?', message: 'Pick one', primaryLabel: 'Yes', secondaryLabel: 'No' })}`)}>open-choice</button>
      <div data-testid="close-result">{result}</div>
    </>
  );
}

describe('the close X on dialogs', () => {
  it('a confirm has a 44px Close control that dismisses as false', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><CloseHarness /></ConfirmProvider>);
    await user.click(screen.getByRole('button', { name: 'open-confirm' }));

    const close = await screen.findByRole('button', { name: 'Close' });
    expect(close.style.width).toBe('44px');
    expect(close.style.height).toBe('44px');

    await user.click(close);
    await waitFor(() => expect(screen.getByTestId('close-result').textContent).toBe('confirm:false'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a choice dialog has a Close control that dismisses as null (no choice made)', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><CloseHarness /></ConfirmProvider>);
    await user.click(screen.getByRole('button', { name: 'open-choice' }));

    await screen.findByRole('button', { name: 'Yes' });
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.getByTestId('close-result').textContent).toBe('choice:null'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
