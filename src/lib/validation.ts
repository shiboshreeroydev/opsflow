import { z } from "zod";
import { ApiKeyScope, InventoryUnit, MembershipRole } from "@prisma/client";

/** Shared primitives. */
export const currencySchema = z.string().length(3).toUpperCase();
export const moneySchema = z.number().positive().max(999999999999999);
export const cuidSchema = z.string().cuid();
export const idempotencyKeySchema = z.string().min(8).max(128);

/** Vendor create/update payload. */
export const vendorSchema = z.object({
  name: z.string().min(1).max(200),
  contactName: z.string().max(200).optional(),
  contactEmail: z.string().email().optional(),
  phone: z.string().max(50).optional(),
  portalUrl: z.string().url().optional(),
  apiUrl: z.string().url().optional(),
  paymentTerms: z.string().max(500).optional(),
  currency: currencySchema.default("USD"),
  trustScore: z.number().int().min(0).max(100).default(50),
});

/** Inventory item create/update payload. */
export const inventoryItemSchema = z.object({
  sku: z.string().min(1).max(100),
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  currentStock: z.number().int().min(0),
  reorderThreshold: z.number().int().min(0),
  unit: z.nativeEnum(InventoryUnit).default(InventoryUnit.EACH),
  preferredVendorId: cuidSchema.optional().nullable(),
  unitPrice: moneySchema,
  currency: currencySchema.default("USD"),
});

/** A single line on a purchase-order draft. */
export const purchaseOrderLineSchema = z.object({
  inventoryItemId: cuidSchema,
  quantity: z.number().int().positive(),
  unitPrice: moneySchema,
  vendorQuoteId: cuidSchema.optional().nullable(),
});

/** POST /purchase-orders/draft payload. */
export const purchaseOrderDraftSchema = z.object({
  vendorId: cuidSchema,
  currency: currencySchema.default("USD"),
  notes: z.string().max(2000).optional(),
  idempotencyKey: idempotencyKeySchema,
  lineItems: z.array(purchaseOrderLineSchema).min(1).max(100),
});

/** POST /quotes/compare payload. */
export const quoteCompareSchema = z.object({
  inventoryItemId: cuidSchema,
  quantity: z.number().int().positive(),
  quotes: z
    .array(
      z.object({
        vendorId: cuidSchema,
        unitPrice: moneySchema,
        shippingCost: z.number().min(0).default(0),
        taxCost: z.number().min(0).default(0),
        currency: currencySchema.default("USD"),
        validUntil: z.string().datetime().optional(),
      }),
    )
    .min(1)
    .max(50),
});

/** POST /purchase-orders/{id}/execute payload. */
export const purchaseOrderExecuteSchema = z.object({
  approvalToken: z.string().min(1),
  agentSessionId: z.string().min(1).max(128),
});

/** API key creation payload (admin only). */
export const apiKeyCreateSchema = z.object({
  name: z.string().min(1).max(100),
  scopes: z.array(z.nativeEnum(ApiKeyScope)).min(1),
  expiresAt: z.string().datetime().optional(),
});

/** Workspace membership role assignment. */
export const membershipRoleSchema = z.object({
  role: z.nativeEnum(MembershipRole),
});

/** Workspace creation payload. */
export const workspaceCreateSchema = z.object({
  name: z.string().min(1).max(200),
  slug: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9-]+$/, "Slug may only contain lowercase letters, numbers and hyphens"),
});

export type VendorInput = z.infer<typeof vendorSchema>;
export type InventoryItemInput = z.infer<typeof inventoryItemSchema>;
export type PurchaseOrderDraftInput = z.infer<typeof purchaseOrderDraftSchema>;
export type QuoteCompareInput = z.infer<typeof quoteCompareSchema>;
export type PurchaseOrderExecuteInput = z.infer<typeof purchaseOrderExecuteSchema>;
export type ApiKeyCreateInput = z.infer<typeof apiKeyCreateSchema>;
