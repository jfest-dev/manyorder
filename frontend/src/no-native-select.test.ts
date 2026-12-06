import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// This is frontend/src. Scan every source file under it.
const SRC = dirname(fileURLToPath(import.meta.url));
const SELF = 'no-native-select.test.ts';

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

// A native <select> element. The app's shared Dropdown is the Radix-based <Select>
// component (capital S); a native lowercase <select> must never appear.
const NATIVE_SELECT = /<select[\s/>]/;

describe('no native <select> in frontend/src', () => {
  it('uses the shared Dropdown (Select) everywhere — no native <select> remains', () => {
    const hits: string[] = [];
    for (const file of sourceFiles(SRC)) {
      if (file.endsWith(SELF)) continue;
      const code = stripComments(readFileSync(file, 'utf8'));
      code.split('\n').forEach((line, i) => {
        if (NATIVE_SELECT.test(line)) hits.push(`${file.slice(SRC.length + 1)}:${i + 1}  ${line.trim()}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
