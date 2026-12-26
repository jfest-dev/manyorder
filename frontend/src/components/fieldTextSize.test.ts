import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * The text size of every form field comes from ONE source: the shared .mo-field
 * rule in index.css (14px on desktop, 16px on phones). These guards keep a field
 * from drifting back to a hard-coded 13px inline size.
 */
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('field text size has one source', () => {
  it('defines the shared .mo-field rule at 14px with a 16px phone override', () => {
    const css = read('src/index.css');
    expect(css).toContain('.mo-field, .mo-select-trigger { font-size: 14px;');
    expect(css).toContain('.mo-field, .mo-select-trigger { font-size: 16px; }');
  });

  it('has no hard-coded 13px font size in the shared field components', () => {
    for (const rel of ['src/components/Field.tsx', 'src/components/PhoneField.tsx']) {
      expect(read(rel)).not.toMatch(/fontSize:\s*'13px'/);
    }
  });

  it('routes the shared field inputs and triggers through the mo-field class', () => {
    expect(read('src/components/Field.tsx')).toContain('className="mo-field w-full"');
    const phone = read('src/components/PhoneField.tsx');
    expect((phone.match(/className="mo-field"/g) || []).length).toBe(2);
  });

  it('has no hard-coded 13px field text on the Add a store screen', () => {
    expect(read('src/components/screens/CreateStore.tsx')).not.toMatch(/fontSize:\s*'13px'/);
  });
});
