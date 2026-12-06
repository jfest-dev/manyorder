// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { ShopPicture, shopPictureRadius, shopPictureFontSize } from './ShopPicture';

beforeEach(() => cleanup());

describe('shopPictureRadius', () => {
  // The one shape everywhere: a rounded square whose radius is ~21% of the side,
  // taken from the storefront's reference 76px picture (76 -> 16).
  it('is 21% of the side, rounded, at each size', () => {
    expect(shopPictureRadius(28)).toBe(6);
    expect(shopPictureRadius(40)).toBe(8);
    expect(shopPictureRadius(56)).toBe(12);
    expect(shopPictureRadius(72)).toBe(15);
    expect(shopPictureRadius(76)).toBe(16);
  });

  it('keeps the storefront 76px reference at exactly 16px', () => {
    expect(shopPictureRadius(76)).toBe(16);
  });
});

describe('shopPictureFontSize', () => {
  it('scales the initials with the box and keeps the 76px reference at 26px', () => {
    expect(shopPictureFontSize(76)).toBe(26);
    expect(shopPictureFontSize(48)).toBe(16);
    expect(shopPictureFontSize(28)).toBe(10);
  });
});

describe('ShopPicture rendering', () => {
  it('renders a rounded square, never a circle, at every size', () => {
    for (const size of [28, 36, 48, 64, 72, 76]) {
      cleanup();
      render(<ShopPicture size={size} name="Noodle House" />);
      const box = screen.getByText('NH') as HTMLElement;
      expect(box.style.borderRadius).toBe(`${shopPictureRadius(size)}px`);
      // No circle (50%) and not a pill-rounded value equal to half the side.
      expect(box.style.borderRadius).not.toBe('50%');
      expect(box.style.width).toBe(`${size}px`);
      expect(box.style.height).toBe(`${size}px`);
    }
  });

  it('shows the coloured initials placeholder when there is no logo', () => {
    render(<ShopPicture size={48} name="Noodle House" color="#0F766E" />);
    const box = screen.getByText('NH') as HTMLElement;
    expect(box.style.background).toBe('rgb(15, 118, 110)');
    expect(box.style.color).toBe('rgb(255, 255, 255)');
    // single-word names take just the first letter (the shared rule)
    cleanup();
    render(<ShopPicture size={48} name="Latte" />);
    expect(screen.getByText('L')).toBeTruthy();
  });

  it('falls back to a black box when no colour is given', () => {
    render(<ShopPicture size={48} name="Shop" />);
    const box = screen.getByText('S') as HTMLElement;
    expect(box.style.background).toBe('rgb(0, 0, 0)');
  });

  it('fills the square with the logo image (object-fit cover) and no placeholder', () => {
    render(<ShopPicture size={76} name="Kiri Brew" logoUrl="https://example.com/logo.png" />);
    const img = screen.getByAltText('Kiri Brew') as HTMLImageElement;
    expect(img.style.width).toBe('100%');
    expect(img.style.height).toBe('100%');
    expect(img.style.objectFit).toBe('cover');
    expect(screen.queryByText('KB')).toBeNull();
  });

  it('uses a Cloudinary logo transform and 1x/2x srcset for a Cloudinary URL', () => {
    render(
      <ShopPicture
        size={76}
        name="Kiri Brew"
        logoUrl="https://res.cloudinary.com/demo/image/upload/v1/a/b.png"
        imgWidth={128}
      />,
    );
    const img = screen.getByAltText('Kiri Brew') as HTMLImageElement;
    expect(img.getAttribute('src')).toContain('q_auto:best');
    expect(img.getAttribute('src')).toContain('w_128');
    expect(img.getAttribute('srcset')).toContain('2x');
  });

  it('draws the 1px separator border only when bordered', () => {
    render(<ShopPicture size={36} name="A" bordered />);
    const bordered = screen.getByText('A') as HTMLElement;
    expect(bordered.style.border).toContain('1px solid');
    cleanup();
    render(<ShopPicture size={36} name="A" />);
    const plain = screen.getByText('A') as HTMLElement;
    expect(plain.style.border).toBe('');
  });

  it('shows the fallback node when the name yields no initials', () => {
    render(<ShopPicture size={64} name="   " fallback={<span data-testid="icon" />} />);
    expect(screen.getByTestId('icon')).toBeTruthy();
  });

  it('can render as a span for use inside a button', () => {
    render(<ShopPicture as="span" size={28} name="A" />);
    const box = screen.getByText('A') as HTMLElement;
    expect(box.tagName).toBe('SPAN');
  });
});
