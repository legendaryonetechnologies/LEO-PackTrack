import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createSeedState } from '../data/seed';
import {
  getDispatchFinancials,
  getDispatchOutstanding,
  getDispatchPaidAmount,
  getMaterialAvailable,
  getOrderAvailableToDispatch,
  getOrderDispatchedUnits,
} from '../lib/calculations';
import { formatINR, formatRefCode, generateId, roundCurrency } from '../lib/utils';
import { backupSchema } from '../lib/validation';
import {
  ROLE_META,
  SCHEMA_VERSION,
  type ActivityLogEntry,
  type ArtworkRecord,
  type Branch,
  type BusinessSettings,
  type Customer,
  type DispatchRecord,
  type DispatchStatus,
  type MaterialItem,
  type MaterialStatus,
  type ModuleKey,
  type MovementType,
  type NotificationItem,
  type OrderStatus,
  type PackagingOrder,
  type PackagingProduct,
  type PackTrackState,
  type PaymentEntry,
  type PaymentMode,
  type PermissionAction,
  type ProductionJob,
  type ProductionStatus,
  type StockMovement,
  type UserRole,
} from '../types/models';

export interface ActionResult {
  ok: boolean;
  message: string;
  id?: string;
}

interface PackTrackActions {
  // Permissions & context
  setActiveRole: (role: UserRole) => void;
  setActiveBranchId: (branchId: string) => void;
  can: (module: ModuleKey, action: PermissionAction) => boolean;
  getCurrentActorName: () => string;

  // Products
  addProduct: (input: Omit<PackagingProduct, 'id' | 'archived' | 'createdAt' | 'updatedAt' | 'createdBy'>) => ActionResult;
  updateProduct: (id: string, patch: Partial<PackagingProduct>) => ActionResult;
  duplicateProduct: (id: string) => ActionResult;
  toggleArchiveProduct: (id: string, archive: boolean) => ActionResult;

  // Orders
  addOrder: (input: {
    branchId: string;
    clientId: string;
    productId: string;
    quantity: number;
    materialEstimate: number;
    setupCharge: number;
    unitCost: number;
    discountPercent: number;
    taxPercent: number;
    dueDate: string;
    assignedEstimator: string;
    notes?: string;
  }) => ActionResult;
  updateOrder: (id: string, patch: Partial<PackagingOrder>) => ActionResult;
  transitionOrderStatus: (id: string, nextStatus: OrderStatus, note?: string) => ActionResult;
  toggleArchiveOrder: (id: string, archive: boolean) => ActionResult;

  // Artwork
  addArtwork: (input: Omit<ArtworkRecord, 'id' | 'refId' | 'locked' | 'status' | 'archived' | 'createdAt' | 'updatedAt'>) => ActionResult;
  updateArtwork: (id: string, patch: Partial<ArtworkRecord>) => ActionResult;
  approveAndLockArtwork: (id: string) => ActionResult;
  toggleArchiveArtwork: (id: string, archive: boolean) => ActionResult;

  // Materials & Stock
  addMaterial: (input: Omit<MaterialItem, 'id' | 'refId' | 'reserved' | 'status' | 'archived' | 'createdAt' | 'updatedAt'>) => ActionResult;
  updateMaterial: (id: string, patch: Partial<MaterialItem>) => ActionResult;
  recordStockMovement: (input: {
    materialId: string;
    orderId?: string;
    type: MovementType;
    quantity: number;
    reason: string;
  }) => ActionResult;
  toggleArchiveMaterial: (id: string, archive: boolean) => ActionResult;

  // Production
  addProductionJob: (input: Omit<ProductionJob, 'id' | 'refId' | 'machineName' | 'archived' | 'createdAt' | 'updatedAt'>) => ActionResult;
  updateProductionJob: (id: string, patch: Partial<ProductionJob>) => ActionResult;
  transitionProductionStage: (id: string, stage: ProductionStatus) => ActionResult;
  toggleArchiveProductionJob: (id: string, archive: boolean) => ActionResult;

  // Dispatch & Accounts
  addDispatch: (input: {
    branchId: string;
    orderId: string;
    cartonCount: number;
    acceptedUnits: number;
    deliveryDate: string;
    vehicleNote: string;
    notes?: string;
  }) => ActionResult;
  updateDispatchStatus: (id: string, status: DispatchStatus) => ActionResult;
  postInvoice: (dispatchId: string) => ActionResult;
  voidInvoice: (dispatchId: string, reason: string) => ActionResult;
  recordPayment: (input: {
    dispatchId: string;
    amount: number;
    mode: PaymentMode;
    referenceNote: string;
    type: 'Payment' | 'Refund';
    date: string;
  }) => ActionResult;
  toggleArchiveDispatch: (id: string, archive: boolean) => ActionResult;

  // Reference / Settings
  addCustomer: (customer: Omit<Customer, 'id'>) => ActionResult;
  addBranch: (branch: Omit<Branch, 'id'>) => ActionResult;
  updateSettings: (patch: Partial<BusinessSettings>) => void;
  setTheme: (theme: 'light' | 'dark') => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;

  // Backup / Restore / Reset
  exportBackupJSON: () => string;
  importBackupJSON: (rawJson: string) => ActionResult;
  resetDemoData: () => void;
}

export type PackTrackStore = PackTrackState & PackTrackActions;

function computeMaterialStatus(quantity: number, reserved: number, reorder: number, current: MaterialStatus): MaterialStatus {
  if (current === 'Quarantine' || current === 'Archived') return current;
  const available = Math.max(0, quantity - reserved);
  if (quantity <= 0 || available <= 0) return 'Out of Stock';
  if (available <= reorder) return 'Low Stock';
  return 'In Stock';
}

function makeActivity(
  actor: string,
  role: UserRole,
  module: ModuleKey,
  entityRef: string,
  action: string,
  detail: string
): ActivityLogEntry {
  return {
    id: generateId('act'),
    timestamp: new Date().toISOString(),
    actor,
    role,
    module,
    entityRef,
    action,
    detail,
  };
}

function makeNotification(
  title: string,
  message: string,
  severity: NotificationItem['severity'],
  module: ModuleKey,
  link?: string
): NotificationItem {
  return {
    id: generateId('nt'),
    title,
    message,
    severity,
    module,
    link,
    read: false,
    timestamp: new Date().toISOString(),
  };
}

export const usePackTrackStore = create<PackTrackStore>()(
  persist(
    (set, get) => ({
      ...createSeedState(),

      setActiveRole: (role) => {
        set((s) => ({
          activeRole: role,
          activityLog: [
            makeActivity(
              ROLE_META[role].label,
              role,
              'settings',
              'ROLE',
              'Switched Demo Role',
              `Switched active frontend demo persona to ${ROLE_META[role].label}.`
            ),
            ...s.activityLog.slice(0, 199),
          ],
        }));
      },

      setActiveBranchId: (branchId) => set({ activeBranchId: branchId }),

      can: (module, action) => {
        const s = get();
        const allowed = s.settings.permissionsMatrix[s.activeRole]?.[module] ?? [];
        return allowed.includes(action);
      },

      getCurrentActorName: () => {
        const s = get();
        const member = s.staff.find((m) => m.role === s.activeRole && m.active);
        return member ? member.name : ROLE_META[s.activeRole].label;
      },

      // --- PRODUCTS ---
      addProduct: (input) => {
        const s = get();
        if (s.products.some((p) => p.refId.toLowerCase() === input.refId.toLowerCase())) {
          return { ok: false, message: `Reference ID "${input.refId}" already exists.` };
        }
        const now = new Date().toISOString();
        const actor = s.getCurrentActorName();
        const id = generateId('pr');
        const nextCounter = s.counters.product + 1;
        const product: PackagingProduct = {
          ...input,
          id,
          archived: input.status === 'Archived',
          createdAt: now,
          updatedAt: now,
          createdBy: actor,
        };
        set((state) => ({
          products: [product, ...state.products],
          counters: { ...state.counters, product: Math.max(nextCounter, state.counters.product) },
          activityLog: [
            makeActivity(actor, state.activeRole, 'products', product.refId, 'Created Product', `${product.productStyle} (${product.dimensions}) added.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Product ${product.refId} created.`, id };
      },

      updateProduct: (id, patch) => {
        const s = get();
        const existing = s.products.find((p) => p.id === id);
        if (!existing) return { ok: false, message: 'Product not found.' };
        if (
          patch.refId &&
          patch.refId.toLowerCase() !== existing.refId.toLowerCase() &&
          s.products.some((p) => p.refId.toLowerCase() === patch.refId!.toLowerCase())
        ) {
          return { ok: false, message: `Reference ID "${patch.refId}" is already used.` };
        }
        const actor = s.getCurrentActorName();
        const updated: PackagingProduct = {
          ...existing,
          ...patch,
          updatedAt: new Date().toISOString(),
        };
        set((state) => ({
          products: state.products.map((p) => (p.id === id ? updated : p)),
          activityLog: [
            makeActivity(actor, state.activeRole, 'products', updated.refId, 'Updated Product', `Updated spec for ${updated.productStyle} (${updated.version}).`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Product ${updated.refId} updated.`, id };
      },

      duplicateProduct: (id) => {
        const s = get();
        const source = s.products.find((p) => p.id === id);
        if (!source) return { ok: false, message: 'Source product not found.' };
        const nextSeq = s.counters.product + 1;
        const newRef = formatRefCode(s.settings.refPrefixes.product, nextSeq);
        const now = new Date().toISOString();
        const actor = s.getCurrentActorName();
        const copy: PackagingProduct = {
          ...source,
          id: generateId('pr'),
          refId: newRef,
          productStyle: `${source.productStyle} (Copy)`,
          version: 'v1.0',
          status: 'Draft',
          archived: false,
          createdAt: now,
          updatedAt: now,
          createdBy: actor,
        };
        set((state) => ({
          products: [copy, ...state.products],
          counters: { ...state.counters, product: nextSeq },
          activityLog: [
            makeActivity(actor, state.activeRole, 'products', copy.refId, 'Duplicated Product', `Copied from ${source.refId}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Duplicated as ${copy.refId}.`, id: copy.id };
      },

      toggleArchiveProduct: (id, archive) => {
        const s = get();
        const existing = s.products.find((p) => p.id === id);
        if (!existing) return { ok: false, message: 'Product not found.' };
        const actor = s.getCurrentActorName();
        set((state) => ({
          products: state.products.map((p) =>
            p.id === id
              ? { ...p, archived: archive, status: archive ? 'Archived' : 'Active', updatedAt: new Date().toISOString() }
              : p
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'products', existing.refId, archive ? 'Archived' : 'Restored', `${existing.productStyle} ${archive ? 'archived' : 'restored'}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `${existing.refId} ${archive ? 'archived' : 'restored'}.` };
      },

      // --- ORDERS ---
      addOrder: (input) => {
        const s = get();
        const client = s.customers.find((c) => c.id === input.clientId);
        const product = s.products.find((p) => p.id === input.productId);
        if (!client) return { ok: false, message: 'Selected client not found.' };
        if (!product) return { ok: false, message: 'Selected packaging product not found.' };
        const nextSeq = s.counters.order + 1;
        const refId = formatRefCode(s.settings.refPrefixes.order, nextSeq);
        const now = new Date().toISOString();
        const actor = s.getCurrentActorName();
        const order: PackagingOrder = {
          id: generateId('ord'),
          refId,
          branchId: input.branchId,
          clientId: client.id,
          clientName: client.name,
          productId: product.id,
          specVersion: product.version,
          specSnapshot: {
            productStyle: product.productStyle,
            dimensions: product.dimensions,
            boardFilmGrade: product.boardFilmGrade,
            finish: product.finish,
            printSides: product.printSides,
            dieId: product.dieId,
            version: product.version,
            unitPrice: product.unitPrice,
          },
          quantity: input.quantity,
          materialEstimate: roundCurrency(input.materialEstimate),
          setupCharge: roundCurrency(input.setupCharge),
          unitCost: roundCurrency(input.unitCost),
          discountPercent: input.discountPercent,
          taxPercent: input.taxPercent,
          dueDate: input.dueDate,
          status: 'Estimate',
          notes: input.notes ?? '',
          archived: false,
          createdAt: now,
          updatedAt: now,
          assignedEstimator: input.assignedEstimator,
        };
        set((state) => ({
          orders: [order, ...state.orders],
          counters: { ...state.counters, order: nextSeq },
          activityLog: [
            makeActivity(actor, state.activeRole, 'orders', order.refId, 'Created Estimate', `Estimate for ${client.name} — ${input.quantity.toLocaleString('en-IN')} units of ${product.productStyle}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Order estimate ${order.refId} created.`, id: order.id };
      },

      updateOrder: (id, patch) => {
        const s = get();
        const existing = s.orders.find((o) => o.id === id);
        if (!existing) return { ok: false, message: 'Order not found.' };
        if (existing.status === 'Dispatched') {
          return { ok: false, message: 'Fully dispatched orders are locked to preserve historical records.' };
        }
        const actor = s.getCurrentActorName();
        const updated: PackagingOrder = { ...existing, ...patch, updatedAt: new Date().toISOString() };
        set((state) => ({
          orders: state.orders.map((o) => (o.id === id ? updated : o)),
          activityLog: [
            makeActivity(actor, state.activeRole, 'orders', updated.refId, 'Updated Order', `Updated fields on ${updated.refId}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Order ${updated.refId} updated.` };
      },

      transitionOrderStatus: (id, nextStatus, note) => {
        const s = get();
        const existing = s.orders.find((o) => o.id === id);
        if (!existing) return { ok: false, message: 'Order not found.' };
        if (existing.status === 'Dispatched' && nextStatus !== 'Archived') {
          return { ok: false, message: 'Completed dispatches cannot revert to an earlier stage.' };
        }
        const actor = s.getCurrentActorName();
        const now = new Date().toISOString();
        const approvedPatch =
          nextStatus === 'Approved' && !existing.approvedAt
            ? { approvedAt: now, approvedBy: actor }
            : {};
        set((state) => ({
          orders: state.orders.map((o) =>
            o.id === id
              ? {
                  ...o,
                  ...approvedPatch,
                  status: nextStatus,
                  archived: nextStatus === 'Archived' ? true : o.archived,
                  updatedAt: now,
                }
              : o
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'orders', existing.refId, `Stage → ${nextStatus}`, note ?? `Moved ${existing.refId} from ${existing.status} to ${nextStatus}.`),
            ...state.activityLog.slice(0, 199),
          ],
          notifications:
            nextStatus === 'Approved'
              ? [makeNotification(`Order ${existing.refId} Approved`, `Ready for Artwork & Dieline lock (${existing.clientName}).`, 'success', 'orders', '/orders'), ...state.notifications.slice(0, 39)]
              : state.notifications,
        }));
        return { ok: true, message: `${existing.refId} moved to ${nextStatus}.` };
      },

      toggleArchiveOrder: (id, archive) => {
        const s = get();
        const existing = s.orders.find((o) => o.id === id);
        if (!existing) return { ok: false, message: 'Order not found.' };
        const actor = s.getCurrentActorName();
        set((state) => ({
          orders: state.orders.map((o) =>
            o.id === id ? { ...o, archived: archive, updatedAt: new Date().toISOString() } : o
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'orders', existing.refId, archive ? 'Archived' : 'Restored', `${existing.refId} ${archive ? 'archived' : 'restored'}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `${existing.refId} ${archive ? 'archived' : 'restored'}.` };
      },

      // --- ARTWORK ---
      addArtwork: (input) => {
        const s = get();
        const order = s.orders.find((o) => o.id === input.orderId);
        if (!order) return { ok: false, message: 'Linked order not found.' };
        const nextSeq = s.counters.artwork + 1;
        const refId = formatRefCode(s.settings.refPrefixes.artwork, nextSeq);
        const now = new Date().toISOString();
        const actor = s.getCurrentActorName();
        const record: ArtworkRecord = {
          ...input,
          id: generateId('art'),
          refId,
          locked: false,
          status: input.designCheck === 'Issues Found' ? 'Changes Requested' : input.designCheck === 'Passed' ? 'In Review' : 'Draft',
          archived: false,
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({
          artworks: [record, ...state.artworks],
          counters: { ...state.counters, artwork: nextSeq },
          orders: state.orders.map((o) =>
            o.id === order.id && (o.status === 'Approved' || o.status === 'Quoted')
              ? { ...o, status: 'In Artwork', updatedAt: now }
              : o
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'artwork', refId, 'Added Artwork Spec', `Added ${record.version} dieline for ${order.refId}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Artwork ${refId} created.`, id: record.id };
      },

      updateArtwork: (id, patch) => {
        const s = get();
        const existing = s.artworks.find((a) => a.id === id);
        if (!existing) return { ok: false, message: 'Artwork record not found.' };
        if (existing.locked && !patch.archived) {
          return { ok: false, message: 'This artwork version is locked after approval. Create a new revision instead.' };
        }
        const actor = s.getCurrentActorName();
        const updated: ArtworkRecord = { ...existing, ...patch, updatedAt: new Date().toISOString() };
        set((state) => ({
          artworks: state.artworks.map((a) => (a.id === id ? updated : a)),
          activityLog: [
            makeActivity(actor, state.activeRole, 'artwork', updated.refId, 'Updated Artwork', `Updated ${updated.version} design check / feedback.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Artwork ${updated.refId} updated.` };
      },

      approveAndLockArtwork: (id) => {
        const s = get();
        const existing = s.artworks.find((a) => a.id === id);
        if (!existing) return { ok: false, message: 'Artwork record not found.' };
        if (existing.locked) return { ok: false, message: 'Artwork is already approved and locked.' };
        const actor = s.getCurrentActorName();
        const now = new Date().toISOString();
        set((state) => ({
          artworks: state.artworks.map((a) =>
            a.id === id
              ? {
                  ...a,
                  approval: 'Approved',
                  designCheck: 'Passed',
                  locked: true,
                  status: 'Locked',
                  approvedBy: actor,
                  approvedAt: now,
                  updatedAt: now,
                }
              : a
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'artwork', existing.refId, 'Approved & Locked', `Locked version ${existing.version} for production use.`),
            ...state.activityLog.slice(0, 199),
          ],
          notifications: [
            makeNotification(`Artwork ${existing.refId} Locked`, `Version ${existing.version} approved and locked for print/die-cut.`, 'success', 'artwork', '/artwork'),
            ...state.notifications.slice(0, 39),
          ],
        }));
        return { ok: true, message: `${existing.refId} (${existing.version}) approved & locked.` };
      },

      toggleArchiveArtwork: (id, archive) => {
        const s = get();
        const existing = s.artworks.find((a) => a.id === id);
        if (!existing) return { ok: false, message: 'Artwork record not found.' };
        const actor = s.getCurrentActorName();
        set((state) => ({
          artworks: state.artworks.map((a) =>
            a.id === id ? { ...a, archived: archive, updatedAt: new Date().toISOString() } : a
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'artwork', existing.refId, archive ? 'Archived' : 'Restored', `${existing.refId} ${archive ? 'archived' : 'restored'}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `${existing.refId} ${archive ? 'archived' : 'restored'}.` };
      },

      // --- MATERIALS & STOCK ---
      addMaterial: (input) => {
        const s = get();
        if (s.materials.some((m) => m.materialSku.toLowerCase() === input.materialSku.toLowerCase() && m.rollSheetLot.toLowerCase() === input.rollSheetLot.toLowerCase())) {
          return { ok: false, message: `SKU ${input.materialSku} with lot ${input.rollSheetLot} already exists.` };
        }
        const nextSeq = s.counters.material + 1;
        const nextMovSeq = s.counters.movement + 1;
        const refId = formatRefCode(s.settings.refPrefixes.material, nextSeq);
        const now = new Date().toISOString();
        const actor = s.getCurrentActorName();
        const matId = generateId('mat');
        const material: MaterialItem = {
          ...input,
          id: matId,
          refId,
          reserved: 0,
          status: computeMaterialStatus(input.quantity, 0, input.reorder, 'In Stock'),
          archived: false,
          createdAt: now,
          updatedAt: now,
        };
        const openingMovement: StockMovement | null =
          input.quantity > 0
            ? {
                id: generateId('mv'),
                refId: formatRefCode(s.settings.refPrefixes.movement, nextMovSeq),
                materialId: matId,
                type: 'Receipt',
                quantity: input.quantity,
                signedDelta: input.quantity,
                reservedDelta: 0,
                reason: `Opening stock receipt for lot ${input.rollSheetLot}`,
                performedBy: actor,
                timestamp: now,
              }
            : null;
        set((state) => ({
          materials: [material, ...state.materials],
          stockMovements: openingMovement ? [openingMovement, ...state.stockMovements] : state.stockMovements,
          counters: {
            ...state.counters,
            material: nextSeq,
            movement: openingMovement ? nextMovSeq : state.counters.movement,
          },
          activityLog: [
            makeActivity(actor, state.activeRole, 'materials', refId, 'Added Material Lot', `${material.name} (${material.rollSheetLot}) — ${material.quantity} ${material.unit}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Material ${refId} added.`, id: matId };
      },

      updateMaterial: (id, patch) => {
        const s = get();
        const existing = s.materials.find((m) => m.id === id);
        if (!existing) return { ok: false, message: 'Material not found.' };
        const actor = s.getCurrentActorName();
        const nextQty = patch.quantity ?? existing.quantity;
        const nextReorder = patch.reorder ?? existing.reorder;
        const nextStatus = computeMaterialStatus(nextQty, existing.reserved, nextReorder, patch.status ?? existing.status);
        set((state) => ({
          materials: state.materials.map((m) =>
            m.id === id ? { ...m, ...patch, status: nextStatus, updatedAt: new Date().toISOString() } : m
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'materials', existing.refId, 'Updated Material', `Updated details for ${existing.materialSku}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Material ${existing.refId} updated.` };
      },

      recordStockMovement: ({ materialId, orderId, type, quantity, reason }) => {
        const s = get();
        const mat = s.materials.find((m) => m.id === materialId);
        if (!mat) return { ok: false, message: 'Material lot not found.' };
        if (quantity <= 0) return { ok: false, message: 'Movement quantity must be positive.' };

        const available = getMaterialAvailable(mat);
        let signedDelta = 0;
        let reservedDelta = 0;

        switch (type) {
          case 'Receipt':
          case 'Return':
            signedDelta = quantity;
            break;
          case 'Reserve':
            if (quantity > available) {
              return { ok: false, message: `Cannot reserve ${quantity} ${mat.unit}. Only ${available} available.` };
            }
            reservedDelta = quantity;
            break;
          case 'Release':
            if (quantity > mat.reserved) {
              return { ok: false, message: `Cannot release ${quantity} ${mat.unit}. Only ${mat.reserved} reserved.` };
            }
            reservedDelta = -quantity;
            break;
          case 'Issue':
            if (quantity > mat.quantity) {
              return { ok: false, message: `Insufficient physical stock (${mat.quantity} ${mat.unit}) to issue ${quantity}.` };
            }
            signedDelta = -quantity;
            if (mat.reserved > 0) {
              reservedDelta = -Math.min(mat.reserved, quantity);
            }
            break;
          case 'Waste':
            if (quantity > mat.quantity) {
              return { ok: false, message: `Waste (${quantity}) cannot exceed physical stock (${mat.quantity} ${mat.unit}).` };
            }
            signedDelta = -quantity;
            break;
          case 'Adjustment':
            // Positive or treated as addition only through this positive form; reject overflow below zero
            signedDelta = quantity;
            break;
        }

        const newQty = roundCurrency(mat.quantity + signedDelta);
        const newReserved = Math.max(0, roundCurrency(mat.reserved + reservedDelta));
        const newStatus = computeMaterialStatus(newQty, newReserved, mat.reorder, mat.status);
        const nextSeq = s.counters.movement + 1;
        const movRef = formatRefCode(s.settings.refPrefixes.movement, nextSeq);
        const actor = s.getCurrentActorName();
        const now = new Date().toISOString();

        const movement: StockMovement = {
          id: generateId('mv'),
          refId: movRef,
          materialId: mat.id,
          orderId: orderId || undefined,
          type,
          quantity,
          signedDelta,
          reservedDelta,
          reason,
          performedBy: actor,
          timestamp: now,
        };

        const lowAlert =
          newStatus === 'Low Stock' || newStatus === 'Out of Stock'
            ? makeNotification(
                `${newStatus}: ${mat.materialSku}`,
                `${mat.name} (${mat.rollSheetLot}) now has ${Math.max(0, newQty - newReserved)} ${mat.unit} available.`,
                newStatus === 'Out of Stock' ? 'critical' : 'warning',
                'materials',
                '/materials'
              )
            : null;

        set((state) => ({
          materials: state.materials.map((m) =>
            m.id === mat.id
              ? { ...m, quantity: newQty, reserved: newReserved, status: newStatus, updatedAt: now }
              : m
          ),
          stockMovements: [movement, ...state.stockMovements],
          orders:
            orderId && (type === 'Reserve' || type === 'Issue')
              ? state.orders.map((o) =>
                  o.id === orderId && (o.status === 'In Artwork' || o.status === 'Approved')
                    ? { ...o, status: 'Material Allocated', updatedAt: now }
                    : o
                )
              : state.orders,
          counters: { ...state.counters, movement: nextSeq },
          activityLog: [
            makeActivity(actor, state.activeRole, 'materials', movRef, `Stock ${type}`, `${type} ${quantity} ${mat.unit} on ${mat.rollSheetLot}: ${reason}`),
            ...state.activityLog.slice(0, 199),
          ],
          notifications: lowAlert ? [lowAlert, ...state.notifications.slice(0, 39)] : state.notifications,
        }));

        return { ok: true, message: `${type} of ${quantity} ${mat.unit} recorded (${movRef}).`, id: movement.id };
      },

      toggleArchiveMaterial: (id, archive) => {
        const s = get();
        const existing = s.materials.find((m) => m.id === id);
        if (!existing) return { ok: false, message: 'Material not found.' };
        const actor = s.getCurrentActorName();
        set((state) => ({
          materials: state.materials.map((m) =>
            m.id === id ? { ...m, archived: archive, status: archive ? 'Archived' : computeMaterialStatus(m.quantity, m.reserved, m.reorder, 'In Stock'), updatedAt: new Date().toISOString() } : m
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'materials', existing.refId, archive ? 'Archived' : 'Restored', `${existing.materialSku} ${archive ? 'archived' : 'restored'}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `${existing.refId} ${archive ? 'archived' : 'restored'}.` };
      },

      // --- PRODUCTION ---
      addProductionJob: (input) => {
        const s = get();
        const order = s.orders.find((o) => o.id === input.orderId);
        const machine = s.machines.find((m) => m.id === input.machineId);
        if (!order) return { ok: false, message: 'Linked order not found.' };
        if (!machine) return { ok: false, message: 'Selected machine not found.' };
        if (input.accepted + input.rejected + input.held + input.rework > input.quantityActual && input.quantityActual > 0) {
          return { ok: false, message: 'Accepted + Rejected + Held + Rework cannot exceed Actual quantity produced.' };
        }
        const nextSeq = s.counters.production + 1;
        const refId = formatRefCode(s.settings.refPrefixes.production, nextSeq);
        const now = new Date().toISOString();
        const actor = s.getCurrentActorName();
        const job: ProductionJob = {
          ...input,
          id: generateId('job'),
          refId,
          machineName: machine.name,
          archived: false,
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({
          productionJobs: [job, ...state.productionJobs],
          counters: { ...state.counters, production: nextSeq },
          orders: state.orders.map((o) =>
            o.id === order.id && ['Material Allocated', 'In Artwork', 'Approved'].includes(o.status)
              ? { ...o, status: 'In Production', updatedAt: now }
              : o
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'production', refId, 'Scheduled Job', `${input.operation} on ${machine.code} for ${order.refId} (${input.quantityPlanned} planned).`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Production job ${refId} scheduled.`, id: job.id };
      },

      updateProductionJob: (id, patch) => {
        const s = get();
        const existing = s.productionJobs.find((j) => j.id === id);
        if (!existing) return { ok: false, message: 'Production job not found.' };
        const actual = patch.quantityActual ?? existing.quantityActual;
        const accepted = patch.accepted ?? existing.accepted;
        const rejected = patch.rejected ?? existing.rejected;
        const held = patch.held ?? existing.held;
        const rework = patch.rework ?? existing.rework;
        if (actual > 0 && accepted + rejected + held + rework > actual) {
          return { ok: false, message: 'Accepted + Rejected + Held + Rework cannot exceed Actual quantity.' };
        }
        const machine = patch.machineId ? s.machines.find((m) => m.id === patch.machineId) : undefined;
        const actor = s.getCurrentActorName();
        const now = new Date().toISOString();
        const updated: ProductionJob = {
          ...existing,
          ...patch,
          machineName: machine ? machine.name : existing.machineName,
          updatedAt: now,
        };
        set((state) => ({
          productionJobs: state.productionJobs.map((j) => (j.id === id ? updated : j)),
          orders:
            updated.operation === 'Packing' && updated.stage === 'Completed' && updated.accepted > 0
              ? state.orders.map((o) =>
                  o.id === updated.orderId && o.status === 'In Production'
                    ? { ...o, status: 'QC Passed', updatedAt: now }
                    : o
                )
              : state.orders,
          activityLog: [
            makeActivity(actor, state.activeRole, 'production', updated.refId, 'Updated QC / Output', `${updated.operation}: ${accepted} accepted, ${rejected} rejected, ${held} held, ${rework} rework.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Job ${updated.refId} updated.` };
      },

      transitionProductionStage: (id, stage) => {
        return get().updateProductionJob(id, { stage });
      },

      toggleArchiveProductionJob: (id, archive) => {
        const s = get();
        const existing = s.productionJobs.find((j) => j.id === id);
        if (!existing) return { ok: false, message: 'Production job not found.' };
        const actor = s.getCurrentActorName();
        set((state) => ({
          productionJobs: state.productionJobs.map((j) =>
            j.id === id ? { ...j, archived: archive, updatedAt: new Date().toISOString() } : j
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'production', existing.refId, archive ? 'Archived' : 'Restored', `${existing.refId} ${archive ? 'archived' : 'restored'}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `${existing.refId} ${archive ? 'archived' : 'restored'}.` };
      },

      // --- DISPATCH & ACCOUNTS ---
      addDispatch: (input) => {
        const s = get();
        const order = s.orders.find((o) => o.id === input.orderId);
        if (!order) return { ok: false, message: 'Linked order not found.' };
        const availableToShip = getOrderAvailableToDispatch(order.id, s.productionJobs, s.dispatches);
        if (availableToShip <= 0) {
          return { ok: false, message: `Order ${order.refId} has 0 accepted units available to dispatch. Complete QC output first.` };
        }
        if (input.acceptedUnits > availableToShip) {
          return { ok: false, message: `Cannot dispatch ${input.acceptedUnits} units. Only ${availableToShip.toLocaleString('en-IN')} accepted units available.` };
        }

        const nextDspSeq = s.counters.dispatch + 1;
        const nextInvSeq = s.counters.invoice + 1;
        const refId = formatRefCode(s.settings.refPrefixes.dispatch, nextDspSeq);
        const invoiceNumber = formatRefCode(s.settings.refPrefixes.invoice, nextInvSeq, 3);
        const now = new Date().toISOString();
        const actor = s.getCurrentActorName();

        const hasExistingDispatch = s.dispatches.some(
          (d) => d.orderId === order.id && !d.archived && d.status !== 'Cancelled' && d.invoiceStatus !== 'Void'
        );

        const dispatch: DispatchRecord = {
          id: generateId('dsp'),
          refId,
          branchId: input.branchId,
          orderId: order.id,
          customerId: order.clientId,
          customerName: order.clientName,
          cartonCount: input.cartonCount,
          acceptedUnits: input.acceptedUnits,
          unitRate: order.unitCost,
          setupChargeShare: hasExistingDispatch ? 0 : order.setupCharge,
          discountPercent: order.discountPercent,
          taxPercent: order.taxPercent,
          invoiceNumber,
          invoiceStatus: 'Draft',
          deliveryDate: input.deliveryDate,
          vehicleNote: input.vehicleNote,
          paymentStatus: 'Unpaid',
          status: 'Packed',
          notes: input.notes ?? '',
          archived: false,
          createdAt: now,
          updatedAt: now,
        };

        const totalShippedAfter = getOrderDispatchedUnits(order.id, [...s.dispatches, dispatch]);
        const newOrderStatus: OrderStatus =
          totalShippedAfter >= order.quantity ? 'Dispatched' : 'Partially Dispatched';

        set((state) => ({
          dispatches: [dispatch, ...state.dispatches],
          counters: { ...state.counters, dispatch: nextDspSeq, invoice: nextInvSeq },
          orders: state.orders.map((o) =>
            o.id === order.id ? { ...o, status: newOrderStatus, updatedAt: now } : o
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'dispatch', refId, 'Created Dispatch', `Staged ${input.acceptedUnits.toLocaleString('en-IN')} accepted units (${input.cartonCount} cartons) — ${invoiceNumber}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Dispatch ${refId} / ${invoiceNumber} created.`, id: dispatch.id };
      },

      updateDispatchStatus: (id, status) => {
        const s = get();
        const existing = s.dispatches.find((d) => d.id === id);
        if (!existing) return { ok: false, message: 'Dispatch record not found.' };
        const actor = s.getCurrentActorName();
        set((state) => ({
          dispatches: state.dispatches.map((d) =>
            d.id === id ? { ...d, status, updatedAt: new Date().toISOString() } : d
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'dispatch', existing.refId, `Status → ${status}`, `Updated dispatch status to ${status}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `${existing.refId} updated to ${status}.` };
      },

      postInvoice: (dispatchId) => {
        const s = get();
        const existing = s.dispatches.find((d) => d.id === dispatchId);
        if (!existing) return { ok: false, message: 'Dispatch not found.' };
        if (existing.invoiceStatus === 'Posted') return { ok: false, message: 'Invoice is already posted.' };
        if (existing.invoiceStatus === 'Void') return { ok: false, message: 'Voided invoices cannot be posted.' };
        const actor = s.getCurrentActorName();
        set((state) => ({
          dispatches: state.dispatches.map((d) =>
            d.id === dispatchId ? { ...d, invoiceStatus: 'Posted', status: d.status === 'Draft' || d.status === 'Packed' ? 'Dispatched' : d.status, updatedAt: new Date().toISOString() } : d
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'dispatch', existing.invoiceNumber, 'Posted Invoice', `Posted demo invoice ${existing.invoiceNumber} for ${existing.customerName}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Invoice ${existing.invoiceNumber} posted.` };
      },

      voidInvoice: (dispatchId, reason) => {
        const s = get();
        const existing = s.dispatches.find((d) => d.id === dispatchId);
        if (!existing) return { ok: false, message: 'Dispatch not found.' };
        const paid = getDispatchPaidAmount(dispatchId, s.payments);
        if (paid > 0) {
          return { ok: false, message: `Cannot void while net payment of ${formatINR(paid)} exists. Record a refund first.` };
        }
        const actor = s.getCurrentActorName();
        set((state) => ({
          dispatches: state.dispatches.map((d) =>
            d.id === dispatchId
              ? { ...d, invoiceStatus: 'Void', status: 'Cancelled', notes: `${d.notes} [VOID: ${reason}]`.trim(), updatedAt: new Date().toISOString() }
              : d
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'dispatch', existing.invoiceNumber, 'Voided Invoice', `Voided ${existing.invoiceNumber}: ${reason}`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `Invoice ${existing.invoiceNumber} voided.` };
      },

      recordPayment: ({ dispatchId, amount, mode, referenceNote, type, date }) => {
        const s = get();
        const dsp = s.dispatches.find((d) => d.id === dispatchId);
        if (!dsp) return { ok: false, message: 'Dispatch / Invoice not found.' };
        if (dsp.invoiceStatus === 'Void') return { ok: false, message: 'Cannot record payment on a voided invoice.' };
        if (amount <= 0) return { ok: false, message: 'Amount must be greater than zero.' };

        const outstanding = getDispatchOutstanding(dsp, s.payments);
        const paid = getDispatchPaidAmount(dsp.id, s.payments);

        if (type === 'Payment' && amount > outstanding + 0.01) {
          return { ok: false, message: `Payment exceeds outstanding balance of ${formatINR(outstanding, true)}.` };
        }
        if (type === 'Refund' && amount > paid + 0.01) {
          return { ok: false, message: `Refund cannot exceed paid amount of ${formatINR(paid, true)}.` };
        }

        const nextSeq = s.counters.payment + 1;
        const refId = formatRefCode(s.settings.refPrefixes.payment, nextSeq);
        const actor = s.getCurrentActorName();
        const signed = type === 'Refund' ? -roundCurrency(amount) : roundCurrency(amount);
        const entry: PaymentEntry = {
          id: generateId('pay'),
          refId,
          dispatchId,
          amount: signed,
          mode,
          referenceNote,
          type,
          date,
          recordedBy: actor,
        };

        const newPaid = roundCurrency(paid + signed);
        const total = getDispatchFinancials(dsp).totalPayable;
        const nextPaymentStatus =
          newPaid <= 0 ? (type === 'Refund' ? 'Refunded' : 'Unpaid') : newPaid >= total - 0.01 ? 'Paid' : 'Partially Paid';

        set((state) => ({
          payments: [entry, ...state.payments],
          dispatches: state.dispatches.map((d) =>
            d.id === dispatchId ? { ...d, paymentStatus: nextPaymentStatus, updatedAt: new Date().toISOString() } : d
          ),
          counters: { ...state.counters, payment: nextSeq },
          activityLog: [
            makeActivity(actor, state.activeRole, 'dispatch', refId, `Demo ${type}`, `Recorded simulated ${type.toLowerCase()} of ${formatINR(amount)} (${mode}) against ${dsp.invoiceNumber}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));

        return { ok: true, message: `Simulated ${type.toLowerCase()} of ${formatINR(amount)} recorded (${refId}).`, id: entry.id };
      },

      toggleArchiveDispatch: (id, archive) => {
        const s = get();
        const existing = s.dispatches.find((d) => d.id === id);
        if (!existing) return { ok: false, message: 'Dispatch not found.' };
        const actor = s.getCurrentActorName();
        set((state) => ({
          dispatches: state.dispatches.map((d) =>
            d.id === id ? { ...d, archived: archive, updatedAt: new Date().toISOString() } : d
          ),
          activityLog: [
            makeActivity(actor, state.activeRole, 'dispatch', existing.refId, archive ? 'Archived' : 'Restored', `${existing.refId} ${archive ? 'archived' : 'restored'}.`),
            ...state.activityLog.slice(0, 199),
          ],
        }));
        return { ok: true, message: `${existing.refId} ${archive ? 'archived' : 'restored'}.` };
      },

      // --- REFERENCE & SETTINGS ---
      addCustomer: (customer) => {
        const id = generateId('cu');
        set((state) => ({ customers: [...state.customers, { ...customer, id }] }));
        return { ok: true, message: `Customer ${customer.name} added.`, id };
      },

      addBranch: (branch) => {
        const id = generateId('br');
        set((state) => ({ branches: [...state.branches, { ...branch, id }] }));
        return { ok: true, message: `Branch ${branch.name} added.`, id };
      },

      updateSettings: (patch) => {
        set((state) => ({
          settings: { ...state.settings, ...patch },
        }));
      },

      setTheme: (theme) => {
        if (theme === 'dark') {
          document.documentElement.classList.add('dark');
        } else {
          document.documentElement.classList.remove('dark');
        }
        set((state) => ({ settings: { ...state.settings, theme } }));
      },

      markNotificationRead: (id) => {
        set((state) => ({
          notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
        }));
      },

      markAllNotificationsRead: () => {
        set((state) => ({
          notifications: state.notifications.map((n) => ({ ...n, read: true })),
        }));
      },

      // --- BACKUP / RESTORE / RESET ---
      exportBackupJSON: () => {
        const s = get();
        const payload: PackTrackState = {
          schemaVersion: SCHEMA_VERSION,
          activeRole: s.activeRole,
          activeBranchId: s.activeBranchId,
          branches: s.branches,
          staff: s.staff,
          machines: s.machines,
          customers: s.customers,
          products: s.products,
          orders: s.orders,
          artworks: s.artworks,
          materials: s.materials,
          stockMovements: s.stockMovements,
          productionJobs: s.productionJobs,
          dispatches: s.dispatches,
          payments: s.payments,
          activityLog: s.activityLog,
          notifications: s.notifications,
          settings: s.settings,
          counters: s.counters,
        };
        return JSON.stringify(payload, null, 2);
      },

      importBackupJSON: (rawJson) => {
        try {
          const parsed: unknown = JSON.parse(rawJson);
          const validated = backupSchema.safeParse(parsed);
          if (!validated.success) {
            return { ok: false, message: 'Invalid backup schema. Missing required PackTrack collections.' };
          }
          const data = parsed as PackTrackState;
          set({ ...data, schemaVersion: SCHEMA_VERSION });
          return { ok: true, message: 'Backup restored successfully. All records reloaded.' };
        } catch {
          return { ok: false, message: 'Could not parse JSON backup file.' };
        }
      },

      resetDemoData: () => {
        const seed = createSeedState();
        document.documentElement.classList.remove('dark');
        set({ ...seed });
      },
    }),
    {
      name: 'leo-packtrack-store-v1',
      version: SCHEMA_VERSION,
    }
  )
);
