import { ApprovalStatus } from "@prisma/client";
import { prisma } from "./prisma";
import { env } from "./env";
import { hmacSign, randomToken, sha256Hex, safeEqualHex } from "./crypto";
import { approvalInvalid, notFound } from "./errors";
import { logger } from "./logger";

/** Approval tokens live 15 minutes and are single-use. */
export const APPROVAL_TOKEN_TTL_MS = 15 * 60 * 1000;

export interface CreatedApprovalToken {
  id: string;
  /** Signed token to send to the approver — `id.signature`. */
  token: string;
  expiresAt: Date;
}

/**
 * Create a single-use approval token for a purchase order. The stored
 * value is a SHA-256 hash of the signed token; the plaintext token is
 * returned once so it can be delivered to the approver.
 */
export async function createApprovalToken(purchaseOrderId: string): Promise<CreatedApprovalToken> {
  const po = await prisma.purchaseOrder.findUnique({ where: { id: purchaseOrderId } });
  if (!po) throw notFound("Purchase order");

  const secret = randomToken(32);
  const expiresAt = new Date(Date.now() + APPROVAL_TOKEN_TTL_MS);
  const payload = `${purchaseOrderId}.${secret}.${expiresAt.getTime()}`;
  const signature = hmacSign(env.AUTH_SECRET, payload);
  const token = `${purchaseOrderId}.${secret}.${expiresAt.getTime()}.${signature}`;

  const record = await prisma.approvalToken.create({
    data: {
      purchaseOrderId,
      tokenHash: sha256Hex(token),
      status: ApprovalStatus.PENDING,
      expiresAt,
    },
  });
  logger.info({ approvalTokenId: record.id, purchaseOrderId }, "Approval token created");
  return { id: record.id, token, expiresAt };
}

/**
 * Verify and atomically consume a single-use approval token. Throws
 * 403 (APPROVAL_INVALID) on any failure: unknown, expired, already
 * consumed, or bad signature. Consumption happens inside a transaction
 * so a token can never be spent twice, even under concurrency.
 */
export async function verifyApprovalToken(token: string, approvedById: string) {
  const parts = token.split(".");
  if (parts.length !== 4) throw approvalInvalid("Malformed approval token");
  const [purchaseOrderId, secret, expiresAtMs, signature] = parts as [string, string, string, string];

  const expiresAt = new Date(Number(expiresAtMs));
  if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() < Date.now()) {
    throw approvalInvalid("Approval token has expired");
  }
  const payload = `${purchaseOrderId}.${secret}.${expiresAtMs}`;
  if (!safeEqualHex(hmacSign(env.AUTH_SECRET, payload), signature)) {
    throw approvalInvalid("Approval token signature is invalid");
  }

  const hash = sha256Hex(token);
  const consumed = await prisma.$transaction(async (tx) => {
    const record = await tx.approvalToken.findUnique({ where: { tokenHash: hash } });
    if (!record) throw approvalInvalid("Approval token not found");
    if (record.status !== ApprovalStatus.PENDING) {
      throw approvalInvalid(`Approval token already ${record.status.toLowerCase()}`);
    }
    if (record.expiresAt.getTime() < Date.now()) {
      await tx.approvalToken.update({
        where: { id: record.id },
        data: { status: ApprovalStatus.EXPIRED },
      });
      throw approvalInvalid("Approval token has expired");
    }
    return tx.approvalToken.update({
      where: { id: record.id },
      data: { status: ApprovalStatus.CONSUMED, consumedAt: new Date(), approvedById },
    });
  });

  logger.info({ approvalTokenId: consumed.id, purchaseOrderId }, "Approval token consumed");
  return consumed;
}
