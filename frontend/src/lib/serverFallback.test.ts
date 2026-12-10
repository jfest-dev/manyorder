// @vitest-environment node
import { describe, it, expect, afterAll } from 'vitest';
import type { AddressInfo } from 'node:net';
import { server } from '../../server.mjs';

// Start the production server on an ephemeral port for the duration of the suite.
await new Promise<void>((resolve) => server.listen(0, resolve));
const { port } = server.address() as AddressInfo;
const base = `http://127.0.0.1:${port}`;

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('server static fallback', () => {
  it('returns a real 404 for a missing hashed asset, not the SPA shell', async () => {
    const res = await fetch(`${base}/assets/index-DOESNOTEXIST12345.js`);
    expect(res.status).toBe(404);
    // Not index.html: the content type must not be HTML, so a stale import fails cleanly.
    expect(res.headers.get('content-type') || '').not.toContain('text/html');
  });

  it('404s any missing path that has a file extension', async () => {
    const res = await fetch(`${base}/nope-not-here.js`);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type') || '').not.toContain('text/html');
  });
});
