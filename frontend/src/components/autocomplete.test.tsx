// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { PhoneField } from './PhoneField';
import { PasswordField } from './PasswordField';
import { FieldInput } from './Field';

afterEach(cleanup);

const ac = (container: HTMLElement) => container.querySelector('input')?.getAttribute('autocomplete');

describe('form autoComplete values', () => {
  it('PhoneField advertises a telephone number', () => {
    const { container } = render(<PhoneField value="" onChange={() => {}} label="Phone" />);
    expect(ac(container)).toBe('tel');
  });

  it('PasswordField forwards current-password and new-password', () => {
    const cur = render(<PasswordField label="Current Password" value="" onChange={() => {}} autoComplete="current-password" />);
    expect(ac(cur.container)).toBe('current-password');
    cleanup();
    const neu = render(<PasswordField label="New Password" value="" onChange={() => {}} autoComplete="new-password" />);
    expect(ac(neu.container)).toBe('new-password');
  });

  it('FieldInput forwards email and off', () => {
    const email = render(<FieldInput label="Email" value="" onChange={() => {}} autoComplete="email" />);
    expect(ac(email.container)).toBe('email');
    cleanup();
    const off = render(<FieldInput label="Store Email" value="" onChange={() => {}} autoComplete="off" />);
    expect(ac(off.container)).toBe('off');
  });
});
