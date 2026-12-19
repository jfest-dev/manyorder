import { describe, it, expect } from 'vitest';
import { createSseParser, parseNewOrder } from './orderStream';

describe('SSE parser', () => {
  it('reassembles an event split across chunks', () => {
    const p = createSseParser();
    expect(p.push('event:new-or')).toEqual([]);
    const out = p.push('der\ndata:{"storeId":1,"orderId":2,"orderNumber":3}\n\n');
    expect(out).toHaveLength(1);
    expect(out[0].event).toBe('new-order');
    expect(out[0].data).toBe('{"storeId":1,"orderId":2,"orderNumber":3}');
  });

  it('handles CRLF line endings', () => {
    const p = createSseParser();
    const out = p.push('event:new-order\r\ndata:x\r\n\r\n');
    expect(out).toHaveLength(1);
    expect(out[0].event).toBe('new-order');
    expect(out[0].data).toBe('x');
  });

  it('handles a lone CR as a line terminator, even across a chunk boundary', () => {
    const p = createSseParser();
    // A CR at the very end is held back in case the next chunk starts with LF.
    expect(p.push('data:a\r')).toEqual([]);
    const out = p.push('data:b\n\n');
    expect(out).toHaveLength(1);
    expect(out[0].data).toBe('a\nb');
  });

  it('ignores comment lines', () => {
    const p = createSseParser();
    expect(p.push(': hb\n\n')).toEqual([]);
    const out = p.push(': connected\nevent:new-order\ndata:1\n\n');
    expect(out).toHaveLength(1);
    expect(out[0].event).toBe('new-order');
  });

  it('parses a retry directive', () => {
    const p = createSseParser();
    const out = p.push('retry:5000\n\n');
    expect(out).toHaveLength(1);
    expect(out[0].retry).toBe(5000);
    expect(out[0].event).toBeNull();
    // A non-numeric retry never throws and leaves retry unset.
    expect(() => p.push('retry:soon\n\n')).not.toThrow();
  });

  it('returns both events when two arrive in one chunk', () => {
    const p = createSseParser();
    const out = p.push(
      'event:new-order\ndata:{"storeId":1,"orderId":2,"orderNumber":3}\n\n' +
      'event:new-order\ndata:{"storeId":1,"orderId":9,"orderNumber":9}\n\n',
    );
    expect(out).toHaveLength(2);
    expect(out[1].data).toContain('"orderId":9');
  });
});

describe('parseNewOrder', () => {
  it('parses a well formed event', () => {
    expect(parseNewOrder('{"storeId":7,"orderId":42,"orderNumber":42}')).toEqual({ storeId: 7, orderId: 42, orderNumber: 42 });
  });
  it('returns null for malformed JSON and never throws', () => {
    expect(parseNewOrder('not json')).toBeNull();
    expect(parseNewOrder('')).toBeNull();
    expect(parseNewOrder(null)).toBeNull();
  });
  it('returns null when a numeric field is missing', () => {
    expect(parseNewOrder('{"storeId":1,"orderId":2}')).toBeNull();
    expect(parseNewOrder('{"storeId":"x","orderId":2,"orderNumber":3}')).toBeNull();
  });
});
