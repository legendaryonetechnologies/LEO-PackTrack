import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button, PageHeader, StatusChip } from '../components/ui/primitives';
import {
  computeDashboardKPIs,
  getDispatchFinancials,
  getDispatchOutstanding,
  getDispatchPaidAmount,
  getOrderTotal,
} from '../lib/calculations';
import { exportToCSV, exportToExcel, exportToPDF } from '../lib/exportUtils';
import { formatDateIN, formatINR, formatNumberIN } from '../lib/utils';
import { usePackTrackStore } from '../store/usePackTrackStore';

type ReportTab = 'orders_due' | 'artwork' | 'utilisation' | 'waste' | 'dispatched';

export function ReportsPage() {
  const store = usePackTrackStore();
  const { activeBranchId, settings, orders, artworks, machines, productionJobs, stockMovements, materials, dispatches, payments } = store;

  const [tab, setTab] = useState<ReportTab>('orders_due');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const branchOk = (b: string) => activeBranchId === 'ALL' || b === activeBranchId;
  const dateOk = (iso: string) => {
    const d = iso.slice(0, 10);
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  const kpis = useMemo(
    () => computeDashboardKPIs(store, activeBranchId, fromDate, toDate),
    [store, activeBranchId, fromDate, toDate]
  );

  const ordersRows = useMemo(
    () => orders.filter((o) => !o.archived && o.status !== 'Cancelled' && branchOk(o.branchId) && dateOk(o.dueDate)),
    [orders, activeBranchId, fromDate, toDate]
  );

  const artworkRows = useMemo(
    () => artworks.filter((a) => !a.archived && branchOk(a.branchId) && dateOk(a.updatedAt)),
    [artworks, activeBranchId, fromDate, toDate]
  );

  const machineRows = useMemo(() => {
    return machines
      .filter((m) => branchOk(m.branchId))
      .map((m) => {
        const jobs = productionJobs.filter((j) => !j.archived && j.machineId === m.id && j.stage !== 'Cancelled' && dateOk(j.scheduledDate));
        const planned = jobs.reduce((s, j) => s + j.quantityPlanned, 0);
        const actual = jobs.reduce((s, j) => s + j.quantityActual, 0);
        const accepted = jobs.reduce((s, j) => s + j.accepted, 0);
        const rejected = jobs.reduce((s, j) => s + j.rejected, 0);
        const util = m.capacityPerShift > 0 ? Math.min(100, Math.round((actual / (m.capacityPerShift * 2)) * 100)) : 0;
        return { code: m.code, name: m.name, operation: m.operation, jobs: jobs.length, planned, actual, accepted, rejected, util };
      });
  }, [machines, productionJobs, activeBranchId, fromDate, toDate]);

  const wasteRows = useMemo(() => {
    return stockMovements
      .filter((mv) => mv.type === 'Waste' && dateOk(mv.timestamp))
      .map((mv) => {
        const mat = materials.find((x) => x.id === mv.materialId);
        return {
          refId: mv.refId,
          date: mv.timestamp,
          material: mat ? `${mat.materialSku} — ${mat.name}` : mv.materialId,
          lot: mat?.rollSheetLot ?? '—',
          qty: mv.quantity,
          unit: mat?.unit ?? '',
          estCost: mv.quantity * (mat?.unitCost ?? 0),
          reason: mv.reason,
        };
      });
  }, [stockMovements, materials, fromDate, toDate]);

  const dispatchRows = useMemo(
    () => dispatches.filter((d) => !d.archived && d.invoiceStatus !== 'Void' && d.status !== 'Cancelled' && branchOk(d.branchId) && dateOk(d.deliveryDate)),
    [dispatches, activeBranchId, fromDate, toDate]
  );

  const exportCurrent = (format: 'csv' | 'xlsx' | 'pdf') => {
    const sub = `Branch: ${activeBranchId} • Range: ${fromDate || 'All'} to ${toDate || 'All'}`;
    if (tab === 'orders_due') {
      const cols = [
        { header: 'Order Ref', accessor: (r: typeof ordersRows[number]) => r.refId },
        { header: 'Client', accessor: (r: typeof ordersRows[number]) => r.clientName },
        { header: 'Product', accessor: (r: typeof ordersRows[number]) => r.specSnapshot.productStyle },
        { header: 'Qty', accessor: (r: typeof ordersRows[number]) => r.quantity },
        { header: 'Due Date', accessor: (r: typeof ordersRows[number]) => r.dueDate },
        { header: 'Payable (INR)', accessor: (r: typeof ordersRows[number]) => getOrderTotal(r).totalPayable },
        { header: 'Status', accessor: (r: typeof ordersRows[number]) => r.status },
      ];
      if (format === 'csv') exportToCSV('packtrack-orders-due-report.csv', ordersRows, cols);
      else if (format === 'xlsx') exportToExcel('packtrack-orders-due-report.xlsx', 'Orders Due', ordersRows, cols);
      else exportToPDF('packtrack-orders-due-report.pdf', 'Orders Due Report', sub, ordersRows, cols, settings.companyName, settings.productName);
    } else if (tab === 'artwork') {
      const cols = [
        { header: 'Ref', accessor: (r: typeof artworkRows[number]) => r.refId },
        { header: 'Version', accessor: (r: typeof artworkRows[number]) => r.version },
        { header: 'Design Check', accessor: (r: typeof artworkRows[number]) => r.designCheck },
        { header: 'Approval', accessor: (r: typeof artworkRows[number]) => r.approval },
        { header: 'Locked', accessor: (r: typeof artworkRows[number]) => (r.locked ? 'Yes' : 'No') },
        { header: 'Status', accessor: (r: typeof artworkRows[number]) => r.status },
      ];
      if (format === 'csv') exportToCSV('packtrack-artwork-report.csv', artworkRows, cols);
      else if (format === 'xlsx') exportToExcel('packtrack-artwork-report.xlsx', 'Artwork', artworkRows, cols);
      else exportToPDF('packtrack-artwork-report.pdf', 'Artwork Approval Report', sub, artworkRows, cols, settings.companyName, settings.productName);
    } else if (tab === 'utilisation') {
      const cols = [
        { header: 'Code', accessor: (r: typeof machineRows[number]) => r.code },
        { header: 'Machine', accessor: (r: typeof machineRows[number]) => r.name },
        { header: 'Jobs', accessor: (r: typeof machineRows[number]) => r.jobs },
        { header: 'Planned', accessor: (r: typeof machineRows[number]) => r.planned },
        { header: 'Actual', accessor: (r: typeof machineRows[number]) => r.actual },
        { header: 'Accepted', accessor: (r: typeof machineRows[number]) => r.accepted },
        { header: 'Rejected', accessor: (r: typeof machineRows[number]) => r.rejected },
        { header: 'Util %', accessor: (r: typeof machineRows[number]) => `${r.util}%` },
      ];
      if (format === 'csv') exportToCSV('packtrack-machine-utilisation.csv', machineRows, cols);
      else if (format === 'xlsx') exportToExcel('packtrack-machine-utilisation.xlsx', 'Utilisation', machineRows, cols);
      else exportToPDF('packtrack-machine-utilisation.pdf', 'Machine Utilisation Report', sub, machineRows, cols, settings.companyName, settings.productName);
    } else if (tab === 'waste') {
      const cols = [
        { header: 'Ref', accessor: (r: typeof wasteRows[number]) => r.refId },
        { header: 'Date', accessor: (r: typeof wasteRows[number]) => r.date.slice(0, 10) },
        { header: 'Material', accessor: (r: typeof wasteRows[number]) => r.material },
        { header: 'Lot', accessor: (r: typeof wasteRows[number]) => r.lot },
        { header: 'Qty', accessor: (r: typeof wasteRows[number]) => `${r.qty} ${r.unit}` },
        { header: 'Est. Cost (INR)', accessor: (r: typeof wasteRows[number]) => r.estCost },
        { header: 'Reason', accessor: (r: typeof wasteRows[number]) => r.reason },
      ];
      if (format === 'csv') exportToCSV('packtrack-material-waste.csv', wasteRows, cols);
      else if (format === 'xlsx') exportToExcel('packtrack-material-waste.xlsx', 'Waste', wasteRows, cols);
      else exportToPDF('packtrack-material-waste.pdf', 'Material Waste Report', sub, wasteRows, cols, settings.companyName, settings.productName);
    } else {
      const cols = [
        { header: 'Invoice #', accessor: (r: typeof dispatchRows[number]) => r.invoiceNumber },
        { header: 'Customer', accessor: (r: typeof dispatchRows[number]) => r.customerName },
        { header: 'Units', accessor: (r: typeof dispatchRows[number]) => r.acceptedUnits },
        { header: 'Payable (INR)', accessor: (r: typeof dispatchRows[number]) => getDispatchFinancials(r).totalPayable },
        { header: 'Paid (INR)', accessor: (r: typeof dispatchRows[number]) => getDispatchPaidAmount(r.id, payments) },
        { header: 'Balance (INR)', accessor: (r: typeof dispatchRows[number]) => getDispatchOutstanding(r, payments) },
        { header: 'Delivery', accessor: (r: typeof dispatchRows[number]) => r.deliveryDate },
      ];
      if (format === 'csv') exportToCSV('packtrack-dispatched-units.csv', dispatchRows, cols);
      else if (format === 'xlsx') exportToExcel('packtrack-dispatched-units.xlsx', 'Dispatched', dispatchRows, cols);
      else exportToPDF('packtrack-dispatched-units.pdf', 'Dispatched Units & Receivables', sub, dispatchRows, cols, settings.companyName, settings.productName);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports & Analytics"
        codeTag="INTELLIGENCE"
        subtitle="Synchronized filtered reports matching Dashboard KPIs. Export directly to CSV, Excel, PDF or Print."
        actions={
          <>
            <div className="flex items-center gap-1.5 text-xs">
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="rounded-md border border-input bg-card px-2 py-1 text-xs" />
              <span className="text-muted-foreground">to</span>
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="rounded-md border border-input bg-card px-2 py-1 text-xs" />
            </div>
            <Button variant="outline" size="sm" onClick={() => exportCurrent('csv')}><Download className="h-3.5 w-3.5" /> CSV</Button>
            <Button variant="outline" size="sm" onClick={() => exportCurrent('xlsx')}>Excel</Button>
            <Button variant="outline" size="sm" onClick={() => exportCurrent('pdf')}>PDF</Button>
            <Button variant="kraft" size="sm" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> Print</Button>
          </>
        }
      />

      {/* Report Selector Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { key: 'orders_due', label: 'Orders Due', stat: `${kpis.ordersDueCount} due` },
          { key: 'artwork', label: 'Artwork Approval', stat: `${kpis.artworkApprovalRate}% approved` },
          { key: 'utilisation', label: 'Machine Utilisation', stat: `${kpis.machineUtilisationPercent}% avg` },
          { key: 'waste', label: 'Material Waste', stat: `${kpis.materialWastePercent}% rate` },
          { key: 'dispatched', label: 'Dispatched Units', stat: formatNumberIN(kpis.dispatchedUnits) },
        ].map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => setTab(card.key as ReportTab)}
            className={`text-left diecut-card p-3 transition-all ${tab === card.key ? 'ring-2 ring-primary border-primary' : 'hover:border-primary/50'}`}
          >
            <div className="text-xs font-medium text-muted-foreground">{card.label}</div>
            <div className="text-lg font-bold tabular-nums mt-0.5">{card.stat}</div>
          </button>
        ))}
      </div>

      {/* Chart + Table */}
      <div className="spec-panel p-4 space-y-4">
        {tab === 'utilisation' && (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={machineRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="accepted" name="Accepted" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="rejected" name="Rejected" fill="#dc2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="overflow-x-auto">
          {tab === 'orders_due' && (
            <table className="w-full text-xs">
              <thead className="border-b border-border text-left text-muted-foreground">
                <tr><th className="py-2 pr-3">Order Ref</th><th className="py-2 px-3">Client</th><th className="py-2 px-3">Product</th><th className="py-2 px-3 text-right">Qty</th><th className="py-2 px-3 text-right">Payable (INR)</th><th className="py-2 px-3">Due</th><th className="py-2 pl-3">Stage</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ordersRows.map((o) => (
                  <tr key={o.id}>
                    <td className="py-2 pr-3 font-mono font-semibold text-primary">{o.refId}</td>
                    <td className="py-2 px-3">{o.clientName}</td>
                    <td className="py-2 px-3">{o.specSnapshot.productStyle}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{formatNumberIN(o.quantity)}</td>
                    <td className="py-2 px-3 text-right tabular-nums font-medium">{formatINR(getOrderTotal(o).totalPayable)}</td>
                    <td className="py-2 px-3">{formatDateIN(o.dueDate, settings.dateFormat)}</td>
                    <td className="py-2 pl-3"><StatusChip status={o.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'artwork' && (
            <table className="w-full text-xs">
              <thead className="border-b border-border text-left text-muted-foreground">
                <tr><th className="py-2 pr-3">Ref</th><th className="py-2 px-3">Version</th><th className="py-2 px-3">Preview Note</th><th className="py-2 px-3">Design Check</th><th className="py-2 px-3">Approval</th><th className="py-2 pl-3">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {artworkRows.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2 pr-3 font-mono font-semibold text-primary">{a.refId}</td>
                    <td className="py-2 px-3 font-mono">{a.version}</td>
                    <td className="py-2 px-3">{a.localFilePreviewNote}</td>
                    <td className="py-2 px-3"><StatusChip status={a.designCheck} /></td>
                    <td className="py-2 px-3"><StatusChip status={a.approval} /></td>
                    <td className="py-2 pl-3"><StatusChip status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'utilisation' && (
            <table className="w-full text-xs">
              <thead className="border-b border-border text-left text-muted-foreground">
                <tr><th className="py-2 pr-3">Code</th><th className="py-2 px-3">Machine</th><th className="py-2 px-3">Operation</th><th className="py-2 px-3 text-right">Jobs</th><th className="py-2 px-3 text-right">Planned</th><th className="py-2 px-3 text-right">Actual</th><th className="py-2 px-3 text-right">Accepted</th><th className="py-2 pl-3 text-right">Util %</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {machineRows.map((m) => (
                  <tr key={m.code}>
                    <td className="py-2 pr-3 font-mono font-semibold text-primary">{m.code}</td>
                    <td className="py-2 px-3">{m.name}</td>
                    <td className="py-2 px-3">{m.operation}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{m.jobs}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{formatNumberIN(m.planned)}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{formatNumberIN(m.actual)}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">{formatNumberIN(m.accepted)}</td>
                    <td className="py-2 pl-3 text-right tabular-nums font-bold">{m.util}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'waste' && (
            <table className="w-full text-xs">
              <thead className="border-b border-border text-left text-muted-foreground">
                <tr><th className="py-2 pr-3">Ref</th><th className="py-2 px-3">Date</th><th className="py-2 px-3">Material</th><th className="py-2 px-3">Lot</th><th className="py-2 px-3 text-right">Qty</th><th className="py-2 px-3 text-right">Est. Cost</th><th className="py-2 pl-3">Reason</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {wasteRows.map((w) => (
                  <tr key={w.refId}>
                    <td className="py-2 pr-3 font-mono font-semibold text-primary">{w.refId}</td>
                    <td className="py-2 px-3">{formatDateIN(w.date, settings.dateFormat)}</td>
                    <td className="py-2 px-3">{w.material}</td>
                    <td className="py-2 px-3 font-mono">{w.lot}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{w.qty} {w.unit}</td>
                    <td className="py-2 px-3 text-right tabular-nums font-medium">{formatINR(w.estCost)}</td>
                    <td className="py-2 pl-3">{w.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'dispatched' && (
            <table className="w-full text-xs">
              <thead className="border-b border-border text-left text-muted-foreground">
                <tr><th className="py-2 pr-3">Invoice</th><th className="py-2 px-3">Customer</th><th className="py-2 px-3 text-right">Accepted Units</th><th className="py-2 px-3 text-right">Payable</th><th className="py-2 px-3 text-right">Paid</th><th className="py-2 px-3 text-right">Balance</th><th className="py-2 pl-3">Delivery</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {dispatchRows.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 pr-3 font-mono font-semibold text-primary">{d.invoiceNumber}</td>
                    <td className="py-2 px-3">{d.customerName}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{formatNumberIN(d.acceptedUnits)}</td>
                    <td className="py-2 px-3 text-right tabular-nums font-medium">{formatINR(getDispatchFinancials(d).totalPayable)}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">{formatINR(getDispatchPaidAmount(d.id, payments))}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-amber-700 dark:text-amber-400">{formatINR(getDispatchOutstanding(d, payments))}</td>
                    <td className="py-2 pl-3">{formatDateIN(d.deliveryDate, settings.dateFormat)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
