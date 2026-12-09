import { useEffect, useState } from 'react';
import { adminApi, AdminOverview as AdminOverviewData, AdminMetrics } from '../../lib/api';
import { AdminDashboard } from './AdminDashboard';

interface Props {
  /** Open a store's drill-down from any link in the Overview. */
  onOpenStore: (id: number) => void;
  /** Open the Activity section (from the recent-actions "View all" link). */
  onOpenActivity?: () => void;
  /** Open the Merchants section (from the What happened "View all shops" link). */
  onOpenMerchants?: () => void;
  /** Open the full Follow-ups section (from the Owners who need help card). */
  onViewFollowups?: (stage?: string) => void;
  /** Global totals, shown as the second row of tiles. */
  metrics?: AdminMetrics | null;
}

/** Admin Overview: the plain-words dashboard. The recent admin actions it loads are
 *  passed into the dashboard's recent-actions list. */
export function AdminOverview({ onOpenStore, onOpenActivity, onOpenMerchants, onViewFollowups, metrics }: Props) {
  const [data, setData] = useState<AdminOverviewData | null>(null);

  useEffect(() => {
    let cancelled = false;
    adminApi.overview()
      .then((d) => { if (!cancelled) setData(d); })
      .catch(() => { /* the dashboard is the primary surface; recent actions are optional */ });
    return () => { cancelled = true; };
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <AdminDashboard onOpenStore={onOpenStore} onOpenActivity={onOpenActivity} onOpenMerchants={onOpenMerchants} onViewFollowups={onViewFollowups} metrics={metrics} recentActions={data?.recentActions} />
    </div>
  );
}
