import type { ApiKeyScope, MembershipRole, PurchaseOrderStatus } from "@prisma/client";

export type { ApiKeyScope, MembershipRole, PurchaseOrderStatus };

export type AuditClassification = "READ" | "SENSITIVE_WRITE";
export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED" | "CONSUMED";

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  spendingLimit: string;
  autoApprovalThreshold: string;
}

export interface LowStockItem {
  id: string;
  sku: string;
  name: string;
  currentStock: number;
  reorderThreshold: number;
  unitPrice: string;
  currency: string;
  preferredVendorId: string | null;
  lastPriceAt: string | null;
}

export interface RankedQuote {
  vendorId: string;
  unitPrice: string;
  shippingCost: string;
  taxCost: string;
  landedCost: string;
  currency: string;
  rank: number;
}

export interface ConnectorErrorBody {
  error: {
    code: string;
    message: string;
    details: unknown;
  };
  requestId: string | null;
}
