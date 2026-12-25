import { z } from 'zod';

export const productSchema = z.object({
  refId: z.string().trim().min(3, 'Reference ID is required'),
  branchId: z.string().min(1, 'Branch is required'),
  productStyle: z.string().trim().min(2, 'Product style is required'),
  category: z.enum([
    'Corrugated Box',
    'Mono Carton',
    'Rigid Box',
    'Flexible Pouch',
    'Label & Sleeve',
    'Mailers',
  ]),
  dimensions: z.string().trim().min(3, 'Dimensions (L × W × H) are required'),
  boardFilmGrade: z.string().trim().min(2, 'Board or film grade is required'),
  finish: z.string().trim().min(2, 'Finish is required'),
  printSides: z.enum([
    'Unprinted',
    '1-Side CMYK',
    '2-Side CMYK',
    '1-Side Spot + Pantone',
    '2-Side Spot + Pantone',
  ]),
  dieId: z.string().trim().min(2, 'Die ID is required'),
  unitPrice: z.number().finite().min(0, 'Unit price cannot be negative'),
  version: z.string().trim().min(1, 'Version is required'),
  status: z.enum(['Draft', 'Active', 'Revision Needed', 'Archived']),
  notes: z.string().optional().default(''),
});

export const orderSchema = z.object({
  branchId: z.string().min(1, 'Branch is required'),
  clientId: z.string().min(1, 'Client is required'),
  productId: z.string().min(1, 'Packaging product is required'),
  quantity: z.number().int().min(1, 'Quantity must be at least 1'),
  materialEstimate: z.number().finite().min(0, 'Material estimate cannot be negative'),
  setupCharge: z.number().finite().min(0, 'Setup charge cannot be negative'),
  unitCost: z.number().finite().min(0, 'Unit cost cannot be negative'),
  discountPercent: z.number().finite().min(0).max(100, 'Discount must be 0–100%'),
  taxPercent: z.number().finite().min(0).max(100, 'Tax must be 0–100%'),
  dueDate: z.string().min(1, 'Due date is required'),
  assignedEstimator: z.string().trim().min(1, 'Estimator is required'),
  notes: z.string().optional().default(''),
});

export const artworkSchema = z.object({
  branchId: z.string().min(1, 'Branch is required'),
  orderId: z.string().min(1, 'Linked order is required'),
  version: z.string().trim().min(1, 'Version is required'),
  localFilePreviewNote: z.string().trim().min(2, 'Preview note or file reference is required'),
  designCheck: z.enum(['Pending', 'Passed', 'Issues Found']),
  bleedSpec: z.string().trim().min(1, 'Bleed spec is required'),
  colorProfile: z.string().trim().min(1, 'Color profile is required'),
  clientFeedback: z.number().int().min(0, 'Feedback count cannot be negative'),
  feedbackNotes: z.string().optional().default(''),
  approval: z.enum(['Pending', 'Approved', 'Rejected']),
  designerName: z.string().trim().min(1, 'Designer name is required'),
});

export const materialSchema = z.object({
  branchId: z.string().min(1, 'Branch is required'),
  materialSku: z.string().trim().min(2, 'Material SKU is required'),
  name: z.string().trim().min(2, 'Material name is required'),
  category: z.enum([
    'Kraft Board',
    'Duplex Board',
    'FBB Board',
    'BOPP Film',
    'Ink & Coating',
    'Adhesive & Tape',
  ]),
  rollSheetLot: z.string().trim().min(2, 'Roll/sheet lot is required'),
  dimensions: z.string().trim().min(2, 'Dimensions are required'),
  quantity: z.number().finite().min(0, 'Quantity cannot be negative'),
  unit: z.enum(['Sheets', 'Rolls', 'Kg', 'Litres', 'Boxes']),
  reorder: z.number().finite().min(0, 'Reorder level cannot be negative'),
  unitCost: z.number().finite().min(0, 'Unit cost cannot be negative'),
  supplier: z.string().trim().min(2, 'Supplier is required'),
});

export const stockMovementSchema = z.object({
  materialId: z.string().min(1, 'Material is required'),
  orderId: z.string().optional(),
  type: z.enum(['Receipt', 'Reserve', 'Release', 'Issue', 'Return', 'Waste', 'Adjustment']),
  quantity: z.number().finite().positive('Quantity must be greater than zero'),
  reason: z.string().trim().min(3, 'Reason / observation is required'),
});

export const productionSchema = z.object({
  branchId: z.string().min(1, 'Branch is required'),
  orderId: z.string().min(1, 'Linked order is required'),
  operation: z.enum(['Printing', 'Die-Cutting', 'Lamination', 'Assembly & Gluing', 'Packing']),
  machineId: z.string().min(1, 'Machine is required'),
  quantityPlanned: z.number().int().min(1, 'Planned quantity must be at least 1'),
  quantityActual: z.number().int().min(0, 'Actual quantity cannot be negative'),
  accepted: z.number().int().min(0, 'Accepted cannot be negative'),
  rejected: z.number().int().min(0, 'Rejected cannot be negative'),
  held: z.number().int().min(0, 'Held cannot be negative'),
  rework: z.number().int().min(0, 'Rework cannot be negative'),
  stage: z.enum([
    'Queued',
    'Setup',
    'Running',
    'On Hold',
    'Completed',
    'Rework',
    'Cancelled',
  ]),
  inspector: z.string().trim().min(1, 'Inspector is required'),
  operator: z.string().trim().min(1, 'Operator is required'),
  scheduledDate: z.string().min(1, 'Scheduled date is required'),
  shift: z.enum(['Morning', 'Evening', 'Night']),
  qcNotes: z.string().optional().default(''),
});

export const dispatchSchema = z.object({
  branchId: z.string().min(1, 'Branch is required'),
  orderId: z.string().min(1, 'Linked order is required'),
  cartonCount: z.number().int().min(1, 'Carton count must be at least 1'),
  acceptedUnits: z.number().int().min(1, 'Accepted units shipped must be at least 1'),
  deliveryDate: z.string().min(1, 'Delivery date is required'),
  vehicleNote: z.string().trim().min(2, 'Vehicle / transporter note is required'),
  notes: z.string().optional().default(''),
});

export const paymentSchema = z.object({
  dispatchId: z.string().min(1, 'Invoice / dispatch is required'),
  amount: z.number().finite().positive('Amount must be greater than zero'),
  mode: z.enum(['NEFT/RTGS', 'UPI', 'Cheque', 'Cash', 'Card']),
  referenceNote: z.string().trim().min(2, 'Reference note is required'),
  type: z.enum(['Payment', 'Refund']),
  date: z.string().min(1, 'Date is required'),
});

export const backupSchema = z.object({
  schemaVersion: z.number().int().positive(),
  products: z.array(z.any()),
  orders: z.array(z.any()),
  artworks: z.array(z.any()),
  materials: z.array(z.any()),
  stockMovements: z.array(z.any()),
  productionJobs: z.array(z.any()),
  dispatches: z.array(z.any()),
  payments: z.array(z.any()),
  settings: z.object({
    companyName: z.string(),
    productName: z.string(),
  }).passthrough(),
}).passthrough();
