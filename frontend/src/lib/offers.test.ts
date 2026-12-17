import { describe, it, expect } from 'vitest';
import type { PublicOffer } from './api';
import { offerValueLabel, offerScopeWord, offerMinSpendLine, offerExpiry } from './offers';

function offer(overrides: Partial<PublicOffer> = {}): PublicOffer {
  return {
    code: 'SAVE', name: null, type: 'PERCENTAGE', value: 10,
    minSpend: null, firstOrderOnly: false, appliesToDelivery: false,
    storeWide: true, productIds: [], scopeLabel: 'All products', endsAt: null,
    ...overrides,
  };
}

describe('offerValueLabel', () => {
  it('formats percentage, fixed, and free delivery', () => {
    expect(offerValueLabel(offer({ type: 'PERCENTAGE', value: 10 }), 'SGD')).toBe('10% off');
    expect(offerValueLabel(offer({ type: 'FIXED', value: 5 }), 'SGD')).toContain('off');
    expect(offerValueLabel(offer({ type: 'FIXED', value: 5 }), 'SGD')).toMatch(/5/);
    expect(offerValueLabel(offer({ type: 'FREE_DELIVERY', value: 0 }), 'SGD')).toBe('Free delivery');
  });

  it('appends "delivery" for a partial delivery discount', () => {
    expect(offerValueLabel(offer({ type: 'PERCENTAGE', value: 20, appliesToDelivery: true }), 'SGD')).toBe('20% off delivery');
    expect(offerValueLabel(offer({ type: 'FIXED', value: 3, appliesToDelivery: true }), 'SGD')).toMatch(/off delivery$/);
  });
});

describe('offerScopeWord', () => {
  it('is one of the three short words, never a product name or count', () => {
    expect(offerScopeWord(offer({ type: 'FREE_DELIVERY' }))).toBe('Delivery');
    expect(offerScopeWord(offer({ appliesToDelivery: true }))).toBe('Delivery');
    expect(offerScopeWord(offer({ storeWide: true }))).toBe('Whole order');
    // A product-scoped offer never leaks its product names into the word.
    expect(offerScopeWord(offer({ storeWide: false, scopeLabel: 'Coffee', productIds: [1] }))).toBe('Selected items');
  });
});

describe('offerMinSpendLine', () => {
  it('shows the minimum when one is set, else "No min. spend"', () => {
    expect(offerMinSpendLine(offer({ minSpend: null }), 'SGD')).toBe('No min. spend');
    expect(offerMinSpendLine(offer({ minSpend: 0 }), 'SGD')).toBe('No min. spend');
    expect(offerMinSpendLine(offer({ minSpend: 20 }), 'SGD')).toMatch(/^Min\. spend /);
    expect(offerMinSpendLine(offer({ minSpend: 20 }), 'SGD')).toMatch(/20/);
  });
});

describe('offerExpiry', () => {
  it('is empty when there is no end date', () => {
    expect(offerExpiry(offer({ endsAt: null }))).toBe('');
  });

  it('formats an end date as "Valid until …"', () => {
    const s = offerExpiry(offer({ endsAt: '2020-09-30T23:59:59' }));
    expect(s.startsWith('Valid until')).toBe(true);
  });

  it('adds the year only when it is not the current year', () => {
    const thisYear = new Date().getFullYear();
    const withinThisYear = offerExpiry(offer({ endsAt: `${thisYear}-06-15T12:00:00` }));
    expect(withinThisYear).not.toContain(String(thisYear));
    const otherYear = offerExpiry(offer({ endsAt: '2020-09-30T23:59:59' }));
    expect(otherYear).toContain('2020');
  });

  it('ignores an unparseable end date', () => {
    expect(offerExpiry(offer({ endsAt: 'nope' }))).toBe('');
  });
});
