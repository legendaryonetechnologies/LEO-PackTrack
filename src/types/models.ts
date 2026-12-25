export const SCHEMA_VERSION = 1;

export type UserRole =
  | 'factory_manager'
  | 'estimator'
  | 'artwork_designer'
  | 'machine_supervisor'
  | 'storekeeper';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'approve'
  | 'archive'
  | 'export';

export type ModuleKey =
  | 'dashboard'
  | 'products'
  | 'orders'
  | 'artwork'
  | 'materials'
  | 'production'
  | 'dispatch'
  | 'reports'
  | 'settings';

export type ProductStatus = 'Draft' | 'Active' | 'Revision Needed' | 'Archived';

export type OrderStatus =
  | 'Estimate'
  | 'Quoted'
  | 'Approved'
  | 'In Artwork'
  | 'Material Allocated'
  | 'In Production'
  | 'QC Passed'
  | 'Partially Dispatched'
  | 'Dispatched'
  | 'Cancelled'
  | 'Archived';

export type ArtworkStatus =
  | 'Draft'
  | 'In Review'
  | 'Changes Requested'
  | 'Approved'
  | 'Locked'
  | 'Archived';

export type DesignCheckStatus = 'Pending' | 'Passed' | 'Issues Found';

export type MaterialStatus = 'In Stock' | 'Low Stock' | 'Out of Stock' | 'Quarantine' | 'Archived';

export type MovementType =
  | 'Receipt'
  | 'Reserve'
  | 'Release'
  | 'Issue'
  | 'Return'
  | 'Waste'
  | 'Adjustment';

export type ProductionOperation =
  | 'Printing'
  | 'Die-Cutting'
  | 'Lamination'
  | 'Assembly & Gluing'
  | 'Packing';

export type ProductionStatus =
  | 'Queued'
  | 'Setup'
  | 'Running'
  | 'On Hold'
  | 'Completed'
  | 'Rework'
  | 'Cancelled'
  | 'Archived';

export type DispatchStatus =
  | 'Draft'
  | 'Packed'
  | 'Dispatched'
  | 'Delivered'
  | 'Cancelled'
  | 'Archived';

export type InvoiceStatus = 'Draft' | 'Posted' | 'Void';

export type PaymentStatus = 'Unpaid' | 'Partially Paid' | 'Paid' | 'Refunded';

export type PaymentMode = 'NEFT/RTGS' | 'UPI' | 'Cheque' | 'Cash' | 'Card';

export interface Branch {
  id: string;
  code: string;
  name: string;
  city: string;
  state: string;
  address: string;
  phone: string;
  gstDemo: string;
  active: boolean;
}

export interface StaffMember {
  id: string;
  name: string;
  role: UserRole;
  designation: string;
  branchId: string;
  email: string;
  phone: string;
  shift: 'General' | 'Morning' | 'Evening' | 'Night';
  active: boolean;
}

export interface MachineAsset {
  id: string;
  code: string;
  name: string;
  operation: ProductionOperation;
  branchId: string;
  capacityPerShift: number;
  status: 'Operational' | 'Maintenance' | 'Idle';
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  contactPerson: string;
  city: string;
  state: string;
  phone: string;
  email: string;
  gstDemo: string;
  paymentTermsDays: number;
  active: boolean;
}

export interface PackagingProduct {
  id: string;
  refId: string;
  branchId: string;
  productStyle: string;
  category: 'Corrugated Box' | 'Mono Carton' | 'Rigid Box' | 'Flexible Pouch' | 'Label & Sleeve' | 'Mailers';
  dimensions: string;
  boardFilmGrade: string;
  finish: string;
  printSides: 'Unprinted' | '1-Side CMYK' | '2-Side CMYK' | '1-Side Spot + Pantone' | '2-Side Spot + Pantone';
  dieId: string;
  unitPrice: number;
  version: string;
  status: ProductStatus;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface SpecSnapshot {
  productStyle: string;
  dimensions: string;
  boardFilmGrade: string;
  finish: string;
  printSides: string;
  dieId: string;
  version: string;
  unitPrice: number;
}

export interface PackagingOrder {
  id: string;
  refId: string;
  branchId: string;
  clientId: string;
  clientName: string;
  productId: string;
  specVersion: string;
  specSnapshot: SpecSnapshot;
  quantity: number;
  materialEstimate: number;
  setupCharge: number;
  unitCost: number;
  discountPercent: number;
  taxPercent: number;
  dueDate: string;
  status: OrderStatus;
  approvedAt?: string;
  approvedBy?: string;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  assignedEstimator: string;
}

export interface ArtworkRecord {
  id: string;
  refId: string;
  branchId: string;
  orderId: string;
  version: string;
  localFilePreviewNote: string;
  localFileName?: string;
  localFileDataUrl?: string;
  localFileType?: string;
  designCheck: DesignCheckStatus;
  bleedSpec: string;
  colorProfile: string;
  clientFeedback: number; // number of feedback rounds / score
  feedbackNotes: string;
  approval: 'Pending' | 'Approved' | 'Rejected';
  locked: boolean;
  status: ArtworkStatus;
  designerName: string;
  approvedBy?: string;
  approvedAt?: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialItem {
  id: string;
  refId: string;
  branchId: string;
  materialSku: string;
  name: string;
  category: 'Kraft Board' | 'Duplex Board' | 'FBB Board' | 'BOPP Film' | 'Ink & Coating' | 'Adhesive & Tape';
  rollSheetLot: string;
  dimensions: string;
  quantity: number; // total on-hand physical quantity
  unit: 'Sheets' | 'Rolls' | 'Kg' | 'Litres' | 'Boxes';
  reserved: number;
  reorder: number;
  unitCost: number;
  supplier: string;
  status: MaterialStatus;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  refId: string;
  materialId: string;
  orderId?: string;
  type: MovementType;
  quantity: number; // positive magnitude; direction inferred by type
  signedDelta: number; // net effect on physical on-hand stock
  reservedDelta: number; // net effect on reserved quantity
  reason: string;
  performedBy: string;
  timestamp: string;
}

export interface ProductionJob {
  id: string;
  refId: string;
  branchId: string;
  orderId: string;
  operation: ProductionOperation;
  machineId: string;
  machineName: string;
  quantityPlanned: number;
  quantityActual: number;
  accepted: number;
  rejected: number;
  held: number;
  rework: number;
  stage: ProductionStatus;
  inspector: string;
  operator: string;
  scheduledDate: string;
  shift: 'Morning' | 'Evening' | 'Night';
  qcNotes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentEntry {
  id: string;
  refId: string;
  dispatchId: string;
  amount: number; // negative for refunds
  mode: PaymentMode;
  referenceNote: string;
  type: 'Payment' | 'Refund';
  date: string;
  recordedBy: string;
}

export interface DispatchRecord {
  id: string;
  refId: string;
  branchId: string;
  orderId: string;
  customerId: string;
  customerName: string;
  cartonCount: number;
  acceptedUnits: number; // units shipped in this dispatch (<= available accepted)
  unitRate: number;
  setupChargeShare: number;
  discountPercent: number;
  taxPercent: number;
  invoiceNumber: string;
  invoiceStatus: InvoiceStatus;
  deliveryDate: string;
  vehicleNote: string;
  paymentStatus: PaymentStatus;
  status: DispatchStatus;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: UserRole;
  module: ModuleKey;
  entityRef: string;
  action: string;
  detail: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  module: ModuleKey;
  link?: string;
  read: boolean;
  timestamp: string;
}

export interface BusinessSettings {
  companyName: string;
  productName: string;
  tagline: string;
  website: string;
  email: string;
  phone: string;
  address: string;
  gstDemo: string;
  currency: 'INR';
  dateFormat: 'DD/MM/YYYY' | 'DD MMM YYYY' | 'YYYY-MM-DD';
  defaultTaxPercent: number;
  defaultDiscountLimit: number;
  lowStockAlertMultiplier: number;
  operatingHours: string;
  workingDays: string[];
  holidays: Array<{ date: string; name: string }>;
  refPrefixes: {
    product: string;
    order: string;
    artwork: string;
    material: string;
    movement: string;
    production: string;
    dispatch: string;
    invoice: string;
    payment: string;
  };
  theme: 'light' | 'dark';
  language: 'en-IN';
  notificationsEnabled: boolean;
  demoBannerDismissed: boolean;
  permissionsMatrix: Record<UserRole, Partial<Record<ModuleKey, PermissionAction[]>>>;
}

export interface PackTrackState {
  schemaVersion: number;
  activeRole: UserRole;
  activeBranchId: string; // 'ALL' or branch id
  branches: Branch[];
  staff: StaffMember[];
  machines: MachineAsset[];
  customers: Customer[];
  products: PackagingProduct[];
  orders: PackagingOrder[];
  artworks: ArtworkRecord[];
  materials: MaterialItem[];
  stockMovements: StockMovement[];
  productionJobs: ProductionJob[];
  dispatches: DispatchRecord[];
  payments: PaymentEntry[];
  activityLog: ActivityLogEntry[];
  notifications: NotificationItem[];
  settings: BusinessSettings;
  counters: Record<keyof BusinessSettings['refPrefixes'], number>;
}

export const ROLE_META: Record<UserRole, { label: string; short: string; description: string }> = {
  factory_manager: {
    label: 'Factory Manager (Admin)',
    short: 'Manager',
    description: 'Full access to approvals, dispatch, reports, settings, and demo controls.',
  },
  estimator: {
    label: 'Estimator',
    short: 'Estimator',
    description: 'Manages packaging specs, quotes, cost estimates, and client orders.',
  },
  artwork_designer: {
    label: 'Artwork Designer',
    short: 'Designer',
    description: 'Uploads dielines, records design checks, manages feedback and version locks.',
  },
  machine_supervisor: {
    label: 'Machine Supervisor',
    short: 'Supervisor',
    description: 'Runs print/cut/assembly queue, logs actual output, rejects, held & rework.',
  },
  storekeeper: {
    label: 'Storekeeper',
    short: 'Storekeeper',
    description: 'Handles sheet/roll lots, stock reservations, issues, returns, waste, and dispatches.',
  },
};

export const BOARD_FILM_GRADES = [
  '3-Ply Kraft E-Flute (150/120/150 GSM)',
  '3-Ply Kraft B-Flute (180/140/180 GSM)',
  '5-Ply Kraft BC-Flute (180/150/180/150/180 GSM)',
  '7-Ply Heavy Duty Export Kraft',
  '300 GSM Duplex Greyback',
  '350 GSM Ivory / FBB Board',
  '400 GSM Art Card',
  '120 GSM Unbleached Kraft Paper',
  '75 Micron Matte BOPP Laminate Film',
  '90 Micron Barrier PET/PE Film',
] as const;

export const PACKAGING_FINISHES = [
  'Matte Aqueous Coating',
  'Gloss Lamination',
  'Soft-Touch Matte + Spot UV',
  'Unbleached Natural Kraft',
  'Metallic Foil Stamp + Emboss',
  'Water-Resistant Varnish',
  'Thermal Gloss Laminate',
] as const;
