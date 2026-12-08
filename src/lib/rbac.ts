import { MembershipRole } from "@prisma/client";
import { prisma } from "./prisma";
import { forbidden } from "./errors";

/**
 * Role-based access control for workspace resources.
 * Roles: ADMIN (full control) > APPROVER (approve/execute POs) > VIEWER (read-only).
 */

export const ROLE_HIERARCHY: Record<MembershipRole, number> = {
  [MembershipRole.VIEWER]: 1,
  [MembershipRole.APPROVER]: 2,
  [MembershipRole.ADMIN]: 3,
};

export function roleAtLeast(role: MembershipRole, minimum: MembershipRole): boolean {
  return ROLE_HIERARCHY[role] >= ROLE_HIERARCHY[minimum];
}

/** Load a membership or throw 403. Used by API routes that already know the user id. */
export async function assertWorkspaceAccess(workspaceId: string, userId: string) {
  const membership = await prisma.membership.findUnique({
    where: { userId_workspaceId: { userId, workspaceId } },
  });
  if (!membership) throw forbidden("You are not a member of this workspace");
  return membership;
}

/** Require one of the allowed roles for a workspace member. */
export async function requireRole(workspaceId: string, userId: string, allowedRoles: MembershipRole[]) {
  const membership = await assertWorkspaceAccess(workspaceId, userId);
  if (!allowedRoles.includes(membership.role)) {
    throw forbidden(`Requires one of these roles: ${allowedRoles.join(", ")}`);
  }
  return membership;
}

/** Only ADMIN or APPROVER may approve a purchase order. */
export async function canApprove(workspaceId: string, userId: string): Promise<boolean> {
  const membership = await prisma.membership.findUnique({
    where: { userId_workspaceId: { userId, workspaceId } },
  });
  if (!membership) return false;
  return roleAtLeast(membership.role, MembershipRole.APPROVER);
}

/**
 * Execution is a SENSITIVE_WRITE: the caller must be ADMIN or APPROVER
 * AND hold a valid single-use approval token (verified separately in
 * approval-tokens.ts). This function only checks the role half.
 */
export async function canExecute(workspaceId: string, userId: string): Promise<boolean> {
  return canApprove(workspaceId, userId);
}

/** Only ADMIN may manage API keys, members, and workspace settings. */
export async function requireAdmin(workspaceId: string, userId: string) {
  return requireRole(workspaceId, userId, [MembershipRole.ADMIN]);
}
