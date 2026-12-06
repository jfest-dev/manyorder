import type { CSSProperties, ReactNode } from 'react';
import { cloudinaryImage, cloudinarySrcSet } from '../lib/cloudinary';
import { storeInitials } from '../lib/initials';

/**
 * One shape for the shop picture (the store logo, or a coloured initials box when
 * there is no logo) everywhere it is drawn: storefront, the header and sidebar
 * store switchers, All stores, the Create store / Settings logo previews and every
 * live preview. A rounded square whose corner radius is ~21% of the side, taken
 * from the storefront's reference 76px picture (76 -> 16). The initials text scales
 * with the box by the same reference (76 -> 26, i.e. ~34% of the side).
 *
 * The logo always fills the square with object-fit cover and runs through the same
 * Cloudinary pipeline as before (kind 'logo'); non-Cloudinary URLs such as local
 * blob previews pass through unchanged. The 1px #DDDDDD border is opt-in, drawn only
 * where the picture needs separation from its background.
 */

/** Corner radius as a fraction of the side (storefront's 76px -> 16px). */
export const RADIUS_RATIO = 0.21;
/** Initials text as a fraction of the side (storefront's 76px -> 26px). */
export const FONT_RATIO = 0.34;

/** The rounded-square corner radius in px for a picture of the given side. */
export function shopPictureRadius(size: number): number {
  return Math.round(size * RADIUS_RATIO);
}

/** The initials font size in px for a picture of the given side. */
export function shopPictureFontSize(size: number): number {
  return Math.round(size * FONT_RATIO);
}

interface ShopPictureProps {
  /** Side length in px. The picture is always a square. */
  size: number;
  /** Store name - drives the initials placeholder and the default alt text. */
  name: string;
  /** Logo URL (Cloudinary, a local blob preview or any host). Absent -> placeholder. */
  logoUrl?: string | null;
  /** Placeholder fill when there is no logo. The shop colour, or black when unset. */
  color?: string | null;
  /** Alt text for the logo image. Defaults to the store name. */
  alt?: string;
  /** Draw the 1px #DDDDDD separator border (only where the picture needs it). */
  bordered?: boolean;
  /** Cloudinary request width and the <img> size hint. Defaults to size * 2. */
  imgWidth?: number;
  /** Shown instead of the initials when the name yields none (e.g. a neutral icon). */
  fallback?: ReactNode;
  /** Extra content layered over the picture, e.g. an upload spinner. */
  children?: ReactNode;
  /** Root element. Use 'span' inside a <button> (phrasing content). Defaults to 'div'. */
  as?: 'div' | 'span';
  /** Extra styles merged onto the box (layout such as margin, absolute offsets). */
  style?: CSSProperties;
}

export function ShopPicture({
  size, name, logoUrl, color, alt, bordered = false, imgWidth, fallback, children, as: Tag = 'div', style,
}: ShopPictureProps) {
  const radius = shopPictureRadius(size);
  const fontSize = shopPictureFontSize(size);
  const reqWidth = imgWidth ?? size * 2;
  const initials = storeInitials(name);
  const src = logoUrl ? cloudinaryImage(logoUrl, reqWidth, 'logo') : '';
  const srcSet = logoUrl ? cloudinarySrcSet(logoUrl, reqWidth, 'logo') : '';

  return (
    <Tag
      style={{
        position: 'relative',
        width: `${size}px`, height: `${size}px`, flexShrink: 0,
        borderRadius: `${radius}px`, overflow: 'hidden',
        background: logoUrl ? 'transparent' : (color || '#000000'),
        color: '#ffffff', fontWeight: 600, fontSize: `${fontSize}px`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        border: bordered ? '1px solid var(--border-subtle)' : undefined,
        ...style,
      }}
    >
      {logoUrl ? (
        <img
          src={src}
          srcSet={srcSet || undefined}
          width={reqWidth}
          height={reqWidth}
          alt={alt ?? name}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        initials || fallback
      )}
      {children}
    </Tag>
  );
}
