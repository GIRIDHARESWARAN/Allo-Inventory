import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    let reservation;
    try {
      reservation = await prisma.$transaction(async (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => {
        const rows = await tx.$queryRaw<
          Array<{ id: string; status: string; quantity: number; productId: string; warehouseId: string }>
        >`
          SELECT id, status, quantity, "productId", "warehouseId"
          FROM "Reservation"
          WHERE id = ${id}
          FOR UPDATE
        `;

        if (rows.length === 0) throw new NotFoundError("Reservation not found");

        const r = rows[0];

        if (r.status === "RELEASED") {
          return tx.reservation.findUniqueOrThrow({
            where: { id },
            include: { product: true, warehouse: true },
          });
        }

        if (r.status === "CONFIRMED") throw new ConflictError("Cannot release a confirmed reservation");

        await tx.$executeRaw`
          UPDATE "WarehouseStock"
          SET "reservedUnits" = GREATEST(0, "reservedUnits" - ${r.quantity}),
              "updatedAt"     = NOW()
          WHERE "productId" = ${r.productId} AND "warehouseId" = ${r.warehouseId}
        `;

        await tx.$executeRaw`
          UPDATE "Reservation" SET status = 'RELEASED', "updatedAt" = NOW() WHERE id = ${id}
        `;

        return tx.reservation.findUniqueOrThrow({
          where: { id },
          include: { product: true, warehouse: true },
        });
      });
    } catch (err) {
      if (err instanceof NotFoundError)
        return NextResponse.json({ error: err.message }, { status: 404 });
      if (err instanceof ConflictError)
        return NextResponse.json({ error: err.message, code: "ALREADY_CONFIRMED" }, { status: 409 });
      throw err;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = reservation as any;
    return NextResponse.json({
      id: r.id,
      productId: r.productId,
      warehouseId: r.warehouseId,
      quantity: r.quantity,
      status: r.status,
      expiresAt: r.expiresAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      product: { id: r.product.id, name: r.product.name, sku: r.product.sku, price: r.product.price.toString() },
      warehouse: { id: r.warehouse.id, name: r.warehouse.name, location: r.warehouse.location },
    });
  } catch (error) {
    console.error("[POST /api/reservations/:id/release]", error);
    return NextResponse.json({ error: "Failed to release reservation" }, { status: 500 });
  }
}

class NotFoundError extends Error {}
class ConflictError extends Error {}
