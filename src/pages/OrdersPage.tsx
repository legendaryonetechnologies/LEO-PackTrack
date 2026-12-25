import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Download,
  Eye,
  Kanban,
  List,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  Drawer,
  EmptyState,
  FormField,
  Modal,
  PageHeader,
  Pagination,
  StatusChip,
  inputCls,
} from '../components/ui/primitives';
import { useToast } from '../components/ui/ToastProvider';
import {
  calculateOrderFinancials,
  getOrderAvailableToDispatch,
  getOrderDispatchedUnits,
  getOrderTotal,
} from '../lib/calculations';
import { exportToCSV, exportToExcel, exportToPDF } from '../lib/exportUtils';
import { formatDateIN, formatINR, formatNumberIN } from '../lib/utils';
import { orderSchema } from '../lib/validation';
import { usePackTrackStore } from '../store/usePackTrackStore';
import type { OrderStatus, PackagingOrder } from '../types/models';

const PAGE_SIZE = 8;
const WORKFLOW_STAGES: OrderStatus[] = [
  'Estimate',
  'Quoted',
  'Approved',
  'In Artwork',
  'Material Allocated',
  'In Production',
  'QC Passed',
  'Partially Dispatched',
  'Dispatched',
];

export function OrdersPage() {
  const {
    orders,
    customers,
    products,
    branches,
    staff,
    artworks,
    productionJobs,
    dispatches,
    settings,
    activeBranchId,
    can,
    addOrder,
    transitionOrderStatus,
    toggleArchiveOrder,
  } = usePackTrackStore();
  const { toast } = useToast();

  const canCreate = can('orders', 'create');
  const canApprove = can('orders', 'approve');
  const canArchive = can('orders', 'archive');
  const canExport = can('orders', 'export');

  const [view, setView] = useState<'table' | 'kanban'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [selected, setSelected] = useState<PackagingOrder | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<PackagingOrder | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const defaultProduct = products.find((p) => !p.archived) ?? products[0];
  const [form, setForm] = useState({
    branchId: activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.id ?? 'br_chn',
    clientId: customers[0]?.id ?? '',
    productId: defaultProduct?.id ?? '',
    quantity: '2500',
    materialEstimate: '25000',
    setupCharge: '4500',
    unitCost: String(defaultProduct?.unitPrice ?? 12),
    discountPercent: '0',
    taxPercent: String(settings.defaultTaxPercent),
    dueDate: '2027-01-10',
    assignedEstimator: staff.find((s) => s.role === 'estimator')?.name ?? staff[0]?.name ?? 'Estimator',
    notes: '',
  });

  const liveTotals = useMemo(
    () =>
      calculateOrderFinancials(
        Number(form.quantity) || 0,
        Number(form.unitCost) || 0,
        Number(form.setupCharge) || 0,
        Number(form.discountPercent) || 0,
        Number(form.taxPercent) || 0
      ),
    [form.quantity, form.unitCost, form.setupCharge, form.discountPercent, form.taxPercent]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (!showArchived && o.archived) return false;
        if (activeBranchId !== 'ALL' && o.branchId !== activeBranchId) return false;
        if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
        if (q) {
          return (
            o.refId.toLowerCase().includes(q) ||
            o.clientName.toLowerCase().includes(q) ||
            o.specSnapshot.productStyle.toLowerCase().includes(q) ||
            o.specVersion.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [orders, search, statusFilter, showArchived, activeBranchId]);

  const paginated = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page]
  );

  const handleProductPick = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    const qty = Number(form.quantity) || 0;
    setForm((f) => ({
      ...f,
      productId,
      unitCost: prod ? String(prod.unitPrice) : f.unitCost,
      materialEstimate: prod ? String(Math.round(prod.unitPrice * qty * 0.55)) : f.materialEstimate,
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = orderSchema.safeParse({
      ...form,
      quantity: Number(form.quantity),
      materialEstimate: Number(form.materialEstimate),
      setupCharge: Number(form.setupCharge),
      unitCost: Number(form.unitCost),
      discountPercent: Number(form.discountPercent),
      taxPercent: Number(form.taxPercent),
    });
    if (!parsed.success) {
      const nextErr: Record<string, string> = {};
      parsed.error.issues.forEach((iss) => {
        nextErr[String(iss.path[0] ?? 'form')] = iss.message;
      });
      setErrors(nextErr);
      return;
    }
    const res = addOrder(parsed.data);
    if (!res.ok) {
      toast(res.message, 'error');
      return;
    }
    toast(res.message, 'success');
    setModalOpen(false);
    setErrors({});
  };

  const exportCols = [
    { header: 'Ref ID', accessor: (o: PackagingOrder) => o.refId },
    { header: 'Client', accessor: (o: PackagingOrder) => o.clientName },
    { header: 'Product Style', accessor: (o: PackagingOrder) => o.specSnapshot.productStyle },
    { header: 'Spec Version', accessor: (o: PackagingOrder) => o.specVersion },
    { header: 'Quantity', accessor: (o: PackagingOrder) => o.quantity },
    { header: 'Material Est. (INR)', accessor: (o: PackagingOrder) => o.materialEstimate },
    { header: 'Setup Charge (INR)', accessor: (o: PackagingOrder) => o.setupCharge },
    { header: 'Unit Cost (INR)', accessor: (o: PackagingOrder) => o.unitCost },
    { header: 'Payable (INR)', accessor: (o: PackagingOrder) => getOrderTotal(o).totalPayable },
    { header: 'Due Date', accessor: (o: PackagingOrder) => o.dueDate },
    { header: 'Status', accessor: (o: PackagingOrder) => o.status },
  ];

  const nextStageOf = (s: OrderStatus): OrderStatus | null => {
    const idx = WORKFLOW_STAGES.indexOf(s);
    if (idx === -1 || idx >= WORKFLOW_STAGES.length - 1) return null;
    return WORKFLOW_STAGES[idx + 1];
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Orders & Estimates"
        codeTag="MODULE 02"
        subtitle="Cost estimates, live INR quote calculations, approval snapshots and order lifecycle."
        actions={
          <>
            {canExport && (
              <>
                <Button variant="outline" size="sm" onClick={() => exportToCSV('leo-packtrack-orders.csv', filtered, exportCols)}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportToExcel('leo-packtrack-orders.xlsx', 'Orders', filtered, exportCols)}>
                  Excel
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportToPDF('leo-packtrack-orders.pdf', 'Orders & Estimates Register', `Total filtered records: ${filtered.length}`, filtered, exportCols, settings.companyName, settings.productName)}>
                  PDF
                </Button>
              </>
            )}
            {canCreate && (
              <Button size="sm" onClick={() => { setErrors({}); setModalOpen(true); }}>
                <Plus className="h-3.5 w-3.5" /> New Estimate
              </Button>
            )}
          </>
        }
      />

      {/* Toolbar */}
      <div className="spec-panel p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search order ref, client, product..."
              className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs">
            <option value="ALL">All Stages</option>
            {WORKFLOW_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
            <option value="Cancelled">Cancelled</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Show archived
          </label>
        </div>

        <div className="inline-flex rounded-md border border-border overflow-hidden">
          <button
            type="button"
            onClick={() => setView('table')}
            className={`p-1.5 ${view === 'table' ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:bg-muted'}`}
            aria-label="Table view"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setView('kanban')}
            className={`p-1.5 ${view === 'kanban' ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:bg-muted'}`}
            aria-label="Kanban board view"
          >
            <Kanban className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="spec-panel">
          <EmptyState title="No orders found" description="Create a new cost estimate or clear active filters." />
        </div>
      ) : view === 'table' ? (
        <div className="spec-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-kraft-50/80 dark:bg-kraft-950/40 border-b border-border text-left text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Ref ID</th>
                  <th className="py-2.5 px-3 font-medium">Client</th>
                  <th className="py-2.5 px-3 font-medium">Spec Version</th>
                  <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                  <th className="py-2.5 px-3 font-medium text-right">Mat. Est.</th>
                  <th className="py-2.5 px-3 font-medium text-right">Setup</th>
                  <th className="py-2.5 px-3 font-medium text-right">Unit Cost</th>
                  <th className="py-2.5 px-3 font-medium text-right">Payable</th>
                  <th className="py-2.5 px-3 font-medium">Due</th>
                  <th className="py-2.5 px-3 font-medium">Stage</th>
                  <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginated.map((o) => {
                  const total = getOrderTotal(o).totalPayable;
                  const overdue = o.dueDate < new Date().toISOString().slice(0, 10) && !['Dispatched', 'Cancelled'].includes(o.status);
                  return (
                    <tr key={o.id} className="hover:bg-muted/40">
                      <td className="py-2.5 px-3 font-mono font-semibold text-primary whitespace-nowrap">{o.refId}</td>
                      <td className="py-2.5 px-3">
                        <button type="button" onClick={() => setSelected(o)} className="text-left font-medium hover:text-primary">
                          {o.clientName}
                        </button>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="truncate max-w-[170px]" title={o.specSnapshot.productStyle}>{o.specSnapshot.productStyle}</div>
                        <span className="font-mono text-[10px] text-muted-foreground">{o.specVersion} • {o.specSnapshot.dieId}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatNumberIN(o.quantity)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatINR(o.materialEstimate)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatINR(o.setupCharge)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatINR(o.unitCost, true)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold">{formatINR(total)}</td>
                      <td className={`py-2.5 px-3 whitespace-nowrap tabular-nums ${overdue ? 'text-red-600 dark:text-red-400 font-semibold' : ''}`}>
                        {formatDateIN(o.dueDate, settings.dateFormat)}
                      </td>
                      <td className="py-2.5 px-3"><StatusChip status={o.status} /></td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" onClick={() => setSelected(o)} className="p-1 rounded hover:bg-muted" title="View order snapshot">
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {canArchive && (
                            <button type="button" onClick={() => setArchiveTarget(o)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-amber-700" title={o.archived ? 'Restore' : 'Archive'}>
                              {o.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalItems={filtered.length} pageSize={PAGE_SIZE} onPageChange={setPage} />
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-3">
          {WORKFLOW_STAGES.map((stage) => {
            const items = filtered.filter((o) => o.status === stage);
            return (
              <div key={stage} className="w-64 shrink-0 rounded-lg border border-border bg-kraft-50/50 dark:bg-kraft-950/30 p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-foreground">{stage}</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-card border border-border">{items.length}</span>
                </div>
                <div className="space-y-2 min-h-[120px]">
                  {items.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setSelected(o)}
                      className="w-full text-left diecut-card p-3 hover:shadow-md block"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-bold text-primary">{o.refId}</span>
                        <span className="text-[10px] text-muted-foreground">{formatDateIN(o.dueDate, settings.dateFormat)}</span>
                      </div>
                      <p className="text-xs font-semibold text-foreground mt-1 truncate">{o.clientName}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{o.specSnapshot.productStyle}</p>
                      <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-border text-[11px]">
                        <span className="tabular-nums">{formatNumberIN(o.quantity)} pcs</span>
                        <span className="font-semibold tabular-nums">{formatINR(getOrderTotal(o).totalPayable)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* New Estimate Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New Order Cost Estimate"
        subtitle="Preserves a specification snapshot upon creation. Totals are calculated live in INR (₹)."
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="order-form">Create Estimate</Button>
          </>
        }
      >
        <form id="order-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <FormField label="Branch Unit" required error={errors.branchId}>
              <select className={inputCls} value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </FormField>
            <FormField label="Client" required error={errors.clientId}>
              <select className={inputCls} value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })}>
                {customers.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.city})</option>)}
              </select>
            </FormField>
            <FormField label="Packaging Product / Spec" required error={errors.productId}>
              <select className={inputCls} value={form.productId} onChange={(e) => handleProductPick(e.target.value)}>
                {products.filter((p) => !p.archived).map((p) => (
                  <option key={p.id} value={p.id}>{p.refId} — {p.productStyle} ({p.version})</option>
                ))}
              </select>
            </FormField>
            <FormField label="Quantity (Units)" required error={errors.quantity}>
              <input type="number" min="1" className={inputCls} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
            </FormField>
            <FormField label="Material Estimate (INR ₹)" required error={errors.materialEstimate}>
              <input type="number" step="0.01" min="0" className={inputCls} value={form.materialEstimate} onChange={(e) => setForm({ ...form, materialEstimate: e.target.value })} />
            </FormField>
            <FormField label="Setup / Die-Plate Charge (INR ₹)" required error={errors.setupCharge}>
              <input type="number" step="0.01" min="0" className={inputCls} value={form.setupCharge} onChange={(e) => setForm({ ...form, setupCharge: e.target.value })} />
            </FormField>
            <FormField label="Unit Cost Rate (INR ₹)" required error={errors.unitCost}>
              <input type="number" step="0.01" min="0" className={inputCls} value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} />
            </FormField>
            <FormField label="Due Date" required error={errors.dueDate}>
              <input type="date" className={inputCls} value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            </FormField>
            <FormField label="Discount (%)" error={errors.discountPercent}>
              <input type="number" step="0.5" min="0" max="100" className={inputCls} value={form.discountPercent} onChange={(e) => setForm({ ...form, discountPercent: e.target.value })} />
            </FormField>
            <FormField label="Demo Tax / GST (%)" error={errors.taxPercent} hint="Configurable demo setting — not tax advice.">
              <input type="number" step="0.5" min="0" max="100" className={inputCls} value={form.taxPercent} onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} />
            </FormField>
            <FormField label="Assigned Estimator" required error={errors.assignedEstimator}>
              <input className={inputCls} value={form.assignedEstimator} onChange={(e) => setForm({ ...form, assignedEstimator: e.target.value })} />
            </FormField>
            <FormField label="Notes">
              <input className={inputCls} placeholder="Delivery instructions, batch notes..." value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </FormField>
          </div>

          <div className="rounded-lg border border-brand-200 dark:border-brand-800 bg-brand-50/50 dark:bg-brand-950/30 p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div><span className="text-muted-foreground block">Subtotal (Qty×Rate+Setup)</span><strong className="tabular-nums text-sm">{formatINR(liveTotals.subtotal, true)}</strong></div>
            <div><span className="text-muted-foreground block">Discount</span><strong className="tabular-nums text-sm">− {formatINR(liveTotals.discountAmount, true)}</strong></div>
            <div><span className="text-muted-foreground block">Demo Tax ({form.taxPercent}%)</span><strong className="tabular-nums text-sm">{formatINR(liveTotals.taxAmount, true)}</strong></div>
            <div><span className="text-muted-foreground block">Total Payable</span><strong className="tabular-nums text-base text-primary">{formatINR(liveTotals.totalPayable, true)}</strong></div>
          </div>
        </form>
      </Modal>

      {/* Order Detail Drawer */}
      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.refId} — ${selected.clientName}` : ''}
        subtitle={selected ? `Due ${formatDateIN(selected.dueDate, settings.dateFormat)} • Estimator: ${selected.assignedEstimator}` : ''}
        footer={
          selected && (
            <>
              {canApprove && selected.status !== 'Dispatched' && selected.status !== 'Cancelled' && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const r = transitionOrderStatus(selected.id, 'Cancelled', 'Cancelled by user from detail drawer.');
                      toast(r.message, r.ok ? 'success' : 'error');
                      setSelected(null);
                    }}
                  >
                    Cancel Order
                  </Button>
                  {nextStageOf(selected.status) && (
                    <Button
                      size="sm"
                      onClick={() => {
                        const next = nextStageOf(selected.status)!;
                        const r = transitionOrderStatus(selected.id, next);
                        toast(r.message, r.ok ? 'success' : 'error');
                        setSelected({ ...selected, status: next });
                      }}
                    >
                      Move to {nextStageOf(selected.status)} <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </>
              )}
              <Button variant="secondary" size="sm" onClick={() => setSelected(null)}>Close</Button>
            </>
          )
        }
      >
        {selected && (() => {
          const fin = getOrderTotal(selected);
          const linkedArt = artworks.filter((a) => a.orderId === selected.id && !a.archived);
          const linkedJobs = productionJobs.filter((j) => j.orderId === selected.id && !j.archived);
          const linkedDispatches = dispatches.filter((d) => d.orderId === selected.id && !d.archived);
          const shipped = getOrderDispatchedUnits(selected.id, dispatches);
          const avail = getOrderAvailableToDispatch(selected.id, productionJobs, dispatches);

          return (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <StatusChip status={selected.status} />
                <span className="text-lg font-bold tabular-nums text-primary">{formatINR(fin.totalPayable, true)}</span>
              </div>

              {/* Financial & Fulfilment Reconciliation */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded border border-border p-2.5 bg-background">
                  <div className="text-muted-foreground">Ordered</div>
                  <div className="font-bold text-sm tabular-nums">{formatNumberIN(selected.quantity)}</div>
                </div>
                <div className="rounded border border-border p-2.5 bg-background">
                  <div className="text-muted-foreground">Dispatched</div>
                  <div className="font-bold text-sm tabular-nums text-emerald-700 dark:text-emerald-400">{formatNumberIN(shipped)}</div>
                </div>
                <div className="rounded border border-border p-2.5 bg-background">
                  <div className="text-muted-foreground">Ready to Ship</div>
                  <div className="font-bold text-sm tabular-nums text-brand-700 dark:text-brand-400">{formatNumberIN(avail)}</div>
                </div>
              </div>

              {/* Approval Spec Snapshot */}
              <div className="diecut-card p-3.5 space-y-1.5">
                <h3 className="font-semibold uppercase tracking-wider text-[10px] text-muted-foreground">Locked Quote Spec Snapshot</h3>
                <p className="font-semibold text-sm text-foreground">{selected.specSnapshot.productStyle} ({selected.specVersion})</p>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] pt-1">
                  <div><span className="text-muted-foreground">Dimensions:</span> <span className="font-mono">{selected.specSnapshot.dimensions}</span></div>
                  <div><span className="text-muted-foreground">Die ID:</span> <span className="font-mono">{selected.specSnapshot.dieId}</span></div>
                  <div><span className="text-muted-foreground">Grade:</span> {selected.specSnapshot.boardFilmGrade}</div>
                  <div><span className="text-muted-foreground">Finish:</span> {selected.specSnapshot.finish}</div>
                </div>
                <div className="border-t border-border pt-2 mt-2 flex justify-between text-[11px]">
                  <span>Subtotal {formatINR(fin.subtotal)} • Disc {selected.discountPercent}% • Tax {selected.taxPercent}%</span>
                  {selected.approvedBy && <span className="text-emerald-700 dark:text-emerald-400 font-medium">Approved by {selected.approvedBy}</span>}
                </div>
              </div>

              {/* Linked Artwork */}
              <div>
                <h3 className="font-semibold uppercase tracking-wider text-[10px] text-muted-foreground mb-1.5">Artwork &amp; Dielines ({linkedArt.length})</h3>
                {linkedArt.length === 0 ? (
                  <p className="text-muted-foreground">No artwork uploaded yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {linkedArt.map((a) => (
                      <li key={a.id} className="flex items-center justify-between border border-border rounded px-2.5 py-1.5 bg-card">
                        <span><strong className="font-mono">{a.refId}</strong> ({a.version}) — {a.localFilePreviewNote}</span>
                        <StatusChip status={a.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Linked Production */}
              <div>
                <h3 className="font-semibold uppercase tracking-wider text-[10px] text-muted-foreground mb-1.5">Production &amp; QC Jobs ({linkedJobs.length})</h3>
                {linkedJobs.length === 0 ? (
                  <p className="text-muted-foreground">No jobs scheduled.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {linkedJobs.map((j) => (
                      <li key={j.id} className="flex items-center justify-between border border-border rounded px-2.5 py-1.5 bg-card">
                        <span><strong className="font-mono">{j.refId}</strong> • {j.operation} — {j.accepted} accepted / {j.rejected} rej</span>
                        <StatusChip status={j.stage} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Linked Dispatches */}
              <div>
                <h3 className="font-semibold uppercase tracking-wider text-[10px] text-muted-foreground mb-1.5">Dispatches &amp; Invoices ({linkedDispatches.length})</h3>
                {linkedDispatches.length === 0 ? (
                  <p className="text-muted-foreground">No dispatches yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {linkedDispatches.map((d) => (
                      <li key={d.id} className="flex items-center justify-between border border-border rounded px-2.5 py-1.5 bg-card">
                        <span><strong className="font-mono">{d.invoiceNumber}</strong> • {d.acceptedUnits} units ({d.cartonCount} ctns)</span>
                        <StatusChip status={d.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          );
        })()}
      </Drawer>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.archived ? 'Restore Order?' : 'Archive Order?'}
        message={`This action is reversible and preserves linked history for ${archiveTarget?.refId}.`}
        confirmLabel={archiveTarget?.archived ? 'Restore' : 'Archive'}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) {
            const r = toggleArchiveOrder(archiveTarget.id, !archiveTarget.archived);
            toast(r.message, r.ok ? 'success' : 'error');
          }
          setArchiveTarget(null);
        }}
      />
    </div>
  );
}
