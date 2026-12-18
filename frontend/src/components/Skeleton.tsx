import { useEffect, useState, type CSSProperties } from 'react';
import { Card } from './Card';
import { useMediaQuery } from '../hooks/useMediaQuery';

/**
 * Show a loading skeleton only after `delay` ms, so a fast load never flashes grey. Returns
 * false at once when `active` goes false (the data arrived, or an error replaced it). The
 * caller decides what "first load" means (loading with nothing on screen yet); a refresh of
 * data already on screen should not pass active=true, so it keeps the old content.
 */
export function useSkeletonDelay(active: boolean, delay = 300): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active) { setShown(false); return; }
    const t = setTimeout(() => setShown(true), delay);
    return () => clearTimeout(t);
  }, [active, delay]);
  return shown;
}

/**
 * One grey loading block in the shape of real content. Fill is the subtle card grey
 * (#F5F5F5); text lines use radius 8, larger blocks pass their own radius. It pulses softly,
 * and stays still under prefers-reduced-motion (both handled by the .mo-skeleton CSS).
 */
export function SkeletonBlock({ width = '100%', height = 14, radius = 8, style }: {
  width?: number | string;
  height?: number | string;
  radius?: number;
  style?: CSSProperties;
}) {
  return <div className="mo-skeleton" aria-hidden="true" style={{ width, height, borderRadius: radius, ...style }} />;
}

/** A stat-card-shaped skeleton: the 40px icon tile and two text lines inside a white card. */
export function StatCardSkeleton() {
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <SkeletonBlock width={40} height={40} radius={8} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <SkeletonBlock width="50%" height={12} style={{ marginBottom: 8 }} />
          <SkeletonBlock width="70%" height={20} />
        </div>
      </div>
    </Card>
  );
}

/** A chart-card-shaped skeleton: the heading row and a tall chart block (180 / 140 on phones). */
export function ChartCardSkeleton() {
  const isPhone = useMediaQuery('(max-width: 767px)');
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
        <SkeletonBlock width={140} height={16} />
        <SkeletonBlock width={72} height={12} />
      </div>
      <SkeletonBlock width="100%" height={isPhone ? 140 : 180} radius={8} />
    </Card>
  );
}

/**
 * A form-card-shaped skeleton for a screen that loads a record into a form: a 16px
 * title block, then `fields` groups of a 12px label block above a 44px field block,
 * inside one white card. Pass `maxWidth` to match a narrow form so nothing jumps when
 * the real fields arrive.
 */
export function FormSkeleton({ fields = 4, maxWidth }: { fields?: number; maxWidth?: number | string }) {
  return (
    <div style={{ maxWidth }}>
      <Card>
        <SkeletonBlock width={160} height={16} style={{ marginBottom: 20 }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {Array.from({ length: fields }).map((_, i) => (
            <div key={i}>
              <SkeletonBlock width={100} height={12} style={{ marginBottom: 8 }} />
              <SkeletonBlock width="100%" height={44} radius={8} />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/**
 * A whole-page skeleton on the normal page background: a 20px title block and a few
 * white cards, each with a short heading line and two grey text lines. Used for the
 * app shell and admin first loads so a page never shows a lone loading line.
 */
export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div>
      <SkeletonBlock width={180} height={20} style={{ marginBottom: 20 }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {Array.from({ length: cards }).map((_, i) => (
          <Card key={i}>
            <SkeletonBlock width="40%" height={16} style={{ marginBottom: 12 }} />
            <SkeletonBlock width="100%" height={14} style={{ marginBottom: 8 }} />
            <SkeletonBlock width="80%" height={14} />
          </Card>
        ))}
      </div>
    </div>
  );
}

/**
 * A storefront-shaped skeleton: a header block, a row of category chip blocks (radius
 * 999), then a two column grid of six product cards, each a square photo block (radius
 * 16, the shop picture shape) above a name and price line. Greys only, no shop colour.
 */
export function ShopSkeleton() {
  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <SkeletonBlock width="100%" height={64} radius={16} />
      <div style={{ display: 'flex', gap: 8 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonBlock key={i} width={72} height={32} radius={999} />
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <SkeletonBlock width="100%" height="auto" radius={16} style={{ aspectRatio: '1 / 1' }} />
            <SkeletonBlock width="80%" height={14} />
            <SkeletonBlock width="50%" height={12} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A small side-card skeleton: a heading and a few short rows, with a short last line. */
export function ListCardSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <Card>
      <SkeletonBlock width={120} height={16} style={{ marginBottom: 12 }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {Array.from({ length: rows }).map((_, i) => (
          <SkeletonBlock key={i} width={`${70 - i * 8}%`} height={14} />
        ))}
      </div>
    </Card>
  );
}
