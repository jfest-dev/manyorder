// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { ACTION_LABEL, AUDIT_ACTIONS, readableAction } from './adminActions';

describe('every audit action has a readable label', () => {
  it('has no audit action code without a plain-words label', () => {
    const missing = AUDIT_ACTIONS.filter((code) => !ACTION_LABEL[code]);
    expect(missing, `these audit actions have no readable label: ${missing.join(', ')}`).toEqual([]);
  });

  it('turns a known code into words and falls back to the raw code otherwise', () => {
    expect(readableAction('PROTECT_STORE')).toBe('Protected store');
    expect(readableAction('RESTORE_STORE')).toBe('Restored store');
    expect(readableAction('SOMETHING_NEW')).toBe('SOMETHING_NEW');
  });

  it('labels the follow-up and reminder actions in plain words', () => {
    expect(readableAction('CONTACT_WHATSAPP')).toBe('Sent WhatsApp to owner');
    expect(readableAction('REMIND_SIGNUP')).toBe('Reminded owner to set up a shop');
    expect(readableAction('FOLLOWUP_SNOOZE')).toBe('Snoozed a follow-up');
    expect(readableAction('FOLLOWUP_DONE')).toBe('Marked a follow-up done');
    expect(readableAction('FOLLOWUP_REOPEN')).toBe('Reopened a follow-up');
    // And each is in the list the frontend covers, so the no-missing-label test guards them.
    for (const code of ['CONTACT_WHATSAPP', 'REMIND_SIGNUP', 'FOLLOWUP_SNOOZE', 'FOLLOWUP_DONE', 'FOLLOWUP_REOPEN']) {
      expect(AUDIT_ACTIONS).toContain(code);
    }
  });
});
