import React, { useMemo, useState } from 'react';
import {
  Archive,
  Download,
  Edit2,
  Kanban,
  List,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  FormField,
  Modal,
  PageHeader,
  Pagination,
  StatusChip,
  inputCls,
} from '../components/ui/primitives';
import { useToast } from '../components/ui/ToastProvider';
import { exportToCSV, exportToExcel, exportToPDF } from '../lib/exportUtils';
import { formatDateIN, formatNumberIN } from '../lib/utils';
import { productionSchema } from '../lib/validation';
import { usePackTrackStore } from '../store/usePackTrackStore';
import type { ProductionJob, ProductionOperation, ProductionStatus } from '../types/models';

const PAGE_SIZE = 8;
const QUEUE_STAGES: ProductionStatus[] = ['Queued', 'Setup', 'Running', 'On Hold', 'Rework', 'Completed'];

export function ProductionPage() {
  const {
    productionJobs,
    orders,
    machines,
    branches,
    staff,
    settings,
    activeBranchId,
    can,
    addProductionJob,
    updateProductionJob,
    toggleArchiveProductionJob,
  } = usePackTrackStore();
  const { toast } = useToast();

  const canCreate = can('production', 'create');
  const canEdit = can('production', 'edit');
  const canArchive = can('production', 'archive');
  const canExport = can('production', 'export');

  const [view, setView] = useState<'queue' | 'table'>('queue');
  const [search, setSearch] = useState('');
  const [opFilter, setOpFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductionJob | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<ProductionJob | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const activeOrders = orders.filter((o) => !o.archived && o.status !== 'Cancelled');
  const [form, setForm] = useState({
    branchId: activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.id ?? 'br_chn',
    orderId: activeOrders[0]?.id ?? '',
    operation: 'Printing' as ProductionOperation,
    machineId: machines[0]?.id ?? '',
    quantityPlanned: '1000',
    quantityActual: '0',
    accepted: '0',
    rejected: '0',
    held: '0',
    rework: '0',
    stage: 'Queued' as ProductionStatus,
    inspector: staff.find((s) => s.role === 'machine_supervisor')?.name ?? 'Deepa Balasubramanian',
    operator: 'Senthil Murugan',
    scheduledDate: '2026-12-26',
    shift: 'Morning' as 'Morning' | 'Evening' | 'Night',
    qcNotes: '',
  });

  const orderRef = (orderId: string) => {
    const o = orders.find((x) => x.id === orderId);
    return o ? `${o.refId} (${o.clientName})` : orderId;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return productionJobs
      .filter((j) => {
        if (!showArchived && j.archived) return false;
        if (activeBranchId !== 'ALL' && j.branchId !== activeBranchId) return false;
        if (opFilter !== 'ALL' && j.operation !== opFilter) return false;
        if (q) {
          return (
            j.refId.toLowerCase().includes(q) ||
            j.machineName.toLowerCase().includes(q) ||
            j.operation.toLowerCase().includes(q) ||
            orderRef(j.orderId).toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [productionJobs, search, opFilter, showArchived, activeBranchId, orders]);

  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, j) => ({
        planned: acc.planned + j.quantityPlanned,
        actual: acc.actual + j.quantityActual,
        accepted: acc.accepted + j.accepted,
        rejected: acc.rejected + j.rejected,
        held: acc.held + j.held,
        rework: acc.rework + j.rework,
      }),
      { planned: 0, actual: 0, accepted: 0, rejected: 0, held: 0, rework: 0 }
    );
  }, [filtered]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      branchId: activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.id ?? 'br_chn',
      orderId: activeOrders[0]?.id ?? '',
      operation: 'Printing',
      machineId: machines[0]?.id ?? '',
      quantityPlanned: String(activeOrders[0]?.quantity ?? 1000),
      quantityActual: '0',
      accepted: '0',
      rejected: '0',
      held: '0',
      rework: '0',
      stage: 'Queued',
      inspector: staff.find((s) => s.role === 'machine_supervisor')?.name ?? 'Deepa Balasubramanian',
      operator: 'Senthil Murugan',
      scheduledDate: '2026-12-26',
      shift: 'Morning',
      qcNotes: '',
    });
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (j: ProductionJob) => {
    setEditing(j);
    setForm({
      branchId: j.branchId,
      orderId: j.orderId,
      operation: j.operation,
      machineId: j.machineId,
      quantityPlanned: String(j.quantityPlanned),
      quantityActual: String(j.quantityActual),
      accepted: String(j.accepted),
      rejected: String(j.rejected),
      held: String(j.held),
      rework: String(j.rework),
      stage: j.stage,
      inspector: j.inspector,
      operator: j.operator,
      scheduledDate: j.scheduledDate,
      shift: j.shift,
      qcNotes: j.qcNotes,
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = productionSchema.safeParse({
      ...form,
      quantityPlanned: Number(form.quantityPlanned),
      quantityActual: Number(form.quantityActual),
      accepted: Number(form.accepted),
      rejected: Number(form.rejected),
      held: Number(form.held),
      rework: Number(form.rework),
    });
    if (!parsed.success) {
      const nextErr: Record<string, string> = {};
      parsed.error.issues.forEach((iss) => { nextErr[String(iss.path[0] ?? 'form')] = iss.message; });
      setErrors(nextErr);
      return;
    }
    const r = editing ? updateProductionJob(editing.id, parsed.data) : addProductionJob(parsed.data);
    toast(r.message, r.ok ? 'success' : 'error');
    if (r.ok) {
      setModalOpen(false);
      setErrors({});
    }
  };

  const exportCols = [
    { header: 'Job Ref', accessor: (j: ProductionJob) => j.refId },
    { header: 'Order', accessor: (j: ProductionJob) => orderRef(j.orderId) },
    { header: 'Operation', accessor: (j: ProductionJob) => j.operation },
    { header: 'Machine', accessor: (j: ProductionJob) => j.machineName },
    { header: 'Planned', accessor: (j: ProductionJob) => j.quantityPlanned },
    { header: 'Actual', accessor: (j: ProductionJob) => j.quantityActual },
    { header: 'Accepted', accessor: (j: ProductionJob) => j.accepted },
    { header: 'Rejected', accessor: (j: ProductionJob) => j.rejected },
    { header: 'Held', accessor: (j: ProductionJob) => j.held },
    { header: 'Rework', accessor: (j: ProductionJob) => j.rework },
    { header: 'Stage', accessor: (j: ProductionJob) => j.stage },
    { header: 'Inspector', accessor: (j: ProductionJob) => j.inspector },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Production & Quality"
        codeTag="MODULE 05"
        subtitle="Print, die-cut, lamination, assembly & pack queue tracking accepted, rejected, held and rework output separately."
        actions={
          <>
            {canExport && (
              <>
                <Button variant="outline" size="sm" onClick={() => exportToCSV('leo-packtrack-production.csv', filtered, exportCols)}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportToExcel('leo-packtrack-production.xlsx', 'Production', filtered, exportCols)}>
                  Excel
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportToPDF('leo-packtrack-production.pdf', 'Production & Quality Log', `Jobs shown: ${filtered.length}`, filtered, exportCols, settings.companyName, settings.productName)}>
                  PDF
                </Button>
              </>
            )}
            {canCreate && (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" /> Schedule Job
              </Button>
            )}
          </>
        }
      />

      {/* Output Reconciliation Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
        <div className="spec-panel p-2.5"><span className="text-muted-foreground block">Planned</span><strong className="text-base tabular-nums">{formatNumberIN(totals.planned)}</strong></div>
        <div className="spec-panel p-2.5"><span className="text-muted-foreground block">Actual Run</span><strong className="text-base tabular-nums">{formatNumberIN(totals.actual)}</strong></div>
        <div className="spec-panel p-2.5 border-emerald-200 dark:border-emerald-900"><span className="text-emerald-700 dark:text-emerald-400 block">Accepted</span><strong className="text-base tabular-nums text-emerald-700 dark:text-emerald-400">{formatNumberIN(totals.accepted)}</strong></div>
        <div className="spec-panel p-2.5 border-red-200 dark:border-red-900"><span className="text-red-600 dark:text-red-400 block">Rejected</span><strong className="text-base tabular-nums text-red-600 dark:text-red-400">{formatNumberIN(totals.rejected)}</strong></div>
        <div className="spec-panel p-2.5 border-amber-200 dark:border-amber-900"><span className="text-amber-700 dark:text-amber-400 block">Held</span><strong className="text-base tabular-nums text-amber-700 dark:text-amber-400">{formatNumberIN(totals.held)}</strong></div>
        <div className="spec-panel p-2.5 border-orange-200 dark:border-orange-900"><span className="text-orange-700 dark:text-orange-400 block">Rework</span><strong className="text-base tabular-nums text-orange-700 dark:text-orange-400">{formatNumberIN(totals.rework)}</strong></div>
      </div>

      {/* Toolbar */}
      <div className="spec-panel p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px]">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search job ref, order, machine..."
              className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <select value={opFilter} onChange={(e) => { setOpFilter(e.target.value); setPage(1); }} className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs">
            <option value="ALL">All Operations</option>
            <option value="Printing">Printing</option>
            <option value="Die-Cutting">Die-Cutting</option>
            <option value="Lamination">Lamination</option>
            <option value="Assembly & Gluing">Assembly &amp; Gluing</option>
            <option value="Packing">Packing</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Show archived
          </label>
        </div>

        <div className="inline-flex rounded-md border border-border overflow-hidden">
          <button type="button" onClick={() => setView('queue')} className={`p-1.5 ${view === 'queue' ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:bg-muted'}`} aria-label="Queue board view"><Kanban className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => setView('table')} className={`p-1.5 ${view === 'table' ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:bg-muted'}`} aria-label="Table view"><List className="h-3.5 w-3.5" /></button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="spec-panel"><EmptyState title="No production jobs match" description="Schedule a new operation on a press, die-cutter, laminator or packing line." /></div>
      ) : view === 'queue' ? (
        <div className="flex gap-3 overflow-x-auto pb-3">
          {QUEUE_STAGES.map((stage) => {
            const items = filtered.filter((j) => j.stage === stage);
            return (
              <div key={stage} className="w-64 shrink-0 rounded-lg border border-border bg-kraft-50/50 dark:bg-kraft-950/30 p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold">{stage}</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-card border border-border">{items.length}</span>
                </div>
                <div className="space-y-2 min-h-[120px]">
                  {items.map((j) => (
                    <button
                      key={j.id}
                      type="button"
                      onClick={() => canEdit && openEdit(j)}
                      className="w-full text-left diecut-card p-3 hover:shadow-md block"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-bold text-primary">{j.refId}</span>
                        <span className="text-[10px] text-muted-foreground">{formatDateIN(j.scheduledDate, settings.dateFormat)}</span>
                      </div>
                      <p className="text-xs font-semibold text-foreground mt-1">{j.operation}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{j.machineName}</p>
                      <p className="text-[10px] text-kraft-700 dark:text-kraft-300 truncate mt-0.5">{orderRef(j.orderId)}</p>
                      <div className="mt-2 pt-1.5 border-t border-border grid grid-cols-3 text-[10px] tabular-nums">
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Acc: {formatNumberIN(j.accepted)}</span>
                        <span className="text-red-600 dark:text-red-400">Rej: {j.rejected}</span>
                        <span className="text-amber-700 dark:text-amber-400 text-right">H/R: {j.held + j.rework}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="spec-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-kraft-50/80 dark:bg-kraft-950/40 border-b border-border text-left text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Ref ID</th>
                  <th className="py-2.5 px-3 font-medium">Order</th>
                  <th className="py-2.5 px-3 font-medium">Operation</th>
                  <th className="py-2.5 px-3 font-medium">Machine</th>
                  <th className="py-2.5 px-3 font-medium text-right">Plan / Actual</th>
                  <th className="py-2.5 px-3 font-medium text-right">Accepted</th>
                  <th className="py-2.5 px-3 font-medium text-right">Reject / Hold / Rwk</th>
                  <th className="py-2.5 px-3 font-medium">Stage</th>
                  <th className="py-2.5 px-3 font-medium">Inspector</th>
                  <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginated.map((j) => (
                  <tr key={j.id} className="hover:bg-muted/40">
                    <td className="py-2.5 px-3 font-mono font-semibold text-primary whitespace-nowrap">{j.refId}</td>
                    <td className="py-2.5 px-3 max-w-[160px] truncate">{orderRef(j.orderId)}</td>
                    <td className="py-2.5 px-3 font-medium whitespace-nowrap">{j.operation}</td>
                    <td className="py-2.5 px-3 max-w-[160px] truncate">{j.machineName}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">{formatNumberIN(j.quantityPlanned)} / <strong>{formatNumberIN(j.quantityActual)}</strong></td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">{formatNumberIN(j.accepted)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">{j.rejected} / {j.held} / {j.rework}</td>
                    <td className="py-2.5 px-3"><StatusChip status={j.stage} /></td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{j.inspector}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center justify-end gap-1">
                        {canEdit && (
                          <button type="button" onClick={() => openEdit(j)} className="p-1 rounded hover:bg-muted" title="Update QC / output">
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canArchive && (
                          <button type="button" onClick={() => setArchiveTarget(j)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-amber-700" title={j.archived ? 'Restore' : 'Archive'}>
                            {j.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalItems={filtered.length} pageSize={PAGE_SIZE} onPageChange={setPage} />
        </div>
      )}

      {/* Schedule / QC Update Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Update Production & QC — ${editing.refId}` : 'Schedule Production Job'}
        subtitle="Accepted + Rejected + Held + Rework cannot exceed Actual quantity produced."
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="prod-form">{editing ? 'Save QC Output' : 'Schedule Job'}</Button>
          </>
        }
      >
        <form id="prod-form" onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <FormField label="Order" required error={errors.orderId}>
            <select className={inputCls} value={form.orderId} onChange={(e) => setForm({ ...form, orderId: e.target.value })}>
              {activeOrders.map((o) => <option key={o.id} value={o.id}>{o.refId} — {o.clientName}</option>)}
            </select>
          </FormField>
          <FormField label="Operation" required error={errors.operation}>
            <select className={inputCls} value={form.operation} onChange={(e) => setForm({ ...form, operation: e.target.value as ProductionOperation })}>
              <option value="Printing">Printing</option>
              <option value="Die-Cutting">Die-Cutting</option>
              <option value="Lamination">Lamination</option>
              <option value="Assembly & Gluing">Assembly &amp; Gluing</option>
              <option value="Packing">Packing</option>
            </select>
          </FormField>
          <FormField label="Machine" required error={errors.machineId}>
            <select className={inputCls} value={form.machineId} onChange={(e) => setForm({ ...form, machineId: e.target.value })}>
              {machines.map((m) => <option key={m.id} value={m.id}>{m.code} — {m.name}</option>)}
            </select>
          </FormField>

          <FormField label="Planned Qty" required error={errors.quantityPlanned}>
            <input type="number" min="1" className={inputCls} value={form.quantityPlanned} onChange={(e) => setForm({ ...form, quantityPlanned: e.target.value })} />
          </FormField>
          <FormField label="Actual Produced" required error={errors.quantityActual}>
            <input type="number" min="0" className={inputCls} value={form.quantityActual} onChange={(e) => setForm({ ...form, quantityActual: e.target.value })} />
          </FormField>
          <FormField label="Stage" required error={errors.stage}>
            <select className={inputCls} value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value as ProductionStatus })}>
              {QUEUE_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
              <option value="Cancelled">Cancelled</option>
            </select>
          </FormField>

          <FormField label="Accepted Units" required error={errors.accepted}>
            <input type="number" min="0" className={inputCls} value={form.accepted} onChange={(e) => setForm({ ...form, accepted: e.target.value })} />
          </FormField>
          <FormField label="Rejected Units" required error={errors.rejected}>
            <input type="number" min="0" className={inputCls} value={form.rejected} onChange={(e) => setForm({ ...form, rejected: e.target.value })} />
          </FormField>
          <div className="grid grid-cols-2 gap-2">
            <FormField label="Held" error={errors.held}>
              <input type="number" min="0" className={inputCls} value={form.held} onChange={(e) => setForm({ ...form, held: e.target.value })} />
            </FormField>
            <FormField label="Rework" error={errors.rework}>
              <input type="number" min="0" className={inputCls} value={form.rework} onChange={(e) => setForm({ ...form, rework: e.target.value })} />
            </FormField>
          </div>

          <FormField label="Scheduled Date" required error={errors.scheduledDate}>
            <input type="date" className={inputCls} value={form.scheduledDate} onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })} />
          </FormField>
          <FormField label="Shift" required error={errors.shift}>
            <select className={inputCls} value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value as 'Morning' | 'Evening' | 'Night' })}>
              <option value="Morning">Morning</option>
              <option value="Evening">Evening</option>
              <option value="Night">Night</option>
            </select>
          </FormField>
          <FormField label="Inspector" required error={errors.inspector}>
            <input className={inputCls} value={form.inspector} onChange={(e) => setForm({ ...form, inspector: e.target.value })} />
          </FormField>

          <FormField label="Operator" required error={errors.operator}>
            <input className={inputCls} value={form.operator} onChange={(e) => setForm({ ...form, operator: e.target.value })} />
          </FormField>
          <div className="md:col-span-2">
            <FormField label="QC Observations (Fictional Operational Notes)">
              <input className={inputCls} placeholder="e.g. Visual crease & registration check noted." value={form.qcNotes} onChange={(e) => setForm({ ...form, qcNotes: e.target.value })} />
            </FormField>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.archived ? 'Restore Job?' : 'Archive Job?'}
        message={`Toggle archive state for ${archiveTarget?.refId}. Production totals recompute automatically.`}
        confirmLabel={archiveTarget?.archived ? 'Restore' : 'Archive'}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) {
            const r = toggleArchiveProductionJob(archiveTarget.id, !archiveTarget.archived);
            toast(r.message, r.ok ? 'success' : 'error');
          }
          setArchiveTarget(null);
        }}
      />
    </div>
  );
}
