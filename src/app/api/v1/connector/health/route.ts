import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getRedis } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/connector/health — liveness/readiness probe.
 * Pings PostgreSQL with `SELECT 1` and Redis with PING. No mock data:
 * a failing dependency is reported honestly with a 503.
 */
export async function GET() {
  const startedAt = Date.now();
  let db: "ok" | "error" = "error";
  let redis: "ok" | "error" | "not_configured" = "not_configured";

  try {
    await prisma.$queryRaw`SELECT 1`;
    db = "ok";
  } catch (error) {
    logger.error({ err: error }, "Health check: database ping failed");
  }

  if (process.env.REDIS_URL) {
    try {
      const pong = await getRedis().ping();
      redis = pong === "PONG" ? "ok" : "error";
    } catch (error) {
      logger.error({ err: error }, "Health check: redis ping failed");
      redis = "error";
    }
  }

  const healthy = db === "ok" && redis !== "error";
  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      db,
      redis,
      timestamp: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
    },
    { status: healthy ? 200 : 503 },
  );
}
