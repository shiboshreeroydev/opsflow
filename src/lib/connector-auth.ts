import type { NextRequest } from "next/server";
import { ApiKeyScope } from "@prisma/client";
import { auth } from "./auth";
import { validateApiKey, hasScope, type ValidatedApiKey } from "./api-keys";
import { forbidden, unauthenticated } from "./errors";

export type ConnectorPrincipalType = "api_key" | "oauth";

export interface ConnectorPrincipal {
  workspaceId: string;
  scopes: ApiKeyScope[];
  principalType: ConnectorPrincipalType;
  apiKeyId?: string;
  userId?: string;
}

export interface ConnectorAuthOptions {
  /** Scopes the endpoint requires. Empty means "any authenticated connector caller". */
  requiredScopes?: ApiKeyScope[];
  /** Workspace id taken from the route (e.g. a query param) — when set, the caller must belong to it. */
  workspaceId?: string;
}

/**
 * Authenticate a Meta Muse (or any external agent) connector request.
 *
 * Two credential types, least privilege for both:
 *  1. Bearer `opsf_...` API key — scopes are the key's stored scopes.
 *  2. Bearer OAuth JWT (Auth.js session token) — scopes come from the
 *     caller's workspace membership: ADMIN gets all scopes, APPROVER
 *     gets read + draft + execute, VIEWER gets read-only.
 *
 * Throws AppError 401 (missing/invalid credentials) or 403 (insufficient
 * scope or wrong workspace). Never returns a partial principal.
 */
export async function authenticateConnectorRequest(
  req: NextRequest,
  options: ConnectorAuthOptions = {},
): Promise<ConnectorPrincipal> {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) {
    throw unauthenticated("Missing Bearer authorization header");
  }
  const token = header.slice("Bearer ".length).trim();
  if (!token) throw unauthenticated("Empty Bearer token");

  let principal: ConnectorPrincipal;
  if (token.startsWith("opsf_")) {
    const key: ValidatedApiKey = await validateApiKey(token);
    principal = {
      workspaceId: key.workspaceId,
      scopes: key.scopes,
      principalType: "api_key",
      apiKeyId: key.id,
    };
  } else {
    // OAuth path: verify the Auth.js session and derive scopes from membership.
    const session = await auth();
    if (!session?.user?.id) throw unauthenticated("Invalid or expired OAuth token");
    // The workspace is resolved from the caller's membership; without an
    // explicit workspace the token alone cannot scope a request.
    if (!options.workspaceId) {
      throw unauthenticated("OAuth connector requests must specify a workspace");
    }
    const { prisma } = await import("./prisma");
    const membership = await prisma.membership.findUnique({
      where: { userId_workspaceId: { userId: session.user.id, workspaceId: options.workspaceId } },
    });
    if (!membership) throw forbidden("You are not a member of this workspace");
    const scopes = scopesForRole(membership.role);
    principal = {
      workspaceId: options.workspaceId,
      scopes,
      principalType: "oauth",
      userId: session.user.id,
    };
  }

  if (options.workspaceId && principal.workspaceId !== options.workspaceId) {
    throw forbidden("Credential does not belong to the requested workspace");
  }
  if (options.requiredScopes && !hasScope(principal.scopes, options.requiredScopes)) {
    throw forbidden(`Missing required scope(s): ${options.requiredScopes.join(", ")}`);
  }
  return principal;
}

function scopesForRole(role: string): ApiKeyScope[] {
  const read: ApiKeyScope[] = [
    ApiKeyScope.inventory_read,
    ApiKeyScope.quotes_read,
    ApiKeyScope.purchase_orders_read,
  ];
  if (role === "VIEWER") return read;
  if (role === "APPROVER") {
    return [...read, ApiKeyScope.purchase_orders_draft, ApiKeyScope.purchase_orders_execute];
  }
  // ADMIN: every scope.
  return [
    ...read,
    ApiKeyScope.purchase_orders_draft,
    ApiKeyScope.purchase_orders_execute,
  ];
}
