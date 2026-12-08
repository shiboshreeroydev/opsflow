import { Queue } from "bullmq";
import { getRedis } from "./rate-limit";

/** Typed BullMQ job payloads. No job is ever faked: the worker (worker.ts) performs real work. */
export interface ApprovalNotificationJob {
  workspaceId: string;
  purchaseOrderId: string;
  purchaseOrderNumber: string;
  approverEmails: string[];
  totalAmount: string;
  currency: string;
}

export interface VendorDispatchJob {
  workspaceId: string;
  purchaseOrderId: string;
  purchaseOrderNumber: string;
  vendorId: string;
  vendorEmail: string | null;
  vendorPortalUrl: string | null;
}

export type OpsFlowJobData = ApprovalNotificationJob | VendorDispatchJob;

export const QUEUE_NAME = "opsflow-jobs";

const globalForQueue = globalThis as unknown as { opsflowQueue?: Queue<OpsFlowJobData> };

export function getQueue(): Queue<OpsFlowJobData> {
  if (!globalForQueue.opsflowQueue) {
    globalForQueue.opsflowQueue = new Queue<OpsFlowJobData>(QUEUE_NAME, {
      connection: getRedis(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: 1000,
        removeOnFail: 1000,
      },
    });
  }
  return globalForQueue.opsflowQueue;
}

/** Enqueue an approval notification email for a drafted purchase order. */
export async function enqueueApprovalNotification(job: ApprovalNotificationJob): Promise<string> {
  const queued = await getQueue().add("approval-notification", job, {
    jobId: `approval-${job.purchaseOrderId}`,
  });
  return String(queued.id);
}

/** Enqueue a vendor dispatch after a purchase order is executed. */
export async function enqueueVendorDispatch(job: VendorDispatchJob): Promise<string> {
  const queued = await getQueue().add("vendor-dispatch", job, {
    jobId: `dispatch-${job.purchaseOrderId}`,
  });
  return String(queued.id);
}
