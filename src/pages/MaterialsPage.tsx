import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRightLeft,
  Download,
  History,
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
import { getMaterialAvailable } from '../lib/calculations';
import { exportToCSV, exportToExcel, exportToPDF } from '../lib/exportUtils';
import { formatDateTimeIN, formatINR, formatNumberIN } from '../lib/utils';
import { materialSchema, stockMovementSchema } from '../lib/validation';
import { usePackTrackStore } from '../store/usePackTrackStore';
import type { MaterialItem, MovementType } from '../types/models';

const PAGE_SIZE = 8;

export function MaterialsPage() {
  const {
    materials,
    stockMovements,
    orders,
    branches,
    settings,
    activeBranchId,
    can,
    addMaterial,
    recordStockMovement,
    toggleArchiveMaterial,
  } = usePackTrackStore();
  const { toast } = useToast();

  const canCreate = can('materials', 'create');
  const canEdit = can('materials', 'edit');
  const canArchive = can('materials', 'archive');
  const canExport = can('materials', 'export');

  const [tab, setTab] = useState<'inventory' | 'ledger'>('inventory');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);

  const [matModal, setMatModal] = useState(false);
  const [movModal, setMovModal] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<MaterialItem | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [matForm, setMatForm] = useState({
    branchId: activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.id ?? 'br_chn',
    materialSku: '',
    name: '',
    category: 'Kraft Board' as MaterialItem['category'],
    rollSheetLot: '',
    dimensions: '',
    quantity: '500',
    unit: 'Sheets' as MaterialItem['unit'],
    reorder: '200',
    unitCost: '22',
    supplier: '',
  });

  const [movForm, setMovForm] = useState({
    materialId: materials[0]?.id ?? '',
    orderId: '',
    type: 'Reserve' as MovementType,
    quantity: '100',
    reason: '',
  });

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (!showArchived && m.archived) return false;
      if (activeBranchId !== 'ALL' && m.branchId !== activeBranchId) return false;
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (q) {
        return (
          m.materialSku.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q) ||
          m.rollSheetLot.toLowerCase().includes(q) ||
          m.supplier.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [materials, search, statusFilter, showArchived, activeBranchId]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockMovements.filter((mv) => {
      const mat = materials.find((x) => x.id === mv.materialId);
      if (activeBranchId !== 'ALL' && mat && mat.branchId !== activeBranchId) return false;
      if (q) {
        return (
          mv.refId.toLowerCase().includes(q) ||
          mv.type.toLowerCase().includes(q) ||
          mv.reason.toLowerCase().includes(q) ||
          (mat?.materialSku.toLowerCase().includes(q) ?? false) ||
          (mat?.rollSheetLot.toLowerCase().includes(q) ?? false)
        );
      }
      return true;
    });
  }, [stockMovements, materials, search, activeBranchId]);

  const paginatedMats = filteredMaterials.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const paginatedMovs = filteredMovements.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleAddMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = materialSchema.safeParse({
      ...matForm,
      quantity: Number(matForm.quantity),
      reorder: Number(matForm.reorder),
      unitCost: Number(matForm.unitCost),
    });
    if (!parsed.success) {
      const nextErr: Record<string, string> = {};
      parsed.error.issues.forEach((iss) => { nextErr[String(iss.path[0] ?? 'form')] = iss.message; });
      setErrors(nextErr);
      return;
    }
    const r = addMaterial(parsed.data);
    toast(r.message, r.ok ? 'success' : 'error');
    if (r.ok) {
      setMatModal(false);
      setErrors({});
    }
  };

  const handleRecordMovement = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = stockMovementSchema.safeParse({
      ...movForm,
      quantity: Number(movForm.quantity),
    });
    if (!parsed.success) {
      const nextErr: Record<string, string> = {};
      parsed.error.issues.forEach((iss) => { nextErr[String(iss.path[0] ?? 'form')] = iss.message; });
      setErrors(nextErr);
      return;
    }
    const r = recordStockMovement(parsed.data);
    toast(r.message, r.ok ? 'success' : 'error');
    if (r.ok) {
      setMovModal(false);
      setErrors({});
    }
  };

  const openMovementFor = (matId: string, type: MovementType = 'Reserve') => {
    setMovForm({ materialId: matId, orderId: '', type, quantity: '50', reason: '' });
    setErrors({});
    setMovModal(true);
  };

  const matExportCols = [
    { header: 'Ref ID', accessor: (m: MaterialItem) => m.refId },
    { header: 'SKU', accessor: (m: MaterialItem) => m.materialSku },
    { header: 'Name', accessor: (m: MaterialItem) => m.name },
    { header: 'Lot', accessor: (m: MaterialItem) => m.rollSheetLot },
    { header: 'Dimensions', accessor: (m: MaterialItem) => m.dimensions },
    { header: 'On Hand', accessor: (m: MaterialItem) => m.quantity },
    { header: 'Reserved', accessor: (m: MaterialItem) => m.reserved },
    { header: 'Available', accessor: (m: MaterialItem) => getMaterialAvailable(m) },
    { header: 'Unit', accessor: (m: MaterialItem) => m.unit },
    { header: 'Reorder', accessor: (m: MaterialItem) => m.reorder },
    { header: 'Status', accessor: (m: MaterialItem) => m.status },
  ];

  const selectedMatForMov = materials.find((m) => m.id === movForm.materialId);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Materials & Stock"
        codeTag="MODULE 04"
        subtitle="Roll & sheet lot traceability with append-only reservation, issue, return and waste ledger."
        actions={
          <>
            {canExport && (
              <>
                <Button variant="outline" size="sm" onClick={() => exportToCSV('leo-packtrack-materials.csv', filteredMaterials, matExportCols)}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportToExcel('leo-packtrack-materials.xlsx', 'Materials', filteredMaterials, matExportCols)}>
                  Excel
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportToPDF('leo-packtrack-materials.pdf', 'Materials & Stock Balance', `Lots shown: ${filteredMaterials.length}`, filteredMaterials, matExportCols, settings.companyName, settings.productName)}>
                  PDF
                </Button>
              </>
            )}
            {canEdit && (
              <Button variant="kraft" size="sm" onClick={() => openMovementFor(materials[0]?.id ?? '', 'Reserve')}>
                <ArrowRightLeft className="h-3.5 w-3.5" /> Record Movement
              </Button>
            )}
            {canCreate && (
              <Button size="sm" onClick={() => { setErrors({}); setMatModal(true); }}>
                <Plus className="h-3.5 w-3.5" /> Add Lot
              </Button>
            )}
          </>
        }
      />

      {/* Tabs & Toolbar */}
      <div className="spec-panel p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-md border border-border overflow-hidden">
            <button
              type="button"
              onClick={() => { setTab('inventory'); setPage(1); }}
              className={`px-3 py-1.5 text-xs font-medium ${tab === 'inventory' ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground hover:bg-muted'}`}
            >
              Stock Lots ({filteredMaterials.length})
            </button>
            <button
              type="button"
              onClick={() => { setTab('ledger'); setPage(1); }}
              className={`px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1 ${tab === 'ledger' ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground hover:bg-muted'}`}
            >
              <History className="h-3 w-3" /> Movement Ledger ({filteredMovements.length})
            </button>
          </div>
          <div className="relative min-w-[200px]">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search SKU, lot, reason..."
              className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
        </div>
        {tab === 'inventory' && (
          <div className="flex items-center gap-2">
            <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="In Stock">In Stock</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Out of Stock">Out of Stock</option>
              <option value="Quarantine">Quarantine</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
              <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
              Show archived
            </label>
          </div>
        )}
      </div>

      {tab === 'inventory' ? (
        filteredMaterials.length === 0 ? (
          <div className="spec-panel"><EmptyState title="No material lots found" description="Add a roll or sheet lot to begin tracking stock." /></div>
        ) : (
          <div className="spec-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-kraft-50/80 dark:bg-kraft-950/40 border-b border-border text-left text-muted-foreground">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Ref ID</th>
                    <th className="py-2.5 px-3 font-medium">Material SKU</th>
                    <th className="py-2.5 px-3 font-medium">Roll / Sheet Lot</th>
                    <th className="py-2.5 px-3 font-medium">Dimensions</th>
                    <th className="py-2.5 px-3 font-medium text-right">On Hand</th>
                    <th className="py-2.5 px-3 font-medium text-right">Reserved</th>
                    <th className="py-2.5 px-3 font-medium text-right">Available</th>
                    <th className="py-2.5 px-3 font-medium">Unit</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginatedMats.map((m) => {
                    const avail = getMaterialAvailable(m);
                    return (
                      <tr key={m.id} className="hover:bg-muted/40">
                        <td className="py-2.5 px-3 font-mono font-semibold text-primary whitespace-nowrap">{m.refId}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-medium">{m.materialSku}</div>
                          <div className="text-[11px] text-muted-foreground">{m.name}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">{m.rollSheetLot}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">{m.dimensions}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-medium">{formatNumberIN(m.quantity)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-kraft-700 dark:text-kraft-300">{formatNumberIN(m.reserved)}</td>
                        <td className={`py-2.5 px-3 text-right tabular-nums font-bold ${avail <= m.reorder ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {formatNumberIN(avail)}
                        </td>
                        <td className="py-2.5 px-3">{m.unit}</td>
                        <td className="py-2.5 px-3"><StatusChip status={m.status} /></td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-end gap-1">
                            {canEdit && (
                              <Button variant="outline" size="xs" onClick={() => openMovementFor(m.id, 'Issue')}>
                                Move
                              </Button>
                            )}
                            {canArchive && (
                              <button type="button" onClick={() => setArchiveTarget(m)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-amber-700" title={m.archived ? 'Restore' : 'Archive'}>
                                {m.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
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
            <Pagination page={page} totalItems={filteredMaterials.length} pageSize={PAGE_SIZE} onPageChange={setPage} />
          </div>
        )
      ) : (
        <div className="spec-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-kraft-50/80 dark:bg-kraft-950/40 border-b border-border text-left text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Movement</th>
                  <th className="py-2.5 px-3 font-medium">Timestamp</th>
                  <th className="py-2.5 px-3 font-medium">Type</th>
                  <th className="py-2.5 px-3 font-medium">Material / Lot</th>
                  <th className="py-2.5 px-3 font-medium text-right">Qty Δ</th>
                  <th className="py-2.5 px-3 font-medium text-right">Reserved Δ</th>
                  <th className="py-2.5 px-3 font-medium">Reason / Observation</th>
                  <th className="py-2.5 px-3 font-medium">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginatedMovs.map((mv) => {
                  const mat = materials.find((x) => x.id === mv.materialId);
                  return (
                    <tr key={mv.id} className="hover:bg-muted/40">
                      <td className="py-2.5 px-3 font-mono font-semibold text-primary whitespace-nowrap">{mv.refId}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">{formatDateTimeIN(mv.timestamp)}</td>
                      <td className="py-2.5 px-3"><StatusChip status={mv.type === 'Waste' ? 'Rejected' : mv.type === 'Receipt' || mv.type === 'Return' ? 'Active' : 'Quoted'} className="hidden" /><span className="font-semibold">{mv.type}</span></td>
                      <td className="py-2.5 px-3">
                        <div className="font-mono text-[11px]">{mat?.materialSku ?? mv.materialId}</div>
                        <div className="text-[10px] text-muted-foreground">{mat?.rollSheetLot}</div>
                      </td>
                      <td className={`py-2.5 px-3 text-right tabular-nums font-semibold ${mv.signedDelta > 0 ? 'text-emerald-700 dark:text-emerald-400' : mv.signedDelta < 0 ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'}`}>
                        {mv.signedDelta > 0 ? `+${mv.signedDelta}` : mv.signedDelta}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {mv.reservedDelta > 0 ? `+${mv.reservedDelta}` : mv.reservedDelta}
                      </td>
                      <td className="py-2.5 px-3 max-w-[260px] truncate" title={mv.reason}>{mv.reason}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">{mv.performedBy}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalItems={filteredMovements.length} pageSize={PAGE_SIZE} onPageChange={setPage} />
        </div>
      )}

      {/* Add Material Modal */}
      <Modal
        open={matModal}
        onClose={() => setMatModal(false)}
        title="Add Material Roll / Sheet Lot"
        subtitle="Opening stock is automatically recorded in the append-only Movement Ledger."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setMatModal(false)}>Cancel</Button>
            <Button type="submit" form="mat-form">Save Material Lot</Button>
          </>
        }
      >
        <form id="mat-form" onSubmit={handleAddMaterial} className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <FormField label="Branch Unit" required error={errors.branchId}>
            <select className={inputCls} value={matForm.branchId} onChange={(e) => setMatForm({ ...matForm, branchId: e.target.value })}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </FormField>
          <FormField label="Category" required error={errors.category}>
            <select className={inputCls} value={matForm.category} onChange={(e) => setMatForm({ ...matForm, category: e.target.value as MaterialItem['category'] })}>
              <option value="Kraft Board">Kraft Board</option>
              <option value="Duplex Board">Duplex Board</option>
              <option value="FBB Board">FBB Board</option>
              <option value="BOPP Film">BOPP Film</option>
              <option value="Ink & Coating">Ink &amp; Coating</option>
              <option value="Adhesive & Tape">Adhesive &amp; Tape</option>
            </select>
          </FormField>
          <FormField label="Material SKU" required error={errors.materialSku}>
            <input className={inputCls} placeholder="e.g. KRF-5P-BC-2" value={matForm.materialSku} onChange={(e) => setMatForm({ ...matForm, materialSku: e.target.value })} />
          </FormField>
          <FormField label="Material Name" required error={errors.name}>
            <input className={inputCls} placeholder="e.g. 5-Ply Kraft Sheet" value={matForm.name} onChange={(e) => setMatForm({ ...matForm, name: e.target.value })} />
          </FormField>
          <FormField label="Roll / Sheet Lot" required error={errors.rollSheetLot}>
            <input className={inputCls} placeholder="e.g. LOT-KRF-2612Z" value={matForm.rollSheetLot} onChange={(e) => setMatForm({ ...matForm, rollSheetLot: e.target.value })} />
          </FormField>
          <FormField label="Dimensions" required error={errors.dimensions}>
            <input className={inputCls} placeholder="e.g. 1220 × 960 mm" value={matForm.dimensions} onChange={(e) => setMatForm({ ...matForm, dimensions: e.target.value })} />
          </FormField>
          <FormField label="Opening Quantity" required error={errors.quantity}>
            <input type="number" min="0" className={inputCls} value={matForm.quantity} onChange={(e) => setMatForm({ ...matForm, quantity: e.target.value })} />
          </FormField>
          <FormField label="Unit" required error={errors.unit}>
            <select className={inputCls} value={matForm.unit} onChange={(e) => setMatForm({ ...matForm, unit: e.target.value as MaterialItem['unit'] })}>
              <option value="Sheets">Sheets</option>
              <option value="Rolls">Rolls</option>
              <option value="Kg">Kg</option>
              <option value="Litres">Litres</option>
              <option value="Boxes">Boxes</option>
            </select>
          </FormField>
          <FormField label="Reorder Threshold" required error={errors.reorder}>
            <input type="number" min="0" className={inputCls} value={matForm.reorder} onChange={(e) => setMatForm({ ...matForm, reorder: e.target.value })} />
          </FormField>
          <FormField label="Unit Cost (INR ₹)" required error={errors.unitCost}>
            <input type="number" step="0.01" min="0" className={inputCls} value={matForm.unitCost} onChange={(e) => setMatForm({ ...matForm, unitCost: e.target.value })} />
          </FormField>
          <div className="md:col-span-2">
            <FormField label="Supplier" required error={errors.supplier}>
              <input className={inputCls} placeholder="e.g. TNPL Paper Supply" value={matForm.supplier} onChange={(e) => setMatForm({ ...matForm, supplier: e.target.value })} />
            </FormField>
          </div>
        </form>
      </Modal>

      {/* Record Stock Movement Modal */}
      <Modal
        open={movModal}
        onClose={() => setMovModal(false)}
        title="Record Stock Movement"
        subtitle="Atomic append-only transaction: reserve, issue, return, waste, receipt or release."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setMovModal(false)}>Cancel</Button>
            <Button type="submit" form="mov-form">Post Movement</Button>
          </>
        }
      >
        <form id="mov-form" onSubmit={handleRecordMovement} className="space-y-3.5">
          <FormField label="Material Lot" required error={errors.materialId}>
            <select className={inputCls} value={movForm.materialId} onChange={(e) => setMovForm({ ...movForm, materialId: e.target.value })}>
              {materials.filter((m) => !m.archived).map((m) => (
                <option key={m.id} value={m.id}>{m.materialSku} • {m.rollSheetLot} (Avail: {getMaterialAvailable(m)} {m.unit})</option>
              ))}
            </select>
          </FormField>
          {selectedMatForMov && (
            <div className="rounded-md bg-kraft-50 dark:bg-kraft-950/40 border border-kraft-200 dark:border-kraft-800 px-3 py-2 text-xs flex justify-between">
              <span>On Hand: <strong>{selectedMatForMov.quantity}</strong> • Reserved: <strong>{selectedMatForMov.reserved}</strong></span>
              <span>Available: <strong className="text-primary">{getMaterialAvailable(selectedMatForMov)} {selectedMatForMov.unit}</strong> • {formatINR(selectedMatForMov.unitCost)}/u</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Movement Type" required error={errors.type}>
              <select className={inputCls} value={movForm.type} onChange={(e) => setMovForm({ ...movForm, type: e.target.value as MovementType })}>
                <option value="Reserve">Reserve for Order</option>
                <option value="Issue">Issue to Floor</option>
                <option value="Return">Return Unused</option>
                <option value="Waste">Log Waste / Scrap</option>
                <option value="Receipt">Goods Receipt</option>
                <option value="Release">Release Reservation</option>
                <option value="Adjustment">Positive Adjustment</option>
              </select>
            </FormField>
            <FormField label="Quantity" required error={errors.quantity}>
              <input type="number" min="0.01" step="0.01" className={inputCls} value={movForm.quantity} onChange={(e) => setMovForm({ ...movForm, quantity: e.target.value })} />
            </FormField>
          </div>
          <FormField label="Linked Order (optional)">
            <select className={inputCls} value={movForm.orderId} onChange={(e) => setMovForm({ ...movForm, orderId: e.target.value })}>
              <option value="">None / General Stock</option>
              {orders.filter((o) => !o.archived && o.status !== 'Cancelled').map((o) => (
                <option key={o.id} value={o.id}>{o.refId} — {o.clientName}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Reason / Observation" required error={errors.reason}>
            <input className={inputCls} placeholder="e.g. Make-ready trim sheets on OF-01" value={movForm.reason} onChange={(e) => setMovForm({ ...movForm, reason: e.target.value })} />
          </FormField>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.archived ? 'Restore Material Lot?' : 'Archive Material Lot?'}
        message={`Toggle archive state for ${archiveTarget?.materialSku} (${archiveTarget?.rollSheetLot}). Movement history remains immutable.`}
        confirmLabel={archiveTarget?.archived ? 'Restore' : 'Archive'}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) {
            const r = toggleArchiveMaterial(archiveTarget.id, !archiveTarget.archived);
            toast(r.message, r.ok ? 'success' : 'error');
          }
          setArchiveTarget(null);
        }}
      />
    </div>
  );
}
