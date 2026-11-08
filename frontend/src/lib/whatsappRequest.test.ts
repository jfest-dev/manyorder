// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildWhatsappRequestMessage, generateRefCode, waLink, WhatsappRequestMessageParams } from './whatsapp';

const base: WhatsappRequestMessageParams = {
  shopName: 'Kiri Brew',
  items: [
    { quantity: 2, productName: 'Latte', modifiers: [{ optionName: 'Oat milk' }, { optionName: 'Large' }] },
    { quantity: 1, productName: 'Croissant', notes: 'Warm it up' },
  ],
  totalEstimate: 18.5,
  currency: 'SGD',
  customerName: 'Mei',
  customerPhone: '+65 9123 4567',
  fulfilment: 'PICKUP',
  refCode: 'KB-4821',
};

describe('buildWhatsappRequestMessage', () => {
  it('builds a pickup message with items, options, estimate, contact and ref — no order number or link', () => {
    const msg = buildWhatsappRequestMessage(base);
    expect(msg).toContain("Hi Kiri Brew! I'd like to order:");
    expect(msg).toContain('• 2× Latte (Oat milk, Large)');
    expect(msg).toContain('• 1× Croissant');
    expect(msg).toContain('↳ Notes: Warm it up');
    expect(msg).toContain('Total (estimate): S$18.50');
    expect(msg).toContain('Name: Mei');
    expect(msg).toContain('Phone: +65 9123 4567');
    expect(msg).toContain('Pickup');
    expect(msg).toContain('Ref KB-4821');
    // No order number, no tracking link.
    expect(msg).not.toMatch(/Order #\d/);
    expect(msg).not.toContain('track');
    expect(msg).not.toContain('http');
  });

  it('shows the delivery address and requested time when given', () => {
    const msg = buildWhatsappRequestMessage({
      ...base, fulfilment: 'DELIVERY', address: '1 Coffee Rd, #02-10', requestedTime: 'Today 5pm', notes: 'Leave at door',
    });
    expect(msg).toContain('Delivery to: 1 Coffee Rd, #02-10');
    expect(msg).toContain('Requested: Today 5pm');
    expect(msg).toContain('Notes: Leave at door');
    expect(msg).not.toContain('Pickup');
  });

  it('formats IDR without decimals (Rp 85.000)', () => {
    const msg = buildWhatsappRequestMessage({ ...base, currency: 'IDR', totalEstimate: 85000 });
    expect(msg).toContain('Total (estimate): Rp 85.000');
  });

  it('keeps the wa.me link a safe length for a normal cart', () => {
    const link = waLink('+6591234567', buildWhatsappRequestMessage(base));
    expect(link).not.toBeNull();
    expect(link!.startsWith('https://wa.me/6591234567?text=')).toBe(true);
    expect(link!.length).toBeLessThan(2000); // well under practical URL limits
  });

  it('survives special characters without breaking the link', () => {
    const link = waLink('+6591234567', buildWhatsappRequestMessage({
      ...base, items: [{ quantity: 1, productName: 'Café "Special" & Co. — 100%', notes: 'a\nb' }],
    }));
    expect(link).not.toBeNull();
    // encodeURIComponent escaped the quotes/ampersand/newline.
    expect(link).toContain('%22');
    expect(link).toContain('%26');
  });
});

describe('generateRefCode', () => {
  it('is two letters from the shop name plus four digits', () => {
    expect(generateRefCode('Kiri Brew')).toMatch(/^KI-[2-9A-HJ-NP-Z]{6}$/);
    expect(generateRefCode('seoul & sakura')).toMatch(/^SE-[2-9A-HJ-NP-Z]{6}$/);
  });
  it('falls back to WR when the name has no letters', () => {
    expect(generateRefCode('123 !!!')).toMatch(/^WR-[2-9A-HJ-NP-Z]{6}$/);
    expect(generateRefCode('')).toMatch(/^WR-[2-9A-HJ-NP-Z]{6}$/);
  });
});
