import React, { useMemo, useState } from 'react';
import {
  Archive,
  Copy,
  Download,
  Edit2,
  Eye,
  LayoutGrid,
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
import { exportToCSV, exportToExcel, exportToPDF } from '../lib/exportUtils';
import { formatDateIN, formatINR, formatRefCode } from '../lib/utils';
import { productSchema } from '../lib/validation';
import { usePackTrackStore } from '../store/usePackTrackStore';
import {
  BOARD_FILM_GRADES,
  PACKAGING_FINISHES,
  type PackagingProduct,
  type ProductStatus,
} from '../types/models';

const PAGE_SIZE = 8;

type FormState = {
  refId: string;
  branchId: string;
  productStyle: string;
  category: PackagingProduct['category'];
  dimensions: string;
  boardFilmGrade: string;
  finish: string;
  printSides: PackagingProduct['printSides'];
  dieId: string;
  unitPrice: string;
  version: string;
  status: ProductStatus;
  notes: string;
};

export function ProductsPage() {
  const {
    products,
    orders,
    branches,
    settings,
    counters,
    activeBranchId,
    can,
    addProduct,
    updateProduct,
    duplicateProduct,
    toggleArchiveProduct,
  } = usePackTrackStore();
  const { toast } = useToast();

  const canCreate = can('products', 'create');
  const canEdit = can('products', 'edit');
  const canArchive = can('products', 'archive');
  const canExport = can('products', 'export');

  const [view, setView] = useState<'table' | 'gallery'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState<'updatedAt' | 'refId' | 'unitPrice'>('updatedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PackagingProduct | null>(null);
  const [selected, setSelected] = useState<PackagingProduct | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<PackagingProduct | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const emptyForm = (): FormState => ({
    refId: formatRefCode(settings.refPrefixes.product, counters.product + 1),
    branchId: activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.id ?? 'br_chn',
    productStyle: '',
    category: 'Mono Carton',
    dimensions: '',
    boardFilmGrade: BOARD_FILM_GRADES[0],
    finish: PACKAGING_FINISHES[0],
    printSides: '1-Side CMYK',
    dieId: '',
    unitPrice: '10',
    version: 'v1.0',
    status: 'Draft',
    notes: '',
  });

  const [form, setForm] = useState<FormState>(emptyForm);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (!showArchived && p.archived) return false;
        if (activeBranchId !== 'ALL' && p.branchId !== activeBranchId) return false;
        if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
        if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
        if (q) {
          return (
            p.refId.toLowerCase().includes(q) ||
            p.productStyle.toLowerCase().includes(q) ||
            p.dieId.toLowerCase().includes(q) ||
            p.boardFilmGrade.toLowerCase().includes(q) ||
            p.dimensions.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const dir = sortDir === 'asc' ? 1 : -1;
        if (sortBy === 'unitPrice') return (a.unitPrice - b.unitPrice) * dir;
        if (sortBy === 'refId') return a.refId.localeCompare(b.refId) * dir;
        return a.updatedAt.localeCompare(b.updatedAt) * dir;
      });
  }, [products, search, statusFilter, categoryFilter, showArchived, activeBranchId, sortBy, sortDir]);

  const paginated = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page]
  );

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (p: PackagingProduct) => {
    setEditing(p);
    setForm({
      refId: p.refId,
      branchId: p.branchId,
      productStyle: p.productStyle,
      category: p.category,
      dimensions: p.dimensions,
      boardFilmGrade: p.boardFilmGrade,
      finish: p.finish,
      printSides: p.printSides,
      dieId: p.dieId,
      unitPrice: String(p.unitPrice),
      version: p.version,
      status: p.status,
      notes: p.notes,
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = productSchema.safeParse({
      ...form,
      unitPrice: Number(form.unitPrice),
    });
    if (!parsed.success) {
      const nextErr: Record<string, string> = {};
      parsed.error.issues.forEach((iss) => {
        const key = String(iss.path[0] ?? 'form');
        nextErr[key] = iss.message;
      });
      setErrors(nextErr);
      return;
    }
    const res = editing
      ? updateProduct(editing.id, parsed.data)
      : addProduct(parsed.data);
    if (!res.ok) {
      toast(res.message, 'error');
      return;
    }
    toast(res.message, 'success');
    setModalOpen(false);
  };

  const exportCols = [
    { header: 'Ref ID', accessor: (p: PackagingProduct) => p.refId },
    { header: 'Product Style', accessor: (p: PackagingProduct) => p.productStyle },
    { header: 'Category', accessor: (p: PackagingProduct) => p.category },
    { header: 'Dimensions', accessor: (p: PackagingProduct) => p.dimensions },
    { header: 'Board/Film Grade', accessor: (p: PackagingProduct) => p.boardFilmGrade },
    { header: 'Finish', accessor: (p: PackagingProduct) => p.finish },
    { header: 'Print Sides', accessor: (p: PackagingProduct) => p.printSides },
    { header: 'Die ID', accessor: (p: PackagingProduct) => p.dieId },
    { header: 'Unit Price (INR)', accessor: (p: PackagingProduct) => p.unitPrice },
    { header: 'Version', accessor: (p: PackagingProduct) => p.version },
    { header: 'Status', accessor: (p: PackagingProduct) => p.status },
  ];

  const linkedOrders = selected ? orders.filter((o) => o.productId === selected.id) : [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Packaging Products"
        codeTag="MODULE 01"
        subtitle="Create packaging templates, die-cut specs, board/film grades and revision baselines."
        actions={
          <>
            {canExport && (
              <>
                <Button variant="outline" size="sm" onClick={() => exportToCSV('leo-packtrack-products.csv', filtered, exportCols)}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportToExcel('leo-packtrack-products.xlsx', 'Products', filtered, exportCols)}>
                  Excel
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportToPDF('leo-packtrack-products.pdf', 'Packaging Products Catalogue', `Filtered rows: ${filtered.length}`, filtered, exportCols, settings.companyName, settings.productName)}>
                  PDF
                </Button>
              </>
            )}
            {canCreate && (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" /> New Product Spec
              </Button>
            )}
          </>
        }
      />

      {/* Toolbar */}
      <div className="spec-panel p-3 flex flex-wrap items-center gap-2.5 justify-between">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search ref, style, die ID, grade..."
              className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <select value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }} className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs">
            <option value="ALL">All Categories</option>
            <option value="Corrugated Box">Corrugated Box</option>
            <option value="Mono Carton">Mono Carton</option>
            <option value="Rigid Box">Rigid Box</option>
            <option value="Flexible Pouch">Flexible Pouch</option>
            <option value="Label & Sleeve">Label &amp; Sleeve</option>
            <option value="Mailers">Mailers</option>
          </select>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs">
            <option value="ALL">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Draft">Draft</option>
            <option value="Revision Needed">Revision Needed</option>
            <option value="Archived">Archived</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer px-1">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="rounded border-input" />
            Show archived
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={`${sortBy}_${sortDir}`}
            onChange={(e) => {
              const [k, d] = e.target.value.split('_') as [typeof sortBy, typeof sortDir];
              setSortBy(k);
              setSortDir(d);
            }}
            className="rounded-md border border-input bg-background px-2 py-1.5 text-xs"
          >
            <option value="updatedAt_desc">Newest Updated</option>
            <option value="refId_asc">Ref ID (A–Z)</option>
            <option value="unitPrice_desc">Price (High–Low)</option>
            <option value="unitPrice_asc">Price (Low–High)</option>
          </select>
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
              onClick={() => setView('gallery')}
              className={`p-1.5 ${view === 'gallery' ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:bg-muted'}`}
              aria-label="Die-cut card gallery view"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      {filtered.length === 0 ? (
        <div className="spec-panel">
          <EmptyState
            title="No packaging products match"
            description="Adjust your search or status filter, or add a new packaging specification template."
            action={canCreate ? <Button size="sm" onClick={openCreate}><Plus className="h-3.5 w-3.5" /> Add Product</Button> : undefined}
          />
        </div>
      ) : view === 'table' ? (
        <div className="spec-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-kraft-50/80 dark:bg-kraft-950/40 border-b border-border text-left text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Ref ID</th>
                  <th className="py-2.5 px-3 font-medium">Product Style</th>
                  <th className="py-2.5 px-3 font-medium">Dimensions</th>
                  <th className="py-2.5 px-3 font-medium">Board / Film Grade</th>
                  <th className="py-2.5 px-3 font-medium">Finish</th>
                  <th className="py-2.5 px-3 font-medium">Print Sides</th>
                  <th className="py-2.5 px-3 font-medium">Die ID</th>
                  <th className="py-2.5 px-3 font-medium text-right">Unit Price</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Updated</th>
                  <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginated.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/40">
                    <td className="py-2.5 px-3 font-mono font-semibold text-primary whitespace-nowrap">{p.refId}</td>
                    <td className="py-2.5 px-3">
                      <button type="button" onClick={() => setSelected(p)} className="text-left font-medium text-foreground hover:text-primary">
                        {p.productStyle}
                      </button>
                      <div className="text-[11px] text-muted-foreground">{p.category} • {p.version}</div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px]">{p.dimensions}</td>
                    <td className="py-2.5 px-3 max-w-[180px] truncate" title={p.boardFilmGrade}>{p.boardFilmGrade}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{p.finish}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{p.printSides}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">{p.dieId}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold whitespace-nowrap">{formatINR(p.unitPrice, true)}</td>
                    <td className="py-2.5 px-3"><StatusChip status={p.status} /></td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">{formatDateIN(p.updatedAt, settings.dateFormat)}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center justify-end gap-1">
                        <button type="button" onClick={() => setSelected(p)} className="p-1 rounded hover:bg-muted" title="View spec">
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {canEdit && (
                          <button type="button" onClick={() => openEdit(p)} className="p-1 rounded hover:bg-muted" title="Edit">
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canCreate && (
                          <button type="button" onClick={() => {
                            const r = duplicateProduct(p.id);
                            toast(r.message, r.ok ? 'success' : 'error');
                          }} className="p-1 rounded hover:bg-muted" title="Duplicate spec">
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canArchive && (
                          <button type="button" onClick={() => setArchiveTarget(p)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-amber-700" title={p.archived ? 'Restore' : 'Archive'}>
                            {p.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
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
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {paginated.map((p) => (
            <div key={p.id} className="diecut-card p-4 flex flex-col gap-2.5 hover:shadow-md">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono text-[11px] font-bold text-primary">{p.refId} • {p.version}</span>
                <StatusChip status={p.status} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-foreground leading-snug">{p.productStyle}</h3>
                <p className="text-xs text-muted-foreground">{p.category}</p>
              </div>
              <dl className="text-[11px] space-y-1 border-t border-border pt-2 flex-1">
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Dimensions</dt><dd className="font-mono font-medium">{p.dimensions}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Die ID</dt><dd className="font-mono">{p.dieId}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Print</dt><dd className="truncate max-w-[140px]">{p.printSides}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Finish</dt><dd className="truncate max-w-[140px]">{p.finish}</dd></div>
              </dl>
              <div className="flex items-center justify-between pt-2 border-t border-border">
                <span className="text-sm font-bold tabular-nums">{formatINR(p.unitPrice, true)}<span className="text-[10px] font-normal text-muted-foreground"> / unit</span></span>
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="xs" onClick={() => setSelected(p)}>Spec</Button>
                  {canEdit && <Button variant="ghost" size="xs" onClick={() => openEdit(p)}>Edit</Button>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Spec — ${editing.refId}` : 'New Packaging Product Specification'}
        subtitle="Define structural dimensions, board/film grade, finish, and die-cut tooling ID."
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="product-form">{editing ? 'Save Changes' : 'Create Product Spec'}</Button>
          </>
        }
      >
        <form id="product-form" onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <FormField label="Reference ID" required error={errors.refId}>
            <input className={inputCls} value={form.refId} onChange={(e) => setForm({ ...form, refId: e.target.value })} />
          </FormField>
          <FormField label="Branch Unit" required error={errors.branchId}>
            <select className={inputCls} value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </FormField>
          <FormField label="Product Style" required error={errors.productStyle}>
            <input className={inputCls} placeholder="e.g. Tuck-End Serum Mono Carton" value={form.productStyle} onChange={(e) => setForm({ ...form, productStyle: e.target.value })} />
          </FormField>
          <FormField label="Category" required error={errors.category}>
            <select className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as PackagingProduct['category'] })}>
              <option value="Corrugated Box">Corrugated Box</option>
              <option value="Mono Carton">Mono Carton</option>
              <option value="Rigid Box">Rigid Box</option>
              <option value="Flexible Pouch">Flexible Pouch</option>
              <option value="Label & Sleeve">Label &amp; Sleeve</option>
              <option value="Mailers">Mailers</option>
            </select>
          </FormField>
          <FormField label="Dimensions (L × W × H)" required error={errors.dimensions}>
            <input className={inputCls} placeholder="e.g. 120 × 80 × 180 mm" value={form.dimensions} onChange={(e) => setForm({ ...form, dimensions: e.target.value })} />
          </FormField>
          <FormField label="Die ID" required error={errors.dieId}>
            <input className={inputCls} placeholder="e.g. DIE-MC-205" value={form.dieId} onChange={(e) => setForm({ ...form, dieId: e.target.value })} />
          </FormField>
          <FormField label="Board / Film Grade" required error={errors.boardFilmGrade}>
            <select className={inputCls} value={form.boardFilmGrade} onChange={(e) => setForm({ ...form, boardFilmGrade: e.target.value })}>
              {BOARD_FILM_GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </FormField>
          <FormField label="Finish" required error={errors.finish}>
            <select className={inputCls} value={form.finish} onChange={(e) => setForm({ ...form, finish: e.target.value })}>
              {PACKAGING_FINISHES.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </FormField>
          <FormField label="Print Sides" required error={errors.printSides}>
            <select className={inputCls} value={form.printSides} onChange={(e) => setForm({ ...form, printSides: e.target.value as PackagingProduct['printSides'] })}>
              <option value="Unprinted">Unprinted</option>
              <option value="1-Side CMYK">1-Side CMYK</option>
              <option value="2-Side CMYK">2-Side CMYK</option>
              <option value="1-Side Spot + Pantone">1-Side Spot + Pantone</option>
              <option value="2-Side Spot + Pantone">2-Side Spot + Pantone</option>
            </select>
          </FormField>
          <FormField label="Unit Price (INR ₹)" required error={errors.unitPrice}>
            <input type="number" step="0.01" min="0" className={inputCls} value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} />
          </FormField>
          <FormField label="Spec Version" required error={errors.version}>
            <input className={inputCls} placeholder="v1.0" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} />
          </FormField>
          <FormField label="Status" required error={errors.status}>
            <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ProductStatus })}>
              <option value="Draft">Draft</option>
              <option value="Active">Active</option>
              <option value="Revision Needed">Revision Needed</option>
              <option value="Archived">Archived</option>
            </select>
          </FormField>
          <div className="md:col-span-2">
            <FormField label="Specification Notes">
              <textarea rows={2} className={inputCls} placeholder="Structural notes, flap lock, window patch, embossing observations..." value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </FormField>
          </div>
        </form>
      </Modal>

      {/* Detail Drawer */}
      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.refId} — ${selected.productStyle}` : ''}
        subtitle={selected ? `${selected.category} • Version ${selected.version}` : ''}
        footer={
          selected && (
            <>
              {canEdit && <Button variant="outline" onClick={() => { openEdit(selected); setSelected(null); }}>Edit Spec</Button>}
              <Button onClick={() => setSelected(null)}>Close</Button>
            </>
          )
        }
      >
        {selected && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center justify-between">
              <StatusChip status={selected.status} />
              <span className="text-lg font-bold tabular-nums">{formatINR(selected.unitPrice, true)} / unit</span>
            </div>

            <div className="diecut-card p-4 space-y-2 text-xs">
              <h3 className="font-semibold text-foreground uppercase tracking-wider text-[10px]">Structural Spec Sheet</h3>
              <dl className="grid grid-cols-2 gap-y-2 gap-x-4 pt-1">
                <div><dt className="text-muted-foreground">Dimensions</dt><dd className="font-mono font-medium mt-0.5">{selected.dimensions}</dd></div>
                <div><dt className="text-muted-foreground">Die ID</dt><dd className="font-mono font-medium mt-0.5">{selected.dieId}</dd></div>
                <div><dt className="text-muted-foreground">Board / Film Grade</dt><dd className="font-medium mt-0.5">{selected.boardFilmGrade}</dd></div>
                <div><dt className="text-muted-foreground">Finish</dt><dd className="font-medium mt-0.5">{selected.finish}</dd></div>
                <div><dt className="text-muted-foreground">Print Sides</dt><dd className="font-medium mt-0.5">{selected.printSides}</dd></div>
                <div><dt className="text-muted-foreground">Created By</dt><dd className="font-medium mt-0.5">{selected.createdBy}</dd></div>
              </dl>
              {selected.notes && (
                <div className="pt-2 border-t border-border">
                  <dt className="text-muted-foreground">Notes</dt>
                  <dd className="mt-0.5 text-foreground">{selected.notes}</dd>
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Linked Orders ({linkedOrders.length})
              </h3>
              {linkedOrders.length === 0 ? (
                <p className="text-xs text-muted-foreground">No orders currently reference this specification.</p>
              ) : (
                <ul className="divide-y divide-border border border-border rounded-lg overflow-hidden">
                  {linkedOrders.map((o) => (
                    <li key={o.id} className="px-3 py-2 flex items-center justify-between text-xs bg-card">
                      <div>
                        <span className="font-mono font-semibold text-primary">{o.refId}</span> — {o.clientName}
                        <div className="text-[11px] text-muted-foreground">{o.quantity.toLocaleString('en-IN')} units • Due {formatDateIN(o.dueDate, settings.dateFormat)}</div>
                      </div>
                      <StatusChip status={o.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.archived ? 'Restore Product?' : 'Archive Product?'}
        message={
          archiveTarget?.archived
            ? `Restore ${archiveTarget.refId} (${archiveTarget.productStyle}) back to Active status?`
            : `Archive ${archiveTarget?.refId}? Existing order snapshots referencing this product will remain intact.`
        }
        confirmLabel={archiveTarget?.archived ? 'Restore' : 'Archive'}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) {
            const r = toggleArchiveProduct(archiveTarget.id, !archiveTarget.archived);
            toast(r.message, r.ok ? 'success' : 'error');
          }
          setArchiveTarget(null);
        }}
      />
    </div>
  );
}
