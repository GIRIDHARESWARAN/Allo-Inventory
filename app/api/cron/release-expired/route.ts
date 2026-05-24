import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * GET /api/cron/release-expired
 *
 * Called by Vercel Cron every minute (vercel.json).
 * Finds PENDING reservations past expiresAt, releases held units, marks RELEASED.
 * Each release runs in its own SELECT FOR UPDATE transaction to prevent
 * double-release if two cron instances overlap (Vercel at-least-once delivery).
 */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const expectedSecret = process.env.CRON_SECRET;

  if (expectedSecret && authHeader !== `Bearer ${expectedSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();

  try {
    const expired = await prisma.reservation.findMany({
      where: { status: "PENDING", expiresAt: { lt: now } },
    });

    if (expired.length === 0) {
      return NextResponse.json({ released: 0, message: "Nothing to release" });
    }

    let released = 0;
    const errors: string[] = [];

    for (const reservation of expired) {
      try {
        await prisma.$transaction(async (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => {
          const rows = await tx.$queryRaw<Array<{ status: string }>>`
            SELECT status FROM "Reservation"
            WHERE id = ${reservation.id}
            FOR UPDATE
          `;

          if (rows.length === 0 || rows[0].status !== "PENDING") return;

          await tx.$executeRaw`
            UPDATE "WarehouseStock"
            SET "reservedUnits" = GREATEST(0, "reservedUnits" - ${reservation.quantity}),
                "updatedAt"     = NOW()
            WHERE "productId"  = ${reservation.productId}
              AND "warehouseId" = ${reservation.warehouseId}
          `;

          await tx.$executeRaw`
            UPDATE "Reservation"
            SET status = 'RELEASED', "updatedAt" = NOW()
            WHERE id = ${reservation.id}
          `;
        });
        released++;
      } catch (err) {
        errors.push(`${reservation.id}: ${String(err)}`);
      }
    }

    console.log(`[cron/release-expired] Released ${released}/${expired.length}`);
    return NextResponse.json({ released, total: expired.length, errors: errors.length ? errors : undefined });
  } catch (error) {
    console.error("[cron/release-expired]", error);
    return NextResponse.json({ error: "Cron job failed" }, { status: 500 });
  }
}
