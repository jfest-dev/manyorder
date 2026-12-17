import * as RP from '@radix-ui/react-popover';
import { ChevronDown } from 'lucide-react';
import { Checkbox } from './Checkbox';
import { tagColor } from '../lib/palette';
import { tagKey, type TagTallyEntry } from '../lib/tags';

/**
 * A multi-select tag filter built on the shared Dropdown look (Radix Popover for positioning,
 * click-outside, Escape and focus). The trigger is a field-style button like the shared
 * Select. Each option is a row with a colour dot, the tag name and the count of rows that
 * carry it; ticking several matches rows that have ANY ticked tag. The caller does the
 * matching with matchesAnyTag; this component only shows the options and reports toggles.
 *
 * Selection is tracked by the lower-cased tag key, so casing never splits a tag. On phones it
 * behaves like the other filter dropdowns on the screen (a positioned panel, not a sheet).
 */
export function TagFilterDropdown({ tags, selectedKeys, onToggle, height = 40, triggerStyle, ariaLabel = 'Tags filter' }: {
  tags: TagTallyEntry[];
  selectedKeys: string[];
  onToggle: (key: string) => void;
  height?: number;
  triggerStyle?: React.CSSProperties;
  ariaLabel?: string;
}) {
  const selected = new Set(selectedKeys.map(tagKey));
  const n = selected.size;
  const label = n === 0 ? 'All tags' : `${n} tag${n === 1 ? '' : 's'}`;

  return (
    <RP.Root>
      <RP.Trigger
        aria-label={ariaLabel}
        className="mo-select-trigger"
        style={{
          width: '100%', height, padding: '0 12px', display: 'flex', alignItems: 'center',
          justifyContent: 'space-between', gap: '8px', border: '1px solid var(--border-strong)',
          borderRadius: 'var(--radius-field)', background: 'var(--bg-card)',
          color: n === 0 ? 'var(--text-muted)' : 'var(--text-primary)', fontFamily: 'inherit',
          fontSize: 14, outline: 'none', cursor: tags.length === 0 ? 'default' : 'pointer', ...triggerStyle,
        }}
        disabled={tags.length === 0}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
        <ChevronDown size={16} style={{ color: 'var(--text-muted)', flexShrink: 0, transition: 'transform 0.15s ease' }} />
      </RP.Trigger>
      <RP.Portal>
        <RP.Content
          align="start"
          sideOffset={6}
          className="mo-select-content"
          style={{
            minWidth: 'var(--radix-popover-trigger-width)',
            maxHeight: 'var(--radix-popover-content-available-height)',
            background: 'var(--bg-card)', border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-medium)', boxShadow: 'var(--shadow-overlay)',
            overflow: 'auto', zIndex: 1300,
          }}
        >
          <div style={{ padding: '4px' }} role="group" aria-label={ariaLabel}>
            {tags.map((t) => {
              const key = tagKey(t.name);
              const on = selected.has(key);
              const c = tagColor(t.color);
              return (
                <label key={key} className="mo-select-item"
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 10px',
                    borderRadius: 'var(--radius-field)', cursor: 'pointer', userSelect: 'none', minHeight: 36,
                  }}>
                  <Checkbox checked={on} onChange={() => onToggle(key)} ariaLabel={t.name} />
                  <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 'var(--radius-pill)', background: c.dot, flexShrink: 0 }} />
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</span>
                  <span className="text-xs" style={{ color: 'var(--text-secondary)', flexShrink: 0 }}>{t.count}</span>
                </label>
              );
            })}
          </div>
        </RP.Content>
      </RP.Portal>
    </RP.Root>
  );
}
