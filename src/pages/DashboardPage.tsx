import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CalendarClock,
  ClipboardList,
  Factory,
  FileImage,
  Plus,
  Recycle,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button, PageHeader, StatusChip } from '../components/ui/primitives';
import { computeDashboardKPIs, getMaterialAvailable, getOrderTotal } from '../lib/calculations';
import { cn, formatDateIN, formatDateTimeIN, formatINR, formatNumberIN } from '../lib/utils';
import { usePackTrackStore } from '../store/usePackTrackStore';
import { ROLE_META } from '../types/models';

const STAGE_COLORS: Record<string, string> = {
  Estimate: '#a97f4f',
  Quoted: '#3b82f6',
  Approved: '#1d4ed8',
  'In Artwork': '#6366f1',
  'Material Allocated': '#8d6439',
  'In Production': '#0284c7',
  'QC Passed': '#059669',
  'Partially Dispatched': '#d97706',
  Dispatched: '#15803d',
};

export function DashboardPage() {
  const store = usePackTrackStore();
  const { activeBranchId, activeRole, settings, orders, artworks, materials, productionJobs, activityLog, machines } = store;

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const kpis = useMemo(
    () => computeDashboardKPIs(store, activeBranchId, fromDate, toDate),
    [store, activeBranchId, fromDate, toDate]
  );

  const branchFilter = (b: string) => activeBranchId === 'ALL' || b === activeBranchId;

  const orderStageData = useMemo(() => {
    const counts: Record<string, number> = {};
    orders
      .filter((o) => !o.archived && o.status !== 'Cancelled' && branchFilter(o.branchId))
      .forEach((o) => {
        counts[o.status] = (counts[o.status] ?? 0) + 1;
      });
    return Object.entries(counts).map(([name, value]) => ({
      name,
      value,
      color: STAGE_COLORS[name] ?? '#64748b',
    }));
  }, [orders, activeBranchId]);

  const machineOutputData = useMemo(() => {
    return machines
      .filter((m) => branchFilter(m.branchId))
      .map((m) => {
        const jobs = productionJobs.filter((j) => !j.archived && j.machineId === m.id && j.stage !== 'Cancelled');
        const accepted = jobs.reduce((s, j) => s + j.accepted, 0);
        const rejects = jobs.reduce((s, j) => s + j.rejected + j.held + j.rework, 0);
        return {
          name: m.code,
          fullName: m.name,
          Accepted: accepted,
          'Reject/Hold': rejects,
        };
      });
  }, [machines, productionJobs, activeBranchId]);

  const upcomingOrders = useMemo(() => {
    return orders
      .filter((o) => !o.archived && !['Dispatched', 'Cancelled'].includes(o.status) && branchFilter(o.branchId))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 6);
  }, [orders, activeBranchId]);

  const pendingArtworks = useMemo(
    () =>
      artworks
        .filter((a) => !a.archived && ['Draft', 'In Review', 'Changes Requested'].includes(a.status) && branchFilter(a.branchId))
        .slice(0, 5),
    [artworks, activeBranchId]
  );

  const lowStockItems = useMemo(
    () =>
      materials
        .filter((m) => !m.archived && getMaterialAvailable(m) <= m.reorder * settings.lowStockAlertMultiplier && branchFilter(m.branchId))
        .slice(0, 5),
    [materials, activeBranchId, settings.lowStockAlertMultiplier]
  );

  const kpiCards = [
    {
      label: 'Orders Due',
      value: formatNumberIN(kpis.ordersDueCount),
      sub: `${kpis.ordersOverdueCount} overdue • ${formatINR(kpis.ordersDueValue)}`,
      icon: ClipboardList,
      to: '/orders',
      accent: 'text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/60',
      warn: kpis.ordersOverdueCount > 0,
    },
    {
      label: 'Artwork Approval',
      value: `${kpis.artworkApprovalRate}%`,
      sub: `${kpis.artworkApprovedCount} approved • ${kpis.artworkPendingCount} pending`,
      icon: FileImage,
      to: '/artwork',
      accent: 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60',
    },
    {
      label: 'Machine Utilisation',
      value: `${kpis.machineUtilisationPercent}%`,
      sub: `${kpis.activeMachinesCount}/${kpis.totalMachinesCount} machines active`,
      icon: Factory,
      to: '/production',
      accent: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60',
    },
    {
      label: 'Material Waste',
      value: `${kpis.materialWastePercent}%`,
      sub: `${formatNumberIN(kpis.materialWasteQty)} units scrap & rejects`,
      icon: Recycle,
      to: '/materials',
      accent: 'text-kraft-800 dark:text-kraft-200 bg-kraft-100 dark:bg-kraft-900/60',
      warn: kpis.materialWastePercent > 5,
    },
    {
      label: 'Dispatched Units',
      value: formatNumberIN(kpis.dispatchedUnits),
      sub: `${formatINR(kpis.dispatchedValue)} • ${formatINR(kpis.totalOutstanding)} due`,
      icon: Truck,
      to: '/dispatch',
      accent: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60',
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Production Command Center"
        codeTag={`ROLE: ${ROLE_META[activeRole].short.toUpperCase()}`}
        subtitle="Live packaging orders, artwork lock status, sheet/film stock, floor QC and dispatches."
        actions={
          <>
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="Filter from date"
                className="rounded-md border border-input bg-card px-2 py-1 text-xs"
              />
              <span className="text-muted-foreground">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="Filter to date"
                className="rounded-md border border-input bg-card px-2 py-1 text-xs"
              />
              {(fromDate || toDate) && (
                <Button variant="ghost" size="xs" onClick={() => { setFromDate(''); setToDate(''); }}>
                  Clear
                </Button>
              )}
            </div>
            <Link to="/orders">
              <Button size="sm">
                <Plus className="h-3.5 w-3.5" /> New Estimate
              </Button>
            </Link>
            <Link to="/production">
              <Button variant="kraft" size="sm">
                <Factory className="h-3.5 w-3.5" /> Production Queue
              </Button>
            </Link>
          </>
        }
      />

      {/* End-to-End Journey Ribbon */}
      <div className="spec-panel px-4 py-3 flex items-center gap-2 overflow-x-auto">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground shrink-0 mr-1">
          Workflow:
        </span>
        {[
          { label: 'Spec & Quote', path: '/products' },
          { label: 'Order Approval', path: '/orders' },
          { label: 'Artwork Lock', path: '/artwork' },
          { label: 'Allocate Sheet/Film', path: '/materials' },
          { label: 'Print / Cut / QC', path: '/production' },
          { label: 'Dispatch & Invoice', path: '/dispatch' },
        ].map((step, i, arr) => (
          <div key={step.path} className="flex items-center gap-2 shrink-0">
            <Link
              to={step.path}
              className="text-xs font-medium px-2.5 py-1 rounded-md bg-kraft-50 dark:bg-kraft-900/50 border border-kraft-200 dark:border-kraft-800 text-foreground hover:border-primary hover:text-primary transition-colors"
            >
              {i + 1}. {step.label}
            </Link>
            {i < arr.length - 1 && <ArrowRight className="h-3 w-3 text-muted-foreground" />}
          </div>
        ))}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              to={card.to}
              className="diecut-card p-4 hover:shadow-md hover:border-primary/60 group block"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">{card.label}</span>
                <div className={cn('h-8 w-8 rounded-md flex items-center justify-center shrink-0', card.accent)}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="text-2xl font-bold tracking-tight tabular-nums text-foreground mt-2">
                {card.value}
              </div>
              <div className={cn('text-[11px] mt-1 truncate', card.warn ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-muted-foreground')}>
                {card.sub}
              </div>
            </Link>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="spec-panel p-4 lg:col-span-3">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Machine Output vs Rejects / Holds</h2>
              <p className="text-[11px] text-muted-foreground">Aggregated from active production &amp; QC logs</p>
            </div>
            <Link to="/reports" className="text-xs text-primary hover:underline">Full report →</Link>
          </div>
          {machineOutputData.length === 0 ? (
            <p className="text-xs text-muted-foreground py-12 text-center">No machine data matches the selected filter.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={machineOutputData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      borderColor: 'hsl(var(--border))',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Accepted" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Reject/Hold" fill="#a97f4f" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="spec-panel p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Order Pipeline Stages</h2>
              <p className="text-[11px] text-muted-foreground">Active non-cancelled orders</p>
            </div>
            <Link to="/orders" className="text-xs text-primary hover:underline">Open board →</Link>
          </div>
          {orderStageData.length === 0 ? (
            <p className="text-xs text-muted-foreground py-12 text-center">No active orders.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={orderStageData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="48%"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={2}
                  >
                    {orderStageData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      borderColor: 'hsl(var(--border))',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Operational Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Upcoming Due Orders */}
        <div className="spec-panel p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold">Upcoming Order Schedule</h2>
            </div>
            <Link to="/orders" className="text-xs text-primary hover:underline">View all orders</Link>
          </div>
          {upcomingOrders.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">No open orders due.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="py-2 pr-2 font-medium">Ref</th>
                    <th className="py-2 px-2 font-medium">Client &amp; Style</th>
                    <th className="py-2 px-2 font-medium text-right">Qty</th>
                    <th className="py-2 px-2 font-medium text-right">Value</th>
                    <th className="py-2 px-2 font-medium">Due Date</th>
                    <th className="py-2 pl-2 font-medium">Stage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {upcomingOrders.map((o) => {
                    const overdue = o.dueDate < new Date().toISOString().slice(0, 10);
                    return (
                      <tr key={o.id} className="hover:bg-muted/40">
                        <td className="py-2 pr-2 font-mono font-medium text-primary whitespace-nowrap">{o.refId}</td>
                        <td className="py-2 px-2">
                          <div className="font-medium text-foreground">{o.clientName}</div>
                          <div className="text-[11px] text-muted-foreground">{o.specSnapshot.productStyle}</div>
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">{formatNumberIN(o.quantity)}</td>
                        <td className="py-2 px-2 text-right tabular-nums font-medium">{formatINR(getOrderTotal(o).totalPayable)}</td>
                        <td className={cn('py-2 px-2 whitespace-nowrap tabular-nums', overdue && 'text-red-600 dark:text-red-400 font-semibold')}>
                          {formatDateIN(o.dueDate, settings.dateFormat)}
                        </td>
                        <td className="py-2 pl-2"><StatusChip status={o.status} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Actionable Reminders + Low Stock */}
        <div className="space-y-4">
          <div className="spec-panel p-4">
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <h2 className="text-sm font-semibold">Pending Artwork ({pendingArtworks.length})</h2>
              </div>
              <Link to="/artwork" className="text-xs text-primary hover:underline">Review</Link>
            </div>
            {pendingArtworks.length === 0 ? (
              <p className="text-xs text-muted-foreground">All active artworks are approved &amp; locked.</p>
            ) : (
              <ul className="space-y-2">
                {pendingArtworks.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 text-xs border-b border-border/60 pb-1.5 last:border-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="font-mono font-medium text-foreground">{a.refId} ({a.version})</div>
                      <div className="text-[11px] text-muted-foreground truncate">{a.localFilePreviewNote}</div>
                    </div>
                    <StatusChip status={a.status} />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="spec-panel p-4">
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-1.5">
                <Boxes className="h-4 w-4 text-kraft-600" />
                <h2 className="text-sm font-semibold">Low Stock Lots ({lowStockItems.length})</h2>
              </div>
              <Link to="/materials" className="text-xs text-primary hover:underline">Store</Link>
            </div>
            {lowStockItems.length === 0 ? (
              <p className="text-xs text-muted-foreground">All material lots are above reorder level.</p>
            ) : (
              <ul className="space-y-2">
                {lowStockItems.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 text-xs border-b border-border/60 pb-1.5 last:border-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="font-medium text-foreground truncate">{m.name}</div>
                      <div className="text-[11px] text-muted-foreground font-mono">{m.rollSheetLot}</div>
                    </div>
                    <span className="text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-400 shrink-0">
                      {getMaterialAvailable(m)} / {m.reorder}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="spec-panel p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold">Recent Floor &amp; System Activity</h2>
          <Link to="/settings" className="text-xs text-primary hover:underline">Full audit log</Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {activityLog.slice(0, 8).map((entry) => (
            <div key={entry.id} className="rounded-md border border-border bg-background/70 p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold text-primary">{entry.entityRef}</span>
                <span className="text-[10px] text-muted-foreground">{formatDateTimeIN(entry.timestamp)}</span>
              </div>
              <p className="font-medium text-foreground mt-1">{entry.action}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">{entry.detail}</p>
              <p className="text-[10px] text-kraft-700 dark:text-kraft-300 mt-1">by {entry.actor}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
