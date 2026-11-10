import { useEffect, useState } from 'react';
import { adminApi, AdminOverview as AdminOverviewData, AdminMetrics } from '../../lib/api';
import { AdminDashboard } from './AdminDashboard';

interface Props {
  /** Open a store's drill-down from any link in the Overview. */
  onOpenStore: (id: number) => void;
  /** Global totals, shown inside the dashboard's More details. */
  metrics?: AdminMetrics | null;
}

/** Admin Overview: the plain-words dashboard. The recent admin actions it loads are
 *  passed into the dashboard's collapsed More details. */
export function AdminOverview({ onOpenStore, metrics }: Props) {
  const [data, setData] = useState<AdminOverviewData | null>(null);

  useEffect(() => {
    let cancelled = false;
    adminApi.overview()
      .then((d) => { if (!cancelled) setData(d); })
      .catch(() => { /* the dashboard is the primary surface; recent actions are optional */ });
    return () => { cancelled = true; };
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginTop: 20 }}>
      <AdminDashboard onOpenStore={onOpenStore} metrics={metrics} recentActions={data?.recentActions} />
    </div>
  );
}
