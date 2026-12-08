import { ApiKeyScope } from "@prisma/client";
import { prisma } from "./prisma";
import { generateApiKey, safeEqualHex, sha256Hex } from "./crypto";
import { forbidden, notFound, unauthenticated } from "./errors";
import { logger } from "./logger";

export interface ValidatedApiKey {
  id: string;
  workspaceId: string;
  scopes: ApiKeyScope[];
  name: string;
}

export interface CreatedApiKey {
  id: string;
  name: string;
  /** Plaintext key — shown exactly ONCE. It is never stored or logged. */
  plaintext: string;
  keyPrefix: string;
  scopes: ApiKeyScope[];
  expiresAt: Date | null;
}

/**
 * Create a scoped API key. Only the SHA-256 hash is stored; the
 * plaintext is returned once to the caller and must be shown to the
 * admin immediately — it can never be retrieved again.
 */
export async function createApiKey(input: {
  workspaceId: string;
  createdById: string;
  name: string;
  scopes: ApiKeyScope[];
  expiresAt?: Date | null;
}): Promise<CreatedApiKey> {
  const { plaintext, hash, prefix } = generateApiKey();
  const record = await prisma.apiKey.create({
    data: {
      workspaceId: input.workspaceId,
      createdById: input.createdById,
      name: input.name,
      keyHash: hash,
      keyPrefix: prefix,
      scopes: input.scopes,
      expiresAt: input.expiresAt ?? null,
    },
  });
  logger.info({ apiKeyId: record.id, workspaceId: input.workspaceId }, "API key created");
  return {
    id: record.id,
    name: record.name,
    plaintext,
    keyPrefix: record.keyPrefix,
    scopes: record.scopes,
    expiresAt: record.expiresAt,
  };
}

/**
 * Validate a presented `opsf_...` key: hash lookup, then revoked/expired
 * checks, then update lastUsedAt. Returns the workspace and scopes the
 * key is entitled to (least privilege).
 */
export async function validateApiKey(plaintext: string): Promise<ValidatedApiKey> {
  if (!plaintext.startsWith("opsf_")) throw unauthenticated("Invalid API key format");
  const hash = sha256Hex(plaintext);
  const record = await prisma.apiKey.findUnique({ where: { keyHash: hash } });
  if (!record) throw unauthenticated("Invalid API key");
  // Constant-time check guards against hash-collision probing; the DB
  // lookup already matched, this is defence in depth.
  if (!safeEqualHex(record.keyHash, hash)) throw unauthenticated("Invalid API key");
  if (record.revokedAt) throw forbidden("API key has been revoked");
  if (record.expiresAt && record.expiresAt.getTime() < Date.now()) {
    throw forbidden("API key has expired");
  }
  await prisma.apiKey.update({
    where: { id: record.id },
    data: { lastUsedAt: new Date() },
  });
  return { id: record.id, workspaceId: record.workspaceId, scopes: record.scopes, name: record.name };
}

/** True when the key's scopes include every required scope. */
export function hasScope(keyScopes: ApiKeyScope[], required: ApiKeyScope[]): boolean {
  return required.every((scope) => keyScopes.includes(scope));
}

/** Revoke a key (soft delete via revokedAt so audit history stays intact). */
export async function revokeApiKey(workspaceId: string, apiKeyId: string) {
  const record = await prisma.apiKey.findFirst({ where: { id: apiKeyId, workspaceId } });
  if (!record) throw notFound("API key");
  if (record.revokedAt) return record;
  const revoked = await prisma.apiKey.update({
    where: { id: apiKeyId },
    data: { revokedAt: new Date() },
  });
  logger.info({ apiKeyId, workspaceId }, "API key revoked");
  return revoked;
}
