import { describe, expect, it, beforeEach } from 'vitest';
import {
  calculateOrderFinancials,
  computeDashboardKPIs,
  getDispatchFinancials,
  getDispatchOutstanding,
  getMaterialAvailable,
  getOrderAvailableToDispatch,
} from './calculations';
import { createSeedState } from '../data/seed';
import { usePackTrackStore } from '../store/usePackTrackStore';

describe('LEO PackTrack Calculations', () => {
  it('calculates INR order financials accurately (worked test case)', () => {
    // 1000 units * ₹20 + ₹5000 setup = ₹25,000 subtotal
    // 10% discount = ₹2,500 => ₹22,500 taxable
    // 18% demo tax = ₹4,050 => ₹26,550 payable
    const result = calculateOrderFinancials(1000, 20, 5000, 10, 18);
    expect(result.subtotal).toBe(25000);
    expect(result.discountAmount).toBe(2500);
    expect(result.taxableAmount).toBe(22500);
    expect(result.taxAmount).toBe(4050);
    expect(result.totalPayable).toBe(26550);
  });

  it('computes material available stock cleanly without negative values', () => {
    const seed = createSeedState();
    const mat = seed.materials[0]; // 4800 on hand, 1400 reserved
    expect(getMaterialAvailable(mat)).toBe(3400);
  });

  it('computes dashboard KPIs strictly from store records', () => {
    const seed = createSeedState();
    const kpis = computeDashboardKPIs(seed, 'ALL');
    expect(kpis.ordersDueCount).toBeGreaterThan(0);
    expect(kpis.artworkApprovalRate).toBeGreaterThanOrEqual(0);
    expect(kpis.artworkApprovalRate).toBeLessThanOrEqual(100);
    expect(kpis.dispatchedUnits).toBeGreaterThan(0);
  });
});

describe('LEO PackTrack End-to-End Store Workflow', () => {
  beforeEach(() => {
    usePackTrackStore.getState().resetDemoData();
  });

  it('completes spec -> order -> artwork lock -> stock -> QC -> partial dispatch -> payment reconciliation', () => {
    const store = usePackTrackStore.getState();

    // 1. Create a new order estimate
    const orderRes = store.addOrder({
      branchId: 'br_chn',
      clientId: 'cu_01',
      productId: 'pr_01',
      quantity: 1000,
      materialEstimate: 5000,
      setupCharge: 2000,
      unitCost: 10,
      discountPercent: 0,
      taxPercent: 18,
      dueDate: '2027-01-15',
      assignedEstimator: 'Priya Venkatesh',
    });
    expect(orderRes.ok).toBe(true);
    const orderId = orderRes.id!;

    // 2. Approve order & lock artwork
    expect(store.transitionOrderStatus(orderId, 'Approved').ok).toBe(true);
    const artRes = store.addArtwork({
      branchId: 'br_chn',
      orderId,
      version: 'v1.0',
      localFilePreviewNote: 'test-dieline-v1.0.pdf',
      designCheck: 'Passed',
      bleedSpec: '3 mm',
      colorProfile: 'CMYK',
      clientFeedback: 0,
      feedbackNotes: '',
      approval: 'Pending',
      designerName: 'Arvind Narayanan',
    });
    expect(artRes.ok).toBe(true);
    expect(store.approveAndLockArtwork(artRes.id!).ok).toBe(true);

    // Locked artwork rejects edits
    expect(store.updateArtwork(artRes.id!, { feedbackNotes: 'should fail' }).ok).toBe(false);

    // 3. Reserve stock and prevent over-reservation
    const overReserve = store.recordStockMovement({
      materialId: 'mat_01',
      orderId,
      type: 'Reserve',
      quantity: 999999,
      reason: 'Impossible reserve',
    });
    expect(overReserve.ok).toBe(false);

    const validReserve = store.recordStockMovement({
      materialId: 'mat_01',
      orderId,
      type: 'Reserve',
      quantity: 100,
      reason: 'Allocate sheets for test order',
    });
    expect(validReserve.ok).toBe(true);

    // 4. Production job with separate accepted/rejected/held/rework
    const invalidProd = store.addProductionJob({
      branchId: 'br_chn',
      orderId,
      operation: 'Packing',
      machineId: 'mc_06',
      quantityPlanned: 1000,
      quantityActual: 500,
      accepted: 450,
      rejected: 100, // 450+100 > 500 should fail
      held: 0,
      rework: 0,
      stage: 'Running',
      inspector: 'Deepa B',
      operator: 'Suresh P',
      scheduledDate: '2026-12-26',
      shift: 'Morning',
      qcNotes: '',
    });
    expect(invalidProd.ok).toBe(false);

    const validProd = store.addProductionJob({
      branchId: 'br_chn',
      orderId,
      operation: 'Packing',
      machineId: 'mc_06',
      quantityPlanned: 1000,
      quantityActual: 600,
      accepted: 550,
      rejected: 30,
      held: 15,
      rework: 5,
      stage: 'Completed',
      inspector: 'Deepa B',
      operator: 'Suresh P',
      scheduledDate: '2026-12-26',
      shift: 'Morning',
      qcNotes: 'Accepted 550 units ready for dispatch',
    });
    expect(validProd.ok).toBe(true);

    // 5. Enforce dispatch accepted quantity only
    const overDispatch = store.addDispatch({
      branchId: 'br_chn',
      orderId,
      cartonCount: 10,
      acceptedUnits: 600, // only 550 accepted!
      deliveryDate: '2026-12-27',
      vehicleNote: 'TN-01-TEST',
    });
    expect(overDispatch.ok).toBe(false);

    const partialDispatch = store.addDispatch({
      branchId: 'br_chn',
      orderId,
      cartonCount: 5,
      acceptedUnits: 400,
      deliveryDate: '2026-12-27',
      vehicleNote: 'TN-01-TEST',
    });
    expect(partialDispatch.ok).toBe(true);
    const dspId = partialDispatch.id!;

    // Remaining available to dispatch must be 550 - 400 = 150
    const afterState = usePackTrackStore.getState();
    expect(getOrderAvailableToDispatch(orderId, afterState.productionJobs, afterState.dispatches)).toBe(150);

    // 6. Post invoice & record partial simulated payment
    expect(store.postInvoice(dspId).ok).toBe(true);
    const dsp = usePackTrackStore.getState().dispatches.find((d) => d.id === dspId)!;
    const total = getDispatchFinancials(dsp).totalPayable; // (400*10 + 2000) * 1.18 = 7080
    expect(total).toBe(7080);

    expect(
      store.recordPayment({
        dispatchId: dspId,
        amount: 3000,
        mode: 'UPI',
        referenceNote: 'TEST-UPI',
        type: 'Payment',
        date: '2026-12-27',
      }).ok
    ).toBe(true);

    const updatedDsp = usePackTrackStore.getState().dispatches.find((d) => d.id === dspId)!;
    expect(updatedDsp.paymentStatus).toBe('Partially Paid');
    expect(getDispatchOutstanding(updatedDsp, usePackTrackStore.getState().payments)).toBe(4080);

    // Void blocked while payment exists
    expect(store.voidInvoice(dspId, 'Attempt void').ok).toBe(false);
  });
});
