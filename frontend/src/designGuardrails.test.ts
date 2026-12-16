import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLOWLIST, type GuardException } from './designGuardrails.allowlist';

// This file lives in frontend/src. The guard scans every source file under it (tsx, ts and
// css) and fails when a corner radius, a box shadow or a page grey drifts off the guideline.
// Guideline radius scale: checkbox square under 24 wide 4, field or button 8, card 12,
// dropdown or dialog or sheet or shop picture 16, pill 999. It also flags a radius of 8 or
// more (field, card or medium) on an element 24px or smaller, which rounds a small square
// into a circle or a pill. Shadows: only var(--shadow-card) and var(--shadow-overlay) (plus
// none). The old greys E5E7EB and F3F4F6 may not be used as fills.
//
// Two escape hatches:
//   ALLOWLIST (designGuardrails.allowlist.ts): permanent, legitimate exceptions the
//   guideline itself allows (flags, controls over a photo, previews, the scaling shop
//   picture). Each carries a one line reason.
//   BASELINE (below): deviations that already existed and belong to the later full guideline
//   sweep (the selected state ring becoming a 2px black border, floating shadows moving onto
//   the overlay token, the disabled button greys). They are tolerated so the guard passes
//   today, but NOTHING NEW may be added. Fix one and you may delete its baseline entry.

const SRC = dirname(fileURLToPath(import.meta.url));
const SKIP_FILES = new Set(['designGuardrails.test.ts', 'designGuardrails.allowlist.ts', 'no-native-select.test.ts']);

// Pre-existing deviations, deferred to the later guideline sweep. Nothing new may join these.
const BASELINE: Record<GuardException['category'], Array<{ file: string; match: string }>> = {
  radius: [],
  shadow: [
    { file: 'components/HelpPopover.tsx', match: '0 2px 8px rgba(0,0,0,0.12)' },
    { file: 'components/ManualLineComposer.tsx', match: "boxShadow: on ? '0 0 0 1px var(--primary-solid)'" },
    { file: 'components/screens/AllStores.tsx', match: "activeStoreId ? '0 0 0 1px var(--primary-solid)'" },
    { file: 'components/screens/Delivery.tsx', match: "boxShadow: selected ? '0 0 0 1px var(--primary-solid)'" },
    { file: 'components/storefront/ProductDetailView.tsx', match: "boxShadow: on ? '0 0 0 1px var(--primary-solid)'" },
    { file: 'components/storefront/CartDecisionSheet.tsx', match: '0 -8px 30px rgba(0,0,0,0.15)' },
    { file: 'components/storefront/StorefrontApp.tsx', match: '0 0 40px rgba(0,0,0,0.06)' },
  ],
  grey: [
    { file: 'components/storefront/ProductDetailView.tsx', match: "'var(--sf-accent, var(--primary-solid))' : '#E5E7EB'" },
    { file: 'components/storefront/StorefrontView.tsx', match: "enabled ? ACCENT : '#E5E7EB'" },
  ],
};

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|tsx|css)$/.test(name)) out.push(p);
  }
  return out;
}

// Strip comments but keep the line count, so reported line numbers match the file.
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\/\/.*$/gm, '');
}

const RADIUS_OK = new Set(['8', '12', '16', '999', '0']);
function literalRadiusOk(v: string): boolean {
  v = v.trim();
  if (/var\(--(card-radius|radius-field|radius-medium|radius-pill|radius-check)\)/.test(v)) return true;
  if (v === '50%') return true;
  const nums = v.match(/-?\d+(\.\d+)?/g);
  if (!nums) return false;
  if (/\d(em|rem|%)/.test(v)) return false; // a unit other than px
  return nums.every((n) => RADIUS_OK.has(n));
}
function radiusOk(raw: string): boolean {
  const lits = raw.match(/'[^']*'|"[^"]*"/g);
  if (lits) return lits.every((l) => literalRadiusOk(l.slice(1, -1))); // e.g. a ternary of two literals
  return literalRadiusOk(raw.trim());
}
function shadowOk(raw: string): boolean {
  const v = raw.trim().replace(/\s*!important/g, '').replace(/^['"`]|['"`]$/g, '').trim();
  return v.includes('var(--shadow-card)') || v.includes('var(--shadow-overlay)') || v === 'none' || v === 'inherit';
}

const RADIUS_RE = /border(?:Top|Bottom)?(?:Left|Right)?-?[Rr]adius\s*:\s*('[^']*'|"[^"]*"|`[^`]*`|[^,;}\n]+)/g;
const SHADOW_RE = /box-?[Ss]hadow\s*:\s*('[^']*'|"[^"]*"|`[^`]*`|[^,;}\n]+(?:,[^;}\n]+)*)/g;
// A radius value has a "large" branch when any branch resolves to 8 or more and is not a
// real pill (999 or 50%): the field, card and medium tokens, or a literal number 8 or more.
// Used to flag a small square accidentally rounded into a circle or a pill.
function radiusHasLargeBranch(raw: string): boolean {
  const v = raw.trim();
  if (/var\(--(radius-field|card-radius|radius-medium)\)/.test(v)) return true;
  const noVars = v.replace(/var\([^)]*\)/g, ' '); // so --radius-pill etc. carry no number
  let m: RegExpExecArray | null;
  const numRe = /(\d+)(px|%)?/g;
  while ((m = numRe.exec(noVars))) {
    if (m[2] === '%') continue; // a percentage such as 50% is a pill, not a large square
    const n = Number(m[1]);
    if (n >= 8 && n !== 999) return true;
  }
  return false;
}
// We detect only a same line width or height in px (or a bare number), which covers inline
// style objects; a dimension set elsewhere on a multi line rule is not caught.
const DIM_RE = /(?:min-?)?(?:width|height)\s*:\s*(['"`]?)(\d+)(?:px)?\1(?!%)/gi;
const SMALL_PX = 24;

interface Deviation { category: GuardException['category']; rel: string; line: number; text: string; }

function scan(): Deviation[] {
  const devs: Deviation[] = [];
  for (const file of sourceFiles(SRC)) {
    const base = file.slice(SRC.length + 1);
    if (SKIP_FILES.has(base) || /\.test\.(ts|tsx)$/.test(base)) continue;
    const code = stripComments(readFileSync(file, 'utf8'));
    code.split('\n').forEach((line, i) => {
      const text = line.trim();
      let m: RegExpExecArray | null;
      let radiusFlagged = false;
      let hasLargeRadius = false;
      RADIUS_RE.lastIndex = 0;
      while ((m = RADIUS_RE.exec(line))) {
        if (!radiusOk(m[1])) { devs.push({ category: 'radius', rel: base, line: i + 1, text }); radiusFlagged = true; break; }
        if (radiusHasLargeBranch(m[1])) hasLargeRadius = true;
      }
      if (!radiusFlagged && hasLargeRadius) {
        let min = Infinity;
        DIM_RE.lastIndex = 0;
        while ((m = DIM_RE.exec(line))) { const n = Number(m[2]); if (n < min) min = n; }
        if (min <= SMALL_PX) devs.push({ category: 'radius', rel: base, line: i + 1, text });
      }
      if (!/transition/.test(line)) {
        SHADOW_RE.lastIndex = 0;
        while ((m = SHADOW_RE.exec(line))) { if (!shadowOk(m[1])) { devs.push({ category: 'shadow', rel: base, line: i + 1, text }); break; } }
      }
      if (/#E5E7EB|#F3F4F6/i.test(line)) devs.push({ category: 'grey', rel: base, line: i + 1, text });
    });
  }
  return devs;
}

function covered(d: Deviation): boolean {
  const inAllow = ALLOWLIST.some((e) => e.category === d.category && d.rel.endsWith(e.file) && d.text.includes(e.match));
  const inBaseline = BASELINE[d.category].some((e) => d.rel.endsWith(e.file) && d.text.includes(e.match));
  return inAllow || inBaseline;
}

describe('design token guardrails in frontend/src', () => {
  it('has no NEW radius, shadow or grey deviation beyond the allow list and baseline', () => {
    const newDeviations = scan().filter((d) => !covered(d)).map((d) => `[${d.category}] ${d.rel}:${d.line}  ${d.text}`);
    expect(newDeviations).toEqual([]);
  });

  it('baseline holds exactly the deferred deviations it claims (counts stay visible)', () => {
    // Pins the deferred counts so a review sees them: radius fully on the scale, seven
    // floating or selected state shadows and two disabled button greys still to sweep.
    const counts = { radius: BASELINE.radius.length, shadow: BASELINE.shadow.length, grey: BASELINE.grey.length };
    expect(counts).toEqual({ radius: 0, shadow: 7, grey: 2 });
    // Keep the baseline honest: every entry must still match a real deviation, so a fixed
    // one forces its entry to be removed rather than lingering as dead cover.
    const devs = scan();
    const stale = (['radius', 'shadow', 'grey'] as const).flatMap((cat) =>
      BASELINE[cat].filter((e) => !devs.some((d) => d.category === cat && d.rel.endsWith(e.file) && d.text.includes(e.match)))
        .map((e) => `[${cat}] ${e.file}  ${e.match}`),
    );
    expect(stale).toEqual([]);
  });
});
