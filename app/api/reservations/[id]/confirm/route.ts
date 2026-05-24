import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getIdempotencyCache, setIdempotencyCache } from "@/lib/redis";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const idempotencyKey = req.headers.get("Idempotency-Key");
    if (idempotencyKey) {
      const cached = await getIdempotencyCache(`confirm:${idempotencyKey}`);
      if (cached) {
        return NextResponse.json(cached, {
          status: 200,
          headers: { "X-Idempotent-Replayed": "true" },
        });
      }
    }

    let reservation;
    try {
      reservation = await prisma.$transaction(async (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => {
        const rows = await tx.$queryRaw<
          Array<{
            id: string;
            status: string;
            expiresAt: Date;
            quantity: number;
            productId: string;
            warehouseId: string;
          }>
        >`
          SELECT id, status, "expiresAt", quantity, "productId", "warehouseId"
          FROM "Reservation"
          WHERE id = ${id}
          FOR UPDATE
        `;

        if (rows.length === 0) throw new NotFoundError("Reservation not found");

        const r = rows[0];

        if (r.status === "CONFIRMED") {
          return tx.reservation.findUniqueOrThrow({
            where: { id },
            include: { product: true, warehouse: true },
          });
        }

        if (r.status === "RELEASED") {
          throw new GoneError("Reservation has already been released");
        }

        if (new Date() > r.expiresAt) {
          await tx.$executeRaw`
            UPDATE "WarehouseStock"
            SET "reservedUnits" = GREATEST(0, "reservedUnits" - ${r.quantity}),
                "updatedAt" = NOW()
            WHERE "productId" = ${r.productId} AND "warehouseId" = ${r.warehouseId}
          `;
          await tx.$executeRaw`
            UPDATE "Reservation" SET status = 'RELEASED', "updatedAt" = NOW() WHERE id = ${id}
          `;
          throw new GoneError("Reservation has expired");
        }

        // Confirm: decrement totalUnits and reservedUnits — units permanently sold
        await tx.$executeRaw`
          UPDATE "WarehouseStock"
          SET "totalUnits"    = GREATEST(0, "totalUnits" - ${r.quantity}),
              "reservedUnits" = GREATEST(0, "reservedUnits" - ${r.quantity}),
              "updatedAt"     = NOW()
          WHERE "productId" = ${r.productId} AND "warehouseId" = ${r.warehouseId}
        `;

        await tx.$executeRaw`
          UPDATE "Reservation" SET status = 'CONFIRMED', "updatedAt" = NOW() WHERE id = ${id}
        `;

        return tx.reservation.findUniqueOrThrow({
          where: { id },
          include: { product: true, warehouse: true },
        });
      });
    } catch (err) {
      if (err instanceof NotFoundError)
        return NextResponse.json({ error: err.message }, { status: 404 });
      if (err instanceof GoneError)
        return NextResponse.json(
          { error: err.message, code: "RESERVATION_EXPIRED" },
          { status: 410 }
        );
      throw err;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const responseBody = serializeReservation(reservation as any);
    if (idempotencyKey) await setIdempotencyCache(`confirm:${idempotencyKey}`, responseBody);

    return NextResponse.json(responseBody);
  } catch (error) {
    console.error("[POST /api/reservations/:id/confirm]", error);
    return NextResponse.json({ error: "Failed to confirm reservation" }, { status: 500 });
  }
}

class NotFoundError extends Error {}
class GoneError extends Error {}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function serializeReservation(r: any) {
  return {
    id: r.id,
    productId: r.productId,
    warehouseId: r.warehouseId,
    quantity: r.quantity,
    status: r.status,
    expiresAt: r.expiresAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    product: { id: r.product.id, name: r.product.name, sku: r.product.sku, price: r.product.price.toString() },
    warehouse: { id: r.warehouse.id, name: r.warehouse.name, location: r.warehouse.location },
  };
}
