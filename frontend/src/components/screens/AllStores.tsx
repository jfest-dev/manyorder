import { Button } from '../Button';
import { ShopPicture } from '../ShopPicture';
import { shopUrl } from '../../lib/shopUrl';
import { Plus, ExternalLink, Check } from 'lucide-react';

interface Store {
  id: string;
  name: string;
  slug: string;
  color: string;
  logo?: string;
}

interface AllStoresProps {
  stores: Store[];
  activeStoreId: string;
  onStoreChange: (storeId: string) => void;
  onNavigate: (screen: string) => void;
  storeLimit?: number;
  /** Only owners can create stores; staff never see the Create Store button. */
  isOwner?: boolean;
}

export function AllStores({ stores, activeStoreId, onStoreChange, onNavigate, storeLimit = 5, isOwner = true }: AllStoresProps) {
  const atLimit = stores.length >= storeLimit;

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ marginBottom: '32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ marginBottom: '8px' }}>All Stores</h1>
          <p className="text-small" style={{ color: 'var(--text-secondary)' }}>
            Manage and switch between your stores
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)', marginTop: '4px' }}>
            {stores.length} / {storeLimit} stores used
          </p>
        </div>
        {isOwner && (
          <div style={{ display: 'flex', gap: '12px' }}>
            <Button variant="primary" disabled={atLimit} onClick={() => onNavigate('stores-create')}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Plus size={16} />
                {atLimit ? 'Store limit reached' : 'Create Store'}
              </div>
            </Button>
          </div>
        )}
      </div>

      {/* Store List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {stores.map((store) => (
          <div
            key={store.id}
            style={{
              background: 'var(--bg-card)',
              // Chosen store: the shop-pick rule - a 1px black border plus a 1px
              // black ring (box-shadow, outside the box) so the card size is
              // identical to the unchosen cards. No hover border change.
              border: `1px solid ${store.id === activeStoreId ? 'var(--primary-solid)' : 'var(--border-subtle)'}`,
              boxShadow: store.id === activeStoreId ? '0 0 0 1px var(--primary-solid)' : undefined,
              borderRadius: 'var(--radius-medium)',
              padding: '20px',
              display: 'flex',
              alignItems: 'center',
              gap: '16px',
              transition: 'all 0.15s ease',
              cursor: store.id !== activeStoreId ? 'pointer' : 'default',
            }}
            onClick={() => {
              if (store.id !== activeStoreId) {
                onStoreChange(store.id);
              }
            }}
          >
            {/* Store Logo/Avatar */}
            <ShopPicture size={48} name={store.name} logoUrl={store.logo} color={store.color} />

            {/* Store Info */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                <h3 style={{ fontWeight: 600, fontSize: '15px' }}>{store.name}</h3>
                {store.id === activeStoreId && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '2px 8px',
                      background: '#ECFDF5',
                      color: '#059669',
                      borderRadius: 'var(--radius-pill)',
                      fontSize: '11px',
                      fontWeight: 600,
                    }}
                  >
                    <Check size={12} />
                    Active
                  </span>
                )}
              </div>
              <p className="text-small" style={{ color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                manyorder.app/{store.slug}
              </p>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  window.open(shopUrl(store.slug), '_blank');
                }}
                style={{
                  padding: '8px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  background: 'transparent',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-field)',
                  cursor: 'pointer',
                  color: 'var(--text-secondary)',
                  transition: 'all 0.15s ease',
                  fontSize: '13px',
                  fontWeight: 500,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'var(--bg-card-subtle)';
                  e.currentTarget.style.borderColor = 'var(--border-strong)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'transparent';
                  e.currentTarget.style.borderColor = 'var(--border-subtle)';
                }}
              >
                <ExternalLink size={16} />
                <span className="button-text">Visit Store</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Mobile Responsive Styles */}
      <style>{`
        @media (max-width: 768px) {
          .button-text {
            display: none;
          }
        }
      `}</style>
    </div>
  );
}