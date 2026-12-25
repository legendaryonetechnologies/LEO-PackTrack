import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  Eye,
  FileImage,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Upload,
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
import { formatDateIN } from '../lib/utils';
import { artworkSchema } from '../lib/validation';
import { usePackTrackStore } from '../store/usePackTrackStore';
import type { ArtworkRecord, DesignCheckStatus } from '../types/models';

const PAGE_SIZE = 8;

export function ArtworkPage() {
  const {
    artworks,
    orders,
    branches,
    staff,
    settings,
    activeBranchId,
    can,
    addArtwork,
    updateArtwork,
    approveAndLockArtwork,
    toggleArchiveArtwork,
  } = usePackTrackStore();
  const { toast } = useToast();

  const canCreate = can('artwork', 'create');
  const canEdit = can('artwork', 'edit');
  const canApprove = can('artwork', 'approve');
  const canArchive = can('artwork', 'archive');
  const canExport = can('artwork', 'export');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [selected, setSelected] = useState<ArtworkRecord | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<ArtworkRecord | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const activeOrders = orders.filter((o) => !o.archived && o.status !== 'Cancelled');
  const [form, setForm] = useState({
    branchId: activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.id ?? 'br_chn',
    orderId: activeOrders[0]?.id ?? '',
    version: 'v1.0',
    localFilePreviewNote: '',
    localFileName: '',
    localFileDataUrl: '',
    localFileType: '',
    designCheck: 'Pending' as DesignCheckStatus,
    bleedSpec: '3 mm all sides',
    colorProfile: 'CMYK',
    clientFeedback: '0',
    feedbackNotes: '',
    approval: 'Pending' as 'Pending' | 'Approved' | 'Rejected',
    designerName: staff.find((s) => s.role === 'artwork_designer')?.name ?? 'Arvind Narayanan',
  });

  const orderLabel = (orderId: string) => {
    const o = orders.find((x) => x.id === orderId);
    return o ? `${o.refId} — ${o.clientName}` : orderId;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return artworks
      .filter((a) => {
        if (!showArchived && a.archived) return false;
        if (activeBranchId !== 'ALL' && a.branchId !== activeBranchId) return false;
        if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
        if (q) {
          return (
            a.refId.toLowerCase().includes(q) ||
            a.version.toLowerCase().includes(q) ||
            a.localFilePreviewNote.toLowerCase().includes(q) ||
            orderLabel(a.orderId).toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [artworks, search, statusFilter, showArchived, activeBranchId, orders]);

  const paginated = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page]
  );

  const handleLocalFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      toast('Local demo preview supports files up to 1.5 MB for browser storage safety.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((f) => ({
        ...f,
        localFileName: file.name,
        localFileType: file.type,
        localFileDataUrl: typeof reader.result === 'string' ? reader.result : '',
        localFilePreviewNote: f.localFilePreviewNote || `${file.name} (${Math.round(file.size / 1024)} KB local preview)`,
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = artworkSchema.safeParse({
      ...form,
      clientFeedback: Number(form.clientFeedback),
    });
    if (!parsed.success) {
      const nextErr: Record<string, string> = {};
      parsed.error.issues.forEach((iss) => {
        nextErr[String(iss.path[0] ?? 'form')] = iss.message;
      });
      setErrors(nextErr);
      return;
    }
    const res = addArtwork({
      ...parsed.data,
      localFileName: form.localFileName || undefined,
      localFileDataUrl: form.localFileDataUrl || undefined,
      localFileType: form.localFileType || undefined,
    });
    if (!res.ok) {
      toast(res.message, 'error');
      return;
    }
    toast(res.message, 'success');
    setModalOpen(false);
    setErrors({});
  };

  const exportCols = [
    { header: 'Ref ID', accessor: (a: ArtworkRecord) => a.refId },
    { header: 'Order', accessor: (a: ArtworkRecord) => orderLabel(a.orderId) },
    { header: 'Version', accessor: (a: ArtworkRecord) => a.version },
    { header: 'Preview Note', accessor: (a: ArtworkRecord) => a.localFilePreviewNote },
    { header: 'Design Check', accessor: (a: ArtworkRecord) => a.designCheck },
    { header: 'Client Feedback', accessor: (a: ArtworkRecord) => a.clientFeedback },
    { header: 'Approval', accessor: (a: ArtworkRecord) => a.approval },
    { header: 'Locked', accessor: (a: ArtworkRecord) => (a.locked ? 'Yes' : 'No') },
    { header: 'Status', accessor: (a: ArtworkRecord) => a.status },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Artwork & Dielines"
        codeTag="MODULE 03"
        subtitle="Record-only design specs, local dieline previews, client feedback rounds and approval locks."
        actions={
          <>
            {canExport && (
              <>
                <Button variant="outline" size="sm" onClick={() => exportToCSV('leo-packtrack-artwork.csv', filtered, exportCols)}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportToExcel('leo-packtrack-artwork.xlsx', 'Artwork', filtered, exportCols)}>
                  Excel
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportToPDF('leo-packtrack-artwork.pdf', 'Artwork & Dieline Register', `Filtered records: ${filtered.length}`, filtered, exportCols, settings.companyName, settings.productName)}>
                  PDF
                </Button>
              </>
            )}
            {canCreate && (
              <Button size="sm" onClick={() => { setErrors({}); setModalOpen(true); }}>
                <Plus className="h-3.5 w-3.5" /> Log Artwork Spec
              </Button>
            )}
          </>
        }
      />

      {/* Toolbar */}
      <div className="spec-panel p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search artwork ref, order, version..."
            className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-1.5 text-xs"
          />
        </div>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs">
          <option value="ALL">All Statuses</option>
          <option value="Draft">Draft</option>
          <option value="In Review">In Review</option>
          <option value="Changes Requested">Changes Requested</option>
          <option value="Approved">Approved</option>
          <option value="Locked">Locked</option>
        </select>
        <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Show archived
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="spec-panel">
          <EmptyState title="No artwork specs found" description="Add a new dieline record linked to an order." />
        </div>
      ) : (
        <div className="spec-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-kraft-50/80 dark:bg-kraft-950/40 border-b border-border text-left text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Ref ID</th>
                  <th className="py-2.5 px-3 font-medium">Order</th>
                  <th className="py-2.5 px-3 font-medium">Version</th>
                  <th className="py-2.5 px-3 font-medium">Local File / Preview Note</th>
                  <th className="py-2.5 px-3 font-medium">Design Check</th>
                  <th className="py-2.5 px-3 font-medium text-right">Feedback</th>
                  <th className="py-2.5 px-3 font-medium">Approval</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Updated</th>
                  <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginated.map((a) => (
                  <tr key={a.id} className="hover:bg-muted/40">
                    <td className="py-2.5 px-3 font-mono font-semibold text-primary whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        {a.locked && <Lock className="h-3 w-3 text-brand-700" />}
                        {a.refId}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 max-w-[180px] truncate" title={orderLabel(a.orderId)}>
                      {orderLabel(a.orderId)}
                    </td>
                    <td className="py-2.5 px-3 font-mono">{a.version}</td>
                    <td className="py-2.5 px-3 max-w-[220px] truncate" title={a.localFilePreviewNote}>
                      <button type="button" onClick={() => setSelected(a)} className="hover:text-primary text-left truncate block w-full">
                        {a.localFilePreviewNote}
                      </button>
                    </td>
                    <td className="py-2.5 px-3"><StatusChip status={a.designCheck} /></td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{a.clientFeedback}</td>
                    <td className="py-2.5 px-3"><StatusChip status={a.approval} /></td>
                    <td className="py-2.5 px-3"><StatusChip status={a.status} /></td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">{formatDateIN(a.updatedAt, settings.dateFormat)}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center justify-end gap-1">
                        <button type="button" onClick={() => setSelected(a)} className="p-1 rounded hover:bg-muted" title="View artwork">
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {canApprove && !a.locked && (
                          <button
                            type="button"
                            onClick={() => {
                              const r = approveAndLockArtwork(a.id);
                              toast(r.message, r.ok ? 'success' : 'error');
                            }}
                            className="p-1 rounded hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400"
                            title="Approve & lock version"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canArchive && (
                          <button type="button" onClick={() => setArchiveTarget(a)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-amber-700" title={a.archived ? 'Restore' : 'Archive'}>
                            {a.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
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

      {/* Create Artwork Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Log Artwork & Dieline Specification"
        subtitle="Record-only design specs stored locally in your browser. Optional image preview supported."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="artwork-form">Save Artwork Record</Button>
          </>
        }
      >
        <form id="artwork-form" onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <FormField label="Linked Order" required error={errors.orderId}>
            <select className={inputCls} value={form.orderId} onChange={(e) => setForm({ ...form, orderId: e.target.value })}>
              {activeOrders.map((o) => <option key={o.id} value={o.id}>{o.refId} — {o.clientName}</option>)}
            </select>
          </FormField>
          <FormField label="Branch Unit" required error={errors.branchId}>
            <select className={inputCls} value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </FormField>
          <FormField label="Version" required error={errors.version}>
            <input className={inputCls} placeholder="e.g. v1.1" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} />
          </FormField>
          <FormField label="Designer" required error={errors.designerName}>
            <input className={inputCls} value={form.designerName} onChange={(e) => setForm({ ...form, designerName: e.target.value })} />
          </FormField>
          <div className="md:col-span-2">
            <FormField label="Local File Preview Note" required error={errors.localFilePreviewNote}>
              <input className={inputCls} placeholder="e.g. serum-carton-dieline-v1.1.pdf (3 mm bleed)" value={form.localFilePreviewNote} onChange={(e) => setForm({ ...form, localFilePreviewNote: e.target.value })} />
            </FormField>
          </div>
          <div className="md:col-span-2">
            <label className="flex items-center justify-center gap-2 border border-dashed border-kraft-400 dark:border-kraft-700 rounded-lg px-4 py-3 text-xs text-muted-foreground hover:bg-kraft-50 dark:hover:bg-kraft-950/40 cursor-pointer">
              <Upload className="h-4 w-4 text-kraft-600" />
              <span>{form.localFileName ? `Selected: ${form.localFileName}` : 'Attach optional local image preview (stored in browser, max 1.5 MB)'}</span>
              <input type="file" accept="image/*,.pdf" onChange={handleLocalFile} className="sr-only" />
            </label>
          </div>
          <FormField label="Design Check" error={errors.designCheck}>
            <select className={inputCls} value={form.designCheck} onChange={(e) => setForm({ ...form, designCheck: e.target.value as DesignCheckStatus })}>
              <option value="Pending">Pending</option>
              <option value="Passed">Passed</option>
              <option value="Issues Found">Issues Found</option>
            </select>
          </FormField>
          <FormField label="Client Feedback Count" error={errors.clientFeedback}>
            <input type="number" min="0" className={inputCls} value={form.clientFeedback} onChange={(e) => setForm({ ...form, clientFeedback: e.target.value })} />
          </FormField>
          <FormField label="Bleed Spec" required error={errors.bleedSpec}>
            <input className={inputCls} value={form.bleedSpec} onChange={(e) => setForm({ ...form, bleedSpec: e.target.value })} />
          </FormField>
          <FormField label="Color Profile" required error={errors.colorProfile}>
            <input className={inputCls} value={form.colorProfile} onChange={(e) => setForm({ ...form, colorProfile: e.target.value })} />
          </FormField>
          <div className="md:col-span-2">
            <FormField label="Feedback / Check Notes">
              <textarea rows={2} className={inputCls} value={form.feedbackNotes} onChange={(e) => setForm({ ...form, feedbackNotes: e.target.value })} />
            </FormField>
          </div>
        </form>
      </Modal>

      {/* Detail Drawer */}
      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.refId} (${selected.version})` : ''}
        subtitle={selected ? orderLabel(selected.orderId) : ''}
        footer={
          selected && (
            <>
              {canApprove && !selected.locked && (
                <Button
                  size="sm"
                  onClick={() => {
                    const r = approveAndLockArtwork(selected.id);
                    toast(r.message, r.ok ? 'success' : 'error');
                    if (r.ok) setSelected({ ...selected, locked: true, approval: 'Approved', status: 'Locked', designCheck: 'Passed' });
                  }}
                >
                  <Lock className="h-3.5 w-3.5" /> Approve &amp; Lock Version
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => setSelected(null)}>Close</Button>
            </>
          )
        }
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <StatusChip status={selected.status} />
              <StatusChip status={selected.designCheck} />
              {selected.locked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-100 text-brand-800 dark:bg-brand-950 dark:text-brand-300 text-[11px] font-medium">
                  <Lock className="h-3 w-3" /> Version Locked
                </span>
              )}
            </div>

            {selected.localFileDataUrl && selected.localFileType?.startsWith('image/') ? (
              <div className="rounded-lg border border-border overflow-hidden bg-muted/30">
                <img src={selected.localFileDataUrl} alt={selected.localFileName ?? selected.refId} className="w-full max-h-64 object-contain" />
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-kraft-300 dark:border-kraft-800 bg-kraft-50/50 dark:bg-kraft-950/30 p-6 text-center">
                <FileImage className="h-8 w-8 mx-auto text-kraft-500 mb-1.5" />
                <p className="font-medium text-foreground">{selected.localFilePreviewNote}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Record-only design reference stored locally (demo).</p>
              </div>
            )}

            <dl className="diecut-card p-3.5 grid grid-cols-2 gap-3">
              <div><dt className="text-muted-foreground">Bleed Spec</dt><dd className="font-mono font-medium mt-0.5">{selected.bleedSpec}</dd></div>
              <div><dt className="text-muted-foreground">Color Profile</dt><dd className="font-medium mt-0.5">{selected.colorProfile}</dd></div>
              <div><dt className="text-muted-foreground">Designer</dt><dd className="font-medium mt-0.5">{selected.designerName}</dd></div>
              <div><dt className="text-muted-foreground">Feedback Rounds</dt><dd className="font-medium mt-0.5 tabular-nums">{selected.clientFeedback}</dd></div>
              {selected.approvedBy && (
                <div className="col-span-2 pt-2 border-t border-border">
                  <dt className="text-muted-foreground">Approved By</dt>
                  <dd className="font-medium text-emerald-700 dark:text-emerald-400 mt-0.5">{selected.approvedBy}</dd>
                </div>
              )}
            </dl>

            <div className="rounded-lg border border-border p-3 bg-background">
              <p className="font-semibold text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Client Feedback Notes</p>
              <p className="text-foreground leading-relaxed">{selected.feedbackNotes || 'No feedback notes recorded yet.'}</p>
            </div>

            {canEdit && !selected.locked && (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    const r = updateArtwork(selected.id, { clientFeedback: selected.clientFeedback + 1, status: 'Changes Requested' });
                    toast(r.message, r.ok ? 'info' : 'error');
                    if (r.ok) setSelected({ ...selected, clientFeedback: selected.clientFeedback + 1, status: 'Changes Requested' });
                  }}
                >
                  + Log Feedback Round
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    const r = updateArtwork(selected.id, { designCheck: 'Passed', status: 'In Review' });
                    toast(r.message, r.ok ? 'success' : 'error');
                    if (r.ok) setSelected({ ...selected, designCheck: 'Passed', status: 'In Review' });
                  }}
                >
                  Mark Design Check Passed
                </Button>
              </div>
            )}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.archived ? 'Restore Artwork?' : 'Archive Artwork?'}
        message={`Toggle archive state for ${archiveTarget?.refId}. Approval history is preserved.`}
        confirmLabel={archiveTarget?.archived ? 'Restore' : 'Archive'}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) {
            const r = toggleArchiveArtwork(archiveTarget.id, !archiveTarget.archived);
            toast(r.message, r.ok ? 'success' : 'error');
          }
          setArchiveTarget(null);
        }}
      />
    </div>
  );
}
