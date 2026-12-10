import { useRef, type ChangeEvent } from 'react';
import { Upload, X } from 'lucide-react';
import { ALLOWED_IMAGE_ACCEPT, IMAGE_RULE_TEXT } from '../lib/image';

interface ProductPhotoPickerProps {
  /** Image to show (an object URL for a freshly picked file, or a resolved URL). */
  src?: string | null;
  srcSet?: string;
  /** Called with the picked File; the screen keeps its own validation + deferred upload. */
  onPickFile: (file: File) => void;
  onRemove: () => void;
  /** A validation / upload error to show under the box. */
  error?: string | null;
  /** When true, the box can't be opened (e.g. an already-saved Add-product row). */
  disabled?: boolean;
  /** Whether to show the remove button over a picked photo (default true). */
  canRemove?: boolean;
  alt?: string;
}

/**
 * The one shared product-photo picker for Add product and Edit product: a square
 * (1:1) box matching the customer's product page, so the crop you see here is the
 * crop they get. Each screen keeps its own validation, error messages and deferred
 * upload: this component only owns the square box, the hidden file input and the
 * remove button.
 */
export function ProductPhotoPicker({
  src, srcSet, onPickFile, onRemove, error, disabled, canRemove = true, alt = 'Product photo',
}: ProductPhotoPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-picking the same file
    if (file) onPickFile(file);
  };
  return (
    <div>
      <input ref={inputRef} type="file" accept={ALLOWED_IMAGE_ACCEPT} disabled={disabled} onChange={onChange} style={{ display: 'none' }} />
      <div
        data-testid="product-photo-box"
        onClick={() => { if (!disabled) inputRef.current?.click(); }}
        role="button"
        aria-label={src ? 'Change photo' : 'Upload photo'}
        style={{
          position: 'relative',
          aspectRatio: '1 / 1',
          width: '100%',
          maxWidth: '240px',
          borderRadius: 'var(--radius-field)',
          border: '1px dashed var(--border-strong)',
          background: src ? 'transparent' : 'var(--bg-card-subtle)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px',
          cursor: disabled ? 'default' : 'pointer',
          overflow: 'hidden',
        }}
      >
        {src ? (
          <>
            <img src={src} srcSet={srcSet} alt={alt} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            {canRemove && !disabled && (
              <button
                type="button"
                aria-label="Remove photo"
                onClick={(e) => { e.stopPropagation(); onRemove(); }}
                style={{
                  position: 'absolute', top: '8px', right: '8px', width: '28px', height: '28px',
                  borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.6)', color: 'white',
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                }}
              >
                <X size={14} />
              </button>
            )}
          </>
        ) : (
          <>
            <Upload size={24} style={{ color: 'var(--text-muted)' }} />
            <span className="text-small" style={{ color: 'var(--text-muted)' }}>Click to upload</span>
            <span className="text-xs" style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '0 8px' }}>{IMAGE_RULE_TEXT}</span>
          </>
        )}
      </div>
      {error && <p className="text-xs" style={{ color: 'var(--error-color)', marginTop: '6px' }}>{error}</p>}
    </div>
  );
}
