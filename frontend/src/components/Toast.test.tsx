// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Toast } from './Toast';

beforeEach(() => cleanup());

describe('Toast', () => {
  it('shows the message text', () => {
    render(<Toast message="Store link copied" />);
    expect(screen.getByText('Store link copied')).toBeTruthy();
  });

  it('draws the tick as an SVG icon, not a text glyph', () => {
    const { container } = render(<Toast message="Store link copied" />);
    const tick = container.querySelector('.mo-toast-tick') as HTMLElement;
    expect(tick).toBeTruthy();
    // An SVG check, not the ✓ character.
    expect(tick.querySelector('svg')).toBeTruthy();
    expect(tick.textContent).not.toContain('✓');
  });

  it('keeps the tick a fixed 16px circle (cannot stretch)', () => {
    // The roundness is guaranteed in CSS (.mo-toast-tick: width/height 16, aspect-ratio 1,
    // border-radius 50%, flex none). Assert the stylesheet still carries those guards so a
    // future edit can't silently reintroduce a stretchable glyph box.
    // (Read the source rather than computed style, which jsdom does not apply.)
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const block = css.slice(css.indexOf('.mo-toast-tick'), css.indexOf('.mo-toast-tick') + 400);
    expect(block).toContain('aspect-ratio: 1');
    expect(block).toContain('flex: none');
    expect(block).toContain('border-radius: 50%');
    expect(block).toMatch(/width:\s*16px/);
  });
});
