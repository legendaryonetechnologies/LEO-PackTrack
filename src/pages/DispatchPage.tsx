import React, { useMemo, useState } from 'react';
import {
  Archive,
  Ban,
  CheckCircle2,
  Download,
  Eye,
  IndianRupee,
  Plus,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo';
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
  getDispatchFinancials,
  getDispatchOutstanding,
  getDispatchPaidAmount,
  getOrderAvailableToDispatch,
} from '../lib/calculations';
import { exportToCSV, exportToExcel, exportToPDF } from '../lib/exportUtils';
import { formatDateIN, formatINR, formatNumberIN, todayISO } from '../lib/utils';
import { dispatchSchema, paymentSchema } from '../lib/validation';
import { usePackTrackStore } from '../store/usePackTrackStore';
import type { DispatchRecord, PaymentMode } from '../types/models';

const PAGE_SIZE = 8;

export function DispatchPage() {
  const {
    dispatches,
    orders,
    productionJobs,
    payments,
    branches,
    settings,
    activeBranchId,
    can,
    addDispatch,
    updateDispatchStatus,
    postInvoice,
    voidInvoice,
    recordPayment,
    toggleArchiveDispatch,
  } = usePackTrackStore();
  const { toast } = useToast();

  const canCreate = can('dispatch', 'create');
  const canApprove = can('dispatch', 'approve');
  const canArchive = can('dispatch', 'archive');
  const canExport = can('dispatch', 'export');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<DispatchRecord | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<DispatchRecord | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<DispatchRecord | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const eligibleOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          !o.archived &&
          o.status !== 'Cancelled' &&
          getOrderAvailableToDispatch(o.id, productionJobs, dispatches) > 0
      ),
    [orders, productionJobs, dispatches]
  );

  const [dspForm, setDspForm] = useState({
    branchId: activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.id ?? 'br_chn',
    orderId: eligibleOrders[0]?.id ?? '',
    cartonCount: '10',
    acceptedUnits: String(Math.min(100, eligibleOrders[0] ? getOrderAvailableToDispatch(eligibleOrders[0].id, productionJobs, dispatches) : 100)),
    deliveryDate: todayISO(),
    vehicleNote: 'TN-09-DEMO-1234',
    notes: '',
  });

  const [payForm, setPayForm] = useState({
    dispatchId: '',
    amount: '1000',
    mode: 'NEFT/RTGS' as PaymentMode,
    referenceNote: 'DEMO-REF-001',
    type: 'Payment' as 'Payment' | 'Refund',
    date: todayISO(),
  });

  const orderCode = (orderId: string) => orders.find((o) => o.id === orderId)?.refId ?? orderId;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dispatches
      .filter((d) => {
        if (!showArchived && d.archived) return false;
        if (activeBranchId !== 'ALL' && d.branchId !== activeBranchId) return false;
        if (statusFilter !== 'ALL' && d.status !== statusFilter && d.invoiceStatus !== statusFilter) return false;
        if (q) {
          return (
            d.refId.toLowerCase().includes(q) ||
            d.invoiceNumber.toLowerCase().includes(q) ||
            d.customerName.toLowerCase().includes(q) ||
            orderCode(d.orderId).toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [dispatches, search, statusFilter, showArchived, activeBranchId, orders]);

  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const summary = useMemo(() => {
    const live = filtered.filter((d) => d.invoiceStatus !== 'Void' && d.status !== 'Cancelled');
    return live.reduce(
      (acc, d) => {
        const fin = getDispatchFinancials(d).totalPayable;
        const paid = getDispatchPaidAmount(d.id, payments);
        const bal = getDispatchOutstanding(d, payments);
        return {
          units: acc.units + d.acceptedUnits,
          billed: acc.billed + fin,
          paid: acc.paid + paid,
          outstanding: acc.outstanding + bal,
        };
      },
      { units: 0, billed: 0, paid: 0, outstanding: 0 }
    );
  }, [filtered, payments]);

  const handleCreateDispatch = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = dispatchSchema.safeParse({
      ...dspForm,
      cartonCount: Number(dspForm.cartonCount),
      acceptedUnits: Number(dspForm.acceptedUnits),
    });
    if (!parsed.success) {
      const nextErr: Record<string, string> = {};
      parsed.error.issues.forEach((iss) => { nextErr[String(iss.path[0] ?? 'form')] = iss.message; });
      setErrors(nextErr);
      return;
    }
    const r = addDispatch(parsed.data);
    toast(r.message, r.ok ? 'success' : 'error');
    if (r.ok) {
      setCreateOpen(false);
      setErrors({});
    }
  };

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = paymentSchema.safeParse({
      ...payForm,
      amount: Number(payForm.amount),
    });
    if (!parsed.success) {
      const nextErr: Record<string, string> = {};
      parsed.error.issues.forEach((iss) => { nextErr[String(iss.path[0] ?? 'form')] = iss.message; });
      setErrors(nextErr);
      return;
    }
    const r = recordPayment(parsed.data);
    toast(r.message, r.ok ? 'success' : 'error');
    if (r.ok) {
      setPayOpen(false);
      setErrors({});
    }
  };

  const openPaymentModal = (d: DispatchRecord, type: 'Payment' | 'Refund' = 'Payment') => {
    const out = getDispatchOutstanding(d, payments);
    const paid = getDispatchPaidAmount(d.id, payments);
    setPayForm({
      dispatchId: d.id,
      amount: String(type === 'Payment' ? out : paid),
      mode: 'NEFT/RTGS',
      referenceNote: type === 'Payment' ? `DEMO-NEFT-${Math.floor(1000 + Math.random() * 9000)}` : 'DEMO-REFUND',
      type,
      date: todayISO(),
    });
    setErrors({});
    setPayOpen(true);
  };

  const exportCols = [
    { header: 'Dispatch Ref', accessor: (d: DispatchRecord) => d.refId },
    { header: 'Order', accessor: (d: DispatchRecord) => orderCode(d.orderId) },
    { header: 'Customer', accessor: (d: DispatchRecord) => d.customerName },
    { header: 'Cartons', accessor: (d: DispatchRecord) => d.cartonCount },
    { header: 'Accepted Units', accessor: (d: DispatchRecord) => d.acceptedUnits },
    { header: 'Invoice #', accessor: (d: DispatchRecord) => d.invoiceNumber },
    { header: 'Invoice Status', accessor: (d: DispatchRecord) => d.invoiceStatus },
    { header: 'Payable (INR)', accessor: (d: DispatchRecord) => getDispatchFinancials(d).totalPayable },
    { header: 'Paid (INR)', accessor: (d: DispatchRecord) => getDispatchPaidAmount(d.id, payments) },
    { header: 'Balance (INR)', accessor: (d: DispatchRecord) => getDispatchOutstanding(d, payments) },
    { header: 'Delivery Date', accessor: (d: DispatchRecord) => d.deliveryDate },
    { header: 'Payment Status', accessor: (d: DispatchRecord) => d.paymentStatus },
  ];

  const selectedOrderAvail = dspForm.orderId
    ? getOrderAvailableToDispatch(dspForm.orderId, productionJobs, dispatches)
    : 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Dispatch & Accounts"
        codeTag="MODULE 06"
        subtitle="Ship accepted quantity only. Manage partial fulfilment, demo invoices, receipts, balances and printable challans."
        actions={
          <>
            {canExport && (
              <>
                <Button variant="outline" size="sm" onClick={() => exportToCSV('leo-packtrack-dispatch.csv', filtered, exportCols)}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportToExcel('leo-packtrack-dispatch.xlsx', 'Dispatch', filtered, exportCols)}>
                  Excel
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportToPDF('leo-packtrack-dispatch.pdf', 'Dispatch & Accounts Statement', `Records: ${filtered.length} (Demo INR Figures)`, filtered, exportCols, settings.companyName, settings.productName)}>
                  PDF
                </Button>
              </>
            )}
            {canCreate && (
              <Button
                size="sm"
                onClick={() => {
                  const first = eligibleOrders[0];
                  setDspForm({
                    branchId: activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.id ?? 'br_chn',
                    orderId: first?.id ?? '',
                    cartonCount: '10',
                    acceptedUnits: first ? String(Math.min(500, getOrderAvailableToDispatch(first.id, productionJobs, dispatches))) : '0',
                    deliveryDate: todayISO(),
                    vehicleNote: 'TN-09-DEMO-1234',
                    notes: '',
                  });
                  setErrors({});
                  setCreateOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> New Dispatch
              </Button>
            )}
          </>
        }
      />

      {/* Financial Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="diecut-card p-3"><span className="text-muted-foreground block">Accepted Units Shipped</span><strong className="text-lg tabular-nums">{formatNumberIN(summary.units)}</strong></div>
        <div className="diecut-card p-3"><span className="text-muted-foreground block">Total Billed (Demo INR)</span><strong className="text-lg tabular-nums">{formatINR(summary.billed)}</strong></div>
        <div className="diecut-card p-3"><span className="text-emerald-700 dark:text-emerald-400 block">Received (Simulated)</span><strong className="text-lg tabular-nums text-emerald-700 dark:text-emerald-400">{formatINR(summary.paid)}</strong></div>
        <div className="diecut-card p-3"><span className="text-amber-700 dark:text-amber-400 block">Outstanding Balance</span><strong className="text-lg tabular-nums text-amber-700 dark:text-amber-400">{formatINR(summary.outstanding)}</strong></div>
      </div>

      {/* Toolbar */}
      <div className="spec-panel p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search dispatch ref, invoice, client..."
            className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-1.5 text-xs"
          />
        </div>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs">
          <option value="ALL">All Statuses</option>
          <option value="Draft">Draft</option>
          <option value="Packed">Packed</option>
          <option value="Dispatched">Dispatched</option>
          <option value="Delivered">Delivered</option>
          <option value="Posted">Invoice Posted</option>
          <option value="Void">Invoice Void</option>
        </select>
        <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Show archived
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="spec-panel"><EmptyState title="No dispatches match" description="Stage a new dispatch from an order with accepted QC output." /></div>
      ) : (
        <div className="spec-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-kraft-50/80 dark:bg-kraft-950/40 border-b border-border text-left text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Ref ID</th>
                  <th className="py-2.5 px-3 font-medium">Order</th>
                  <th className="py-2.5 px-3 font-medium">Customer</th>
                  <th className="py-2.5 px-3 font-medium text-right">Cartons</th>
                  <th className="py-2.5 px-3 font-medium text-right">Accepted Units</th>
                  <th className="py-2.5 px-3 font-medium">Invoice</th>
                  <th className="py-2.5 px-3 font-medium text-right">Total / Bal</th>
                  <th className="py-2.5 px-3 font-medium">Delivery</th>
                  <th className="py-2.5 px-3 font-medium">Payment</th>
                  <th className="py-2.5 px-3 font-medium">Stage</th>
                  <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginated.map((d) => {
                  const total = getDispatchFinancials(d).totalPayable;
                  const balance = getDispatchOutstanding(d, payments);
                  return (
                    <tr key={d.id} className="hover:bg-muted/40">
                      <td className="py-2.5 px-3 font-mono font-semibold text-primary whitespace-nowrap">{d.refId}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">{orderCode(d.orderId)}</td>
                      <td className="py-2.5 px-3 font-medium">{d.customerName}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{d.cartonCount}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold">{formatNumberIN(d.acceptedUnits)}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono text-[11px] font-medium">{d.invoiceNumber}</div>
                        <StatusChip status={d.invoiceStatus} className="mt-0.5" />
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                        <div className="font-semibold">{formatINR(total)}</div>
                        <div className="text-[10px] text-amber-700 dark:text-amber-400">Bal: {formatINR(balance)}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">{formatDateIN(d.deliveryDate, settings.dateFormat)}</td>
                      <td className="py-2.5 px-3"><StatusChip status={d.paymentStatus} /></td>
                      <td className="py-2.5 px-3"><StatusChip status={d.status} /></td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" onClick={() => setSelected(d)} className="p-1 rounded hover:bg-muted" title="View & print invoice/challan">
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {canApprove && d.invoiceStatus === 'Draft' && (
                            <button
                              type="button"
                              onClick={() => {
                                const r = postInvoice(d.id);
                                toast(r.message, r.ok ? 'success' : 'error');
                              }}
                              className="p-1 rounded hover:bg-emerald-50 text-emerald-700 dark:text-emerald-400"
                              title="Post invoice"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canApprove && d.invoiceStatus !== 'Void' && balance > 0 && (
                            <button type="button" onClick={() => openPaymentModal(d, 'Payment')} className="p-1 rounded hover:bg-muted text-primary" title="Record simulated payment">
                              <IndianRupee className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canApprove && d.invoiceStatus !== 'Void' && (
                            <button type="button" onClick={() => setVoidTarget(d)} className="p-1 rounded hover:bg-red-50 text-red-600" title="Void invoice">
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canArchive && (
                            <button type="button" onClick={() => setArchiveTarget(d)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-amber-700" title={d.archived ? 'Restore' : 'Archive'}>
                              {d.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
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
      )}

      {/* Create Dispatch Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Stage New Dispatch & Demo Invoice"
        subtitle="Only accepted QC output units can be dispatched. Supports partial fulfilment across multiple drops."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" form="dsp-form" disabled={eligibleOrders.length === 0}>Create Dispatch</Button>
          </>
        }
      >
        {eligibleOrders.length === 0 ? (
          <EmptyState title="No orders ready to dispatch" description="Complete QC Packing output in Production & Quality first so accepted units become available." />
        ) : (
          <form id="dsp-form" onSubmit={handleCreateDispatch} className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <FormField label="Eligible Order" required error={errors.orderId}>
              <select
                className={inputCls}
                value={dspForm.orderId}
                onChange={(e) => {
                  const id = e.target.value;
                  const avail = getOrderAvailableToDispatch(id, productionJobs, dispatches);
                  setDspForm({ ...dspForm, orderId: id, acceptedUnits: String(Math.min(500, avail)) });
                }}
              >
                {eligibleOrders.map((o) => {
                  const av = getOrderAvailableToDispatch(o.id, productionJobs, dispatches);
                  return <option key={o.id} value={o.id}>{o.refId} — {o.clientName} (Ready: {av})</option>;
                })}
              </select>
            </FormField>
            <FormField label="Dispatch Branch" required error={errors.branchId}>
              <select className={inputCls} value={dspForm.branchId} onChange={(e) => setDspForm({ ...dspForm, branchId: e.target.value })}>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </FormField>
            <FormField label="Accepted Units to Ship" required error={errors.acceptedUnits} hint={`Max available accepted output: ${formatNumberIN(selectedOrderAvail)}`}>
              <input type="number" min="1" max={selectedOrderAvail} className={inputCls} value={dspForm.acceptedUnits} onChange={(e) => setDspForm({ ...dspForm, acceptedUnits: e.target.value })} />
            </FormField>
            <FormField label="Carton Count" required error={errors.cartonCount}>
              <input type="number" min="1" className={inputCls} value={dspForm.cartonCount} onChange={(e) => setDspForm({ ...dspForm, cartonCount: e.target.value })} />
            </FormField>
            <FormField label="Delivery Date" required error={errors.deliveryDate}>
              <input type="date" className={inputCls} value={dspForm.deliveryDate} onChange={(e) => setDspForm({ ...dspForm, deliveryDate: e.target.value })} />
            </FormField>
            <FormField label="Vehicle / Carrier Note" required error={errors.vehicleNote}>
              <input className={inputCls} value={dspForm.vehicleNote} onChange={(e) => setDspForm({ ...dspForm, vehicleNote: e.target.value })} />
            </FormField>
            <div className="md:col-span-2">
              <FormField label="Dispatch Notes">
                <input className={inputCls} value={dspForm.notes} onChange={(e) => setDspForm({ ...dspForm, notes: e.target.value })} />
              </FormField>
            </div>
          </form>
        )}
      </Modal>

      {/* Simulated Payment / Refund Modal */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={`Record Simulated ${payForm.type}`}
        subtitle="DEMO ONLY — No real banking or payment gateway transaction occurs."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button type="submit" form="pay-form">Record Demo {payForm.type}</Button>
          </>
        }
      >
        <form id="pay-form" onSubmit={handleRecordPayment} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Entry Type">
              <select className={inputCls} value={payForm.type} onChange={(e) => setPayForm({ ...payForm, type: e.target.value as 'Payment' | 'Refund' })}>
                <option value="Payment">Payment</option>
                <option value="Refund">Refund</option>
              </select>
            </FormField>
            <FormField label="Amount (INR ₹)" required error={errors.amount}>
              <input type="number" step="0.01" min="0.01" className={inputCls} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Mode">
              <select className={inputCls} value={payForm.mode} onChange={(e) => setPayForm({ ...payForm, mode: e.target.value as PaymentMode })}>
                <option value="NEFT/RTGS">NEFT/RTGS</option>
                <option value="UPI">UPI</option>
                <option value="Cheque">Cheque</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
              </select>
            </FormField>
            <FormField label="Date" required error={errors.date}>
              <input type="date" className={inputCls} value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} />
            </FormField>
          </div>
          <FormField label="Demo Reference Note" required error={errors.referenceNote}>
            <input className={inputCls} value={payForm.referenceNote} onChange={(e) => setPayForm({ ...payForm, referenceNote: e.target.value })} />
          </FormField>
        </form>
      </Modal>

      {/* Printable Invoice & Challan Detail Drawer */}
      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.invoiceNumber} • ${selected.refId}` : ''}
        subtitle={selected ? `${selected.customerName} — ${formatDateIN(selected.deliveryDate, settings.dateFormat)}` : ''}
        footer={
          selected && (
            <>
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" /> Print Challan / Invoice
              </Button>
              {canApprove && selected.status === 'Dispatched' && (
                <Button size="sm" onClick={() => {
                  const r = updateDispatchStatus(selected.id, 'Delivered');
                  toast(r.message, r.ok ? 'success' : 'error');
                  setSelected({ ...selected, status: 'Delivered' });
                }}>
                  Mark Delivered
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => setSelected(null)}>Close</Button>
            </>
          )
        }
      >
        {selected && (() => {
          const fin = getDispatchFinancials(selected);
          const paid = getDispatchPaidAmount(selected.id, payments);
          const balance = getDispatchOutstanding(selected, payments);
          const payHistory = payments.filter((p) => p.dispatchId === selected.id);
          return (
            <div className="space-y-4 text-xs">
              {/* Branded Print Header */}
              <div className="border border-border rounded-lg p-4 bg-white dark:bg-card space-y-3">
                <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
                  <div className="flex items-center gap-2.5">
                    <BrandLogo />
                    <div>
                      <div className="font-bold text-sm text-foreground">{settings.productName}</div>
                      <div className="text-[11px] text-muted-foreground">{settings.companyName}</div>
                      <div className="text-[10px] text-muted-foreground">{settings.address}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-sm text-primary">{selected.invoiceNumber}</div>
                    <div className="text-[10px] text-muted-foreground">DEMO TAX INVOICE / CHALLAN</div>
                    <StatusChip status={selected.invoiceStatus} className="mt-1" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-[11px]">
                  <div>
                    <div className="text-muted-foreground">Bill To / Consignee</div>
                    <div className="font-semibold text-foreground">{selected.customerName}</div>
                    <div className="text-muted-foreground">Order Ref: {orderCode(selected.orderId)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-muted-foreground">Delivery Date</div>
                    <div className="font-semibold">{formatDateIN(selected.deliveryDate, settings.dateFormat)}</div>
                    <div className="text-muted-foreground">{selected.vehicleNote}</div>
                  </div>
                </div>

                <table className="w-full text-[11px] border-t border-border mt-2">
                  <thead>
                    <tr className="text-left text-muted-foreground border-b border-border">
                      <th className="py-1.5">Description</th>
                      <th className="py-1.5 text-right">Cartons</th>
                      <th className="py-1.5 text-right">Accepted Qty</th>
                      <th className="py-1.5 text-right">Rate</th>
                      <th className="py-1.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-border">
                      <td className="py-2">Packaging Order {orderCode(selected.orderId)}</td>
                      <td className="py-2 text-right tabular-nums">{selected.cartonCount}</td>
                      <td className="py-2 text-right tabular-nums">{formatNumberIN(selected.acceptedUnits)}</td>
                      <td className="py-2 text-right tabular-nums">{formatINR(selected.unitRate, true)}</td>
                      <td className="py-2 text-right tabular-nums font-medium">{formatINR(selected.acceptedUnits * selected.unitRate, true)}</td>
                    </tr>
                  </tbody>
                </table>

                <div className="space-y-1 text-[11px] max-w-xs ml-auto pt-1">
                  {selected.setupChargeShare > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Setup Charge</span><span className="tabular-nums">{formatINR(selected.setupChargeShare, true)}</span></div>}
                  <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span className="tabular-nums">{formatINR(fin.subtotal, true)}</span></div>
                  {fin.discountAmount > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Discount ({selected.discountPercent}%)</span><span className="tabular-nums">− {formatINR(fin.discountAmount, true)}</span></div>}
                  <div className="flex justify-between"><span className="text-muted-foreground">Demo Tax ({selected.taxPercent}%)</span><span className="tabular-nums">{formatINR(fin.taxAmount, true)}</span></div>
                  <div className="flex justify-between font-bold text-sm border-t border-border pt-1"><span>Total Payable</span><span className="tabular-nums text-primary">{formatINR(fin.totalPayable, true)}</span></div>
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400"><span>Paid (Simulated)</span><span className="tabular-nums">{formatINR(paid, true)}</span></div>
                  <div className="flex justify-between font-semibold text-amber-700 dark:text-amber-400"><span>Outstanding</span><span className="tabular-nums">{formatINR(balance, true)}</span></div>
                </div>
                <p className="text-[10px] text-muted-foreground italic border-t border-border pt-2">
                  Fictional demonstration document generated locally by {settings.productName}. Powered by {settings.companyName}. Not a legal or tax invoice.
                </p>
              </div>

              {/* Payment History */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-semibold text-[10px] uppercase tracking-wider text-muted-foreground">Payment &amp; Refund History ({payHistory.length})</h3>
                  {canApprove && selected.invoiceStatus !== 'Void' && (
                    <div className="flex gap-1.5">
                      {balance > 0 && <Button size="xs" onClick={() => openPaymentModal(selected, 'Payment')}>+ Payment</Button>}
                      {paid > 0 && <Button variant="outline" size="xs" onClick={() => openPaymentModal(selected, 'Refund')}>+ Refund</Button>}
                    </div>
                  )}
                </div>
                {payHistory.length === 0 ? (
                  <p className="text-muted-foreground">No payments recorded yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {payHistory.map((p) => (
                      <li key={p.id} className="flex items-center justify-between border border-border rounded px-3 py-2 bg-card">
                        <div>
                          <div className="font-mono font-medium">{p.refId} • {p.type} ({p.mode})</div>
                          <div className="text-[10px] text-muted-foreground">{formatDateIN(p.date, settings.dateFormat)} • {p.referenceNote}</div>
                        </div>
                        <span className={`font-bold tabular-nums ${p.amount < 0 ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {p.amount < 0 ? `− ${formatINR(Math.abs(p.amount), true)}` : formatINR(p.amount, true)}
                        </span>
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
        open={Boolean(voidTarget)}
        title={`Void Invoice ${voidTarget?.invoiceNumber}?`}
        message="Voiding marks the invoice as cancelled and preserves audit history. Invoices with active net payments must be refunded first."
        confirmLabel="Void Invoice"
        danger
        onCancel={() => setVoidTarget(null)}
        onConfirm={() => {
          if (voidTarget) {
            const r = voidInvoice(voidTarget.id, 'Voided by user');
            toast(r.message, r.ok ? 'success' : 'error');
          }
          setVoidTarget(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.archived ? 'Restore Dispatch?' : 'Archive Dispatch?'}
        message={`Toggle archive state for ${archiveTarget?.refId} (${archiveTarget?.invoiceNumber}).`}
        confirmLabel={archiveTarget?.archived ? 'Restore' : 'Archive'}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) {
            const r = toggleArchiveDispatch(archiveTarget.id, !archiveTarget.archived);
            toast(r.message, r.ok ? 'success' : 'error');
          }
          setArchiveTarget(null);
        }}
      />
    </div>
  );
}
