// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { storefrontApi } from './api';

const payload = {
  refCode: 'KB-1234', customerName: 'Mei', customerPhone: '91234567',
  fulfilmentMethod: 'PICKUP' as const, items: [{ productId: 1, quantity: 1 }],
};

beforeEach(() => { vi.restoreAllMocks(); });
afterEach(() => { vi.restoreAllMocks(); });

describe('whatsappRequestBeacon', () => {
  it('POSTs with keepalive to the request endpoint and never returns a promise', () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    const result = storefrontApi.whatsappRequestBeacon('kiri', payload);
    expect(result).toBeUndefined(); // fire-and-forget
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/public/stores/kiri/whatsapp-requests');
    expect(init.method).toBe('POST');
    expect(init.keepalive).toBe(true);
    expect(JSON.parse(init.body).refCode).toBe('KB-1234');
  });

  it('does not throw when fetch rejects, and falls back to sendBeacon', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
    const sendBeacon = vi.fn().mockReturnValue(true);
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('navigator', { sendBeacon } as unknown as Navigator);
    expect(() => storefrontApi.whatsappRequestBeacon('kiri', payload)).not.toThrow();
    // let the rejected fetch's .catch run
    await Promise.resolve();
    await Promise.resolve();
    expect(sendBeacon).toHaveBeenCalledTimes(1);
  });

  it('does not throw when fetch itself is missing (uses sendBeacon)', () => {
    const sendBeacon = vi.fn().mockReturnValue(true);
    vi.stubGlobal('fetch', undefined);
    vi.stubGlobal('navigator', { sendBeacon } as unknown as Navigator);
    expect(() => storefrontApi.whatsappRequestBeacon('kiri', payload)).not.toThrow();
    expect(sendBeacon).toHaveBeenCalledTimes(1);
  });
});
