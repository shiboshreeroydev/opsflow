import NextAuth, { type DefaultSession } from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "./prisma";
import { authConfig } from "./auth.config";
import { forbidden, unauthenticated } from "./errors";
import type { MembershipRole } from "@prisma/client";

declare module "next-auth" {
  interface Session {
    user: { id: string } & DefaultSession["user"];
  }
}

/**
 * Auth.js v5 (NextAuth) with the Prisma adapter and database sessions.
 * AUTH_SECRET is read from the environment by Auth.js itself; see env.ts
 * for fail-fast validation of the rest of the server environment.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma),
  session: { strategy: "database" },
});

/** The signed-in user, or null when there is no session. */
export async function getCurrentUser() {
  const session = await auth();
  return session?.user ?? null;
}

/** Require a signed-in user; throws 401 otherwise. */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user?.id) throw unauthenticated();
  return user;
}

/** The user's membership in a workspace, or null. */
export async function getMembership(workspaceId: string, userId: string) {
  return prisma.membership.findUnique({
    where: { userId_workspaceId: { userId, workspaceId } },
  });
}

/**
 * Require the signed-in user to be a member of the workspace.
 * Returns the membership (including role) or throws 403.
 */
export async function requireWorkspaceMembership(workspaceId: string) {
  const user = await requireUser();
  const membership = await getMembership(workspaceId, user.id);
  if (!membership) {
    throw forbidden("You are not a member of this workspace");
  }
  return { user, membership };
}

/** Require membership with one of the given roles; throws 403 otherwise. */
export async function requireWorkspaceRole(workspaceId: string, roles: MembershipRole[]) {
  const { user, membership } = await requireWorkspaceMembership(workspaceId);
  if (!roles.includes(membership.role)) {
    throw forbidden(`Requires one of these roles: ${roles.join(", ")}`);
  }
  return { user, membership };
}
