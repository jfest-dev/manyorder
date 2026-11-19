import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// This is frontend/src. Scan every source file under it.
const SRC = dirname(fileURLToPath(import.meta.url));
const SELF = 'no-native-dialogs.test.ts';

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

// Native browser dialogs the app must never use — the styled dialog (useAlert /
// useConfirm) replaces them. window.confirm is caught here; a plain confirm( is left
// alone because that is the useConfirm hook's own result.
const NATIVE = [
  /\bwindow\s*\.\s*(?:alert|confirm|prompt)\s*\(/,
  /(?<![.\w])alert\s*\(/,
  /(?<![.\w])prompt\s*\(/,
];

/** Strip line and block comments so a dialog word inside a comment never trips the guard. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

describe('no native browser dialogs in frontend/src', () => {
  it('uses the styled dialog everywhere — no alert/prompt/window.* dialog calls remain', () => {
    const hits: string[] = [];
    for (const file of sourceFiles(SRC)) {
      if (file.endsWith(SELF)) continue;
      const code = stripComments(readFileSync(file, 'utf8'));
      code.split('\n').forEach((line, i) => {
        if (NATIVE.some((re) => re.test(line))) {
          hits.push(`${file.slice(SRC.length + 1)}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(
      hits,
      `Native browser dialog(s) found. Use the app's styled dialog (useAlert for a message, useConfirm for a question):\n${hits.join('\n')}`,
    ).toEqual([]);
  });
});
