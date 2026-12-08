import { ApprovalStatus, AuditClassification, type Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";

export interface AgentActionInput {
  workspaceId: string;
  agentSessionId: string;
  userId?: string | null;
  apiKeyId?: string | null;
  actionType: string;
  classification: AuditClassification;
  payloadJson: Prisma.InputJsonValue;
  approvalStatus?: ApprovalStatus;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Append an entry to the agent audit log. Audit writes must NEVER break
 * the main flow: a failure here is logged separately and swallowed, so
 * a logging outage cannot mask or block a business operation.
 */
export async function logAgentAction(input: AgentActionInput): Promise<void> {
  try {
    await prisma.agentAuditLog.create({
      data: {
        workspaceId: input.workspaceId,
        agentSessionId: input.agentSessionId,
        userId: input.userId ?? null,
        apiKeyId: input.apiKeyId ?? null,
        actionType: input.actionType,
        classification: input.classification,
        payloadJson: input.payloadJson,
        approvalStatus: input.approvalStatus ?? ApprovalStatus.PENDING,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  } catch (error) {
    logger.error(
      { err: error, workspaceId: input.workspaceId, actionType: input.actionType },
      "Failed to write agent audit log entry",
    );
  }
}

/** Convenience wrapper for READ-classified agent actions. */
export async function logAgentRead(
  input: Omit<AgentActionInput, "classification" | "approvalStatus">,
): Promise<void> {
  await logAgentAction({
    ...input,
    classification: AuditClassification.READ,
    approvalStatus: ApprovalStatus.APPROVED,
  });
}

/** Convenience wrapper for SENSITIVE_WRITE-classified agent actions. */
export async function logAgentSensitiveWrite(
  input: Omit<AgentActionInput, "classification">,
): Promise<void> {
  await logAgentAction({ ...input, classification: AuditClassification.SENSITIVE_WRITE });
}
