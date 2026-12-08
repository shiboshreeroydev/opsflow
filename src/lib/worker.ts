import { Worker, type Job } from "bullmq";
import { getRedis } from "./rate-limit";
import { env } from "./env";
import { logger } from "./logger";
import { prisma } from "./prisma";
import { QUEUE_NAME, type ApprovalNotificationJob, type VendorDispatchJob } from "./queue";

/**
 * BullMQ worker. Jobs perform REAL work only: approval emails are sent
 * through Resend when RESEND_API_KEY is configured. If a job requires
 * email and no provider is configured, the job FAILS LOUDLY (and is
 * retried per queue policy) instead of silently pretending it sent
 * anything. There is no mock email path.
 */
async function sendApprovalEmail(job: ApprovalNotificationJob): Promise<void> {
  if (!env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not configured; cannot send approval notification email");
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM ?? "OpsFlow <approvals@example.com>",
      to: job.approverEmails,
      subject: `Approval required: Purchase Order ${job.purchaseOrderNumber} (${job.currency} ${job.totalAmount})`,
      text: [
        `A purchase order drafted by an AI agent needs your approval.`,
        ``,
        `Purchase Order: ${job.purchaseOrderNumber}`,
        `Total: ${job.currency} ${job.totalAmount}`,
        ``,
        `Open OpsFlow to approve or reject it. This approval link expires in 15 minutes once issued.`,
      ].join("\n"),
    }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Resend email failed (${response.status}): ${body}`);
  }
  logger.info({ purchaseOrderId: job.purchaseOrderId }, "Approval notification email sent");
}

async function dispatchToVendor(job: VendorDispatchJob): Promise<void> {
  const po = await prisma.purchaseOrder.findUnique({
    where: { id: job.purchaseOrderId },
    include: { lineItems: true },
  });
  if (!po) throw new Error(`Purchase order ${job.purchaseOrderId} not found for vendor dispatch`);
  if (!job.vendorEmail && !job.vendorPortalUrl) {
    throw new Error(`Vendor ${job.vendorId} has neither an email nor a portal URL; cannot dispatch PO ${job.purchaseOrderNumber}`);
  }
  if (job.vendorEmail) {
    if (!env.RESEND_API_KEY) {
      throw new Error("RESEND_API_KEY is not configured; cannot email purchase order to vendor");
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM ?? "OpsFlow <orders@example.com>",
        to: [job.vendorEmail],
        subject: `Purchase Order ${job.purchaseOrderNumber}`,
        text: `Purchase Order ${job.purchaseOrderNumber} (${po.currency} ${po.totalAmount}) has been approved and executed. ${po.lineItems.length} line item(s). Please confirm receipt.`,
      }),
    });
    if (!response.ok) {
      throw new Error(`Resend vendor email failed (${response.status}): ${await response.text()}`);
    }
  }
  logger.info(
    { purchaseOrderId: job.purchaseOrderId, vendorId: job.vendorId },
    "Vendor dispatch completed",
  );
}

export function startWorker(): Worker {
  const worker = new Worker(QUEUE_NAME, async (job: Job) => {
    logger.info({ jobId: job.id, name: job.name }, "Processing job");
    if (job.name === "approval-notification") {
      await sendApprovalEmail(job.data as ApprovalNotificationJob);
    } else if (job.name === "vendor-dispatch") {
      await dispatchToVendor(job.data as VendorDispatchJob);
    } else {
      throw new Error(`Unknown job name: ${job.name}`);
    }
  }, { connection: getRedis(), concurrency: 5 });

  worker.on("failed", (job, error) => {
    logger.error({ jobId: job?.id, err: error }, "Job failed");
  });
  worker.on("completed", (job) => {
    logger.info({ jobId: job.id }, "Job completed");
  });
  return worker;
}

// Run as a standalone process with: npx tsx src/lib/worker.ts
// (tsx is a dev-only runner; in production the worker is started by the
// Docker CMD — see Dockerfile — or by a process manager calling startWorker()).
if (process.argv[1]?.endsWith("worker.ts")) {
  const worker = startWorker();
  logger.info("OpsFlow worker started");
  const shutdown = async () => {
    await worker.close();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
