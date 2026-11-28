// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { shopUrl } from './shopUrl';

const original = Object.getOwnPropertyDescriptor(window, 'location');
afterEach(() => { if (original) Object.defineProperty(window, 'location', original); });

function setOrigin(origin: string) {
  Object.defineProperty(window, 'location', { configurable: true, value: { origin } });
}

describe('shopUrl', () => {
  it('builds the shop link from the current localhost origin', () => {
    setOrigin('http://localhost:3000');
    expect(shopUrl('kiri-brew')).toBe('http://localhost:3000/kiri-brew');
  });

  it('uses a staging host when served from one', () => {
    setOrigin('https://try.manyorder.app');
    expect(shopUrl('kiri-brew')).toBe('https://try.manyorder.app/kiri-brew');
  });

  it('uses the production host in production', () => {
    setOrigin('https://manyorder.app');
    expect(shopUrl('kiri-brew')).toBe('https://manyorder.app/kiri-brew');
  });
});
