import { roundCurrency } from './utils';
import type {
  DispatchRecord,
  MaterialItem,
  PackagingOrder,
  PackTrackState,
  PaymentEntry,
  ProductionJob,
} from '../types/models';

export interface FinancialBreakdown {
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  totalPayable: number;
}

/**
 * Computes line subtotal (qty * rate + setup charge), discount, tax and payable in INR.
 */
export function calculateOrderFinancials(
  quantity: number,
  unitCost: number,
  setupCharge: number,
  discountPercent: number,
  taxPercent: number
): FinancialBreakdown {
  const safeQty = Math.max(0, quantity);
  const safeRate = Math.max(0, unitCost);
  const safeSetup = Math.max(0, setupCharge);
  const safeDisc = Math.min(100, Math.max(0, discountPercent));
  const safeTax = Math.min(100, Math.max(0, taxPercent));

  const subtotal = roundCurrency(safeQty * safeRate + safeSetup);
  const discountAmount = roundCurrency((subtotal * safeDisc) / 100);
  const taxableAmount = roundCurrency(subtotal - discountAmount);
  const taxAmount = roundCurrency((taxableAmount * safeTax) / 100);
  const totalPayable = roundCurrency(taxableAmount + taxAmount);

  return {
    subtotal,
    discountAmount,
    taxableAmount,
    taxAmount,
    totalPayable,
  };
}

export function getOrderTotal(order: PackagingOrder): FinancialBreakdown {
  return calculateOrderFinancials(
    order.quantity,
    order.unitCost,
    order.setupCharge,
    order.discountPercent,
    order.taxPercent
  );
}

export function getDispatchFinancials(dispatch: DispatchRecord): FinancialBreakdown {
  return calculateOrderFinancials(
    dispatch.acceptedUnits,
    dispatch.unitRate,
    dispatch.setupChargeShare,
    dispatch.discountPercent,
    dispatch.taxPercent
  );
}

export function getDispatchPaidAmount(dispatchId: string, payments: PaymentEntry[]): number {
  const sum = payments
    .filter((p) => p.dispatchId === dispatchId)
    .reduce((acc, p) => acc + p.amount, 0);
  return roundCurrency(sum);
}

export function getDispatchOutstanding(dispatch: DispatchRecord, payments: PaymentEntry[]): number {
  if (dispatch.invoiceStatus === 'Void' || dispatch.status === 'Cancelled') return 0;
  const total = getDispatchFinancials(dispatch).totalPayable;
  const paid = getDispatchPaidAmount(dispatch.id, payments);
  return roundCurrency(Math.max(0, total - paid));
}

export function getMaterialAvailable(material: MaterialItem): number {
  return Math.max(0, roundCurrency(material.quantity - material.reserved));
}

/**
 * Total accepted output ready for dispatch for a given order:
 * Uses the Packing stage if completed/recorded; otherwise the minimum accepted across completed stages
 * or total accepted from the final recorded operation.
 */
export function getOrderAcceptedOutput(orderId: string, jobs: ProductionJob[]): number {
  const activeJobs = jobs.filter(
    (j) => j.orderId === orderId && !j.archived && j.stage !== 'Cancelled'
  );
  if (activeJobs.length === 0) return 0;
  const packingJobs = activeJobs.filter((j) => j.operation === 'Packing');
  if (packingJobs.length > 0) {
    return packingJobs.reduce((acc, j) => acc + j.accepted, 0);
  }
  const assemblyJobs = activeJobs.filter((j) => j.operation === 'Assembly & Gluing');
  if (assemblyJobs.length > 0) {
    return assemblyJobs.reduce((acc, j) => acc + j.accepted, 0);
  }
  return Math.max(...activeJobs.map((j) => j.accepted), 0);
}

export function getOrderDispatchedUnits(
  orderId: string,
  dispatches: DispatchRecord[],
  excludeDispatchId?: string
): number {
  return dispatches
    .filter(
      (d) =>
        d.orderId === orderId &&
        !d.archived &&
        d.status !== 'Cancelled' &&
        d.invoiceStatus !== 'Void' &&
        d.id !== excludeDispatchId
    )
    .reduce((acc, d) => acc + d.acceptedUnits, 0);
}

export function getOrderAvailableToDispatch(
  orderId: string,
  jobs: ProductionJob[],
  dispatches: DispatchRecord[],
  excludeDispatchId?: string
): number {
  const accepted = getOrderAcceptedOutput(orderId, jobs);
  const shipped = getOrderDispatchedUnits(orderId, dispatches, excludeDispatchId);
  return Math.max(0, accepted - shipped);
}

export interface DashboardKPIs {
  ordersDueCount: number;
  ordersOverdueCount: number;
  ordersDueValue: number;
  artworkPendingCount: number;
  artworkApprovedCount: number;
  artworkApprovalRate: number;
  machineUtilisationPercent: number;
  activeMachinesCount: number;
  totalMachinesCount: number;
  materialWasteQty: number;
  materialWastePercent: number;
  dispatchedUnits: number;
  dispatchedValue: number;
  totalOutstanding: number;
  lowStockCount: number;
}

export function computeDashboardKPIs(
  state: PackTrackState,
  branchId = 'ALL',
  fromDate = '',
  toDate = ''
): DashboardKPIs {
  const branchMatch = (b: string) => branchId === 'ALL' || b === branchId;
  const dateMatch = (iso: string) => {
    const d = iso.slice(0, 10);
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  const today = new Date().toISOString().slice(0, 10);

  const orders = state.orders.filter(
    (o) => !o.archived && o.status !== 'Cancelled' && branchMatch(o.branchId)
  );
  const openOrders = orders.filter((o) => o.status !== 'Dispatched' && (!fromDate && !toDate ? true : dateMatch(o.dueDate)));
  const overdueOrders = openOrders.filter((o) => o.dueDate < today);
  const ordersDueValue = roundCurrency(
    openOrders.reduce((sum, o) => sum + getOrderTotal(o).totalPayable, 0)
  );

  const artworks = state.artworks.filter(
    (a) => !a.archived && branchMatch(a.branchId) && (!fromDate && !toDate ? true : dateMatch(a.updatedAt))
  );
  const artworkApprovedCount = artworks.filter(
    (a) => a.status === 'Approved' || a.status === 'Locked'
  ).length;
  const artworkPendingCount = artworks.filter(
    (a) => a.status === 'Draft' || a.status === 'In Review' || a.status === 'Changes Requested'
  ).length;
  const artworkApprovalRate =
    artworks.length > 0 ? Math.round((artworkApprovedCount / artworks.length) * 100) : 0;

  const machines = state.machines.filter((m) => branchMatch(m.branchId));
  const jobs = state.productionJobs.filter(
    (j) =>
      !j.archived &&
      j.stage !== 'Cancelled' &&
      branchMatch(j.branchId) &&
      (!fromDate && !toDate ? true : dateMatch(j.scheduledDate))
  );
  const totalCapacity = machines.reduce((s, m) => s + m.capacityPerShift, 0);
  const totalActual = jobs.reduce((s, j) => s + j.quantityActual, 0);
  const machineUtilisationPercent =
    totalCapacity > 0
      ? Math.min(100, Math.round((totalActual / (totalCapacity * Math.max(1, 2))) * 100))
      : 0;
  const activeMachinesCount = new Set(
    jobs.filter((j) => j.stage === 'Running' || j.stage === 'Setup').map((j) => j.machineId)
  ).size;

  const movements = state.stockMovements.filter((m) => {
    const mat = state.materials.find((x) => x.id === m.materialId);
    return (
      (!mat || branchMatch(mat.branchId)) &&
      (!fromDate && !toDate ? true : dateMatch(m.timestamp))
    );
  });
  const wasteMovements = movements.filter((m) => m.type === 'Waste');
  const issueMovements = movements.filter((m) => m.type === 'Issue');
  const prodRejected = jobs.reduce((s, j) => s + j.rejected, 0);
  const prodActual = jobs.reduce((s, j) => s + j.quantityActual, 0);
  const wasteFromStock = wasteMovements.reduce((s, m) => s + m.quantity, 0);
  const issuedFromStock = issueMovements.reduce((s, m) => s + m.quantity, 0);
  const materialWasteQty = wasteFromStock + prodRejected;
  const denominator = Math.max(1, issuedFromStock + prodActual);
  const materialWastePercent = roundCurrency((materialWasteQty / denominator) * 100);

  const dispatches = state.dispatches.filter(
    (d) =>
      !d.archived &&
      d.status !== 'Cancelled' &&
      d.invoiceStatus !== 'Void' &&
      branchMatch(d.branchId) &&
      (!fromDate && !toDate ? true : dateMatch(d.deliveryDate))
  );
  const dispatchedUnits = dispatches.reduce((s, d) => s + d.acceptedUnits, 0);
  const dispatchedValue = roundCurrency(
    dispatches.reduce((s, d) => s + getDispatchFinancials(d).totalPayable, 0)
  );
  const totalOutstanding = roundCurrency(
    dispatches.reduce((s, d) => s + getDispatchOutstanding(d, state.payments), 0)
  );

  const lowStockCount = state.materials.filter(
    (m) =>
      !m.archived &&
      branchMatch(m.branchId) &&
      getMaterialAvailable(m) <= m.reorder * state.settings.lowStockAlertMultiplier
  ).length;

  return {
    ordersDueCount: openOrders.length,
    ordersOverdueCount: overdueOrders.length,
    ordersDueValue,
    artworkPendingCount,
    artworkApprovedCount,
    artworkApprovalRate,
    machineUtilisationPercent,
    activeMachinesCount,
    totalMachinesCount: machines.length,
    materialWasteQty,
    materialWastePercent,
    dispatchedUnits,
    dispatchedValue,
    totalOutstanding,
    lowStockCount,
  };
}
