import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getIdempotencyCache, setIdempotencyCache } from "@/lib/redis";
import { CreateReservationSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

const RESERVATION_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

export async function GET() {
  try {
    const reservations = await prisma.reservation.findMany({
      include: { product: true, warehouse: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return NextResponse.json(reservations);
  } catch (error) {
    console.error("[GET /api/reservations]", error);
    return NextResponse.json({ error: "Failed to fetch reservations" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const parsed = CreateReservationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { productId, warehouseId, quantity } = parsed.data;

    // ── Idempotency ───────────────────────────────────────────────────────────
    const idempotencyKey = req.headers.get("Idempotency-Key");
    if (idempotencyKey) {
      const cached = await getIdempotencyCache(idempotencyKey);
      if (cached) {
        return NextResponse.json(cached, {
          status: 200,
          headers: { "X-Idempotent-Replayed": "true" },
        });
      }
    }

    // ── Concurrency-safe reservation ─────────────────────────────────────────
    // SELECT ... FOR UPDATE locks the stock row so two simultaneous requests
    // for the last unit serialize — exactly one succeeds, the other gets 409.
    let reservation;
    try {
      reservation = await prisma.$transaction(async (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => {
        const stockRows = await tx.$queryRaw<
          Array<{ id: string; totalUnits: number; reservedUnits: number }>
        >`
          SELECT id, "totalUnits", "reservedUnits"
          FROM "WarehouseStock"
          WHERE "productId" = ${productId}
            AND "warehouseId" = ${warehouseId}
          FOR UPDATE
        `;

        if (stockRows.length === 0) {
          throw new StockNotFoundError(
            "No stock record found for this product/warehouse combination"
          );
        }

        const stock = stockRows[0];
        const available = stock.totalUnits - stock.reservedUnits;

        if (available < quantity) {
          throw new InsufficientStockError(
            `Only ${available} unit(s) available, but ${quantity} requested`
          );
        }

        await tx.$executeRaw`
          UPDATE "WarehouseStock"
          SET "reservedUnits" = "reservedUnits" + ${quantity},
              "updatedAt" = NOW()
          WHERE id = ${stock.id}
        `;

        return tx.reservation.create({
          data: {
            productId,
            warehouseId,
            quantity,
            status: "PENDING",
            expiresAt: new Date(Date.now() + RESERVATION_WINDOW_MS),
            idempotencyKey: idempotencyKey ?? undefined,
          },
          include: { product: true, warehouse: true },
        });
      });
    } catch (err) {
      if (err instanceof InsufficientStockError) {
        return NextResponse.json(
          { error: err.message, code: "INSUFFICIENT_STOCK" },
          { status: 409 }
        );
      }
      if (err instanceof StockNotFoundError) {
        return NextResponse.json({ error: err.message, code: "STOCK_NOT_FOUND" }, { status: 404 });
      }
      throw err;
    }

    const responseBody = serializeReservation(reservation);

    if (idempotencyKey) {
      await setIdempotencyCache(idempotencyKey, responseBody);
    }

    return NextResponse.json(responseBody, { status: 201 });
  } catch (error) {
    console.error("[POST /api/reservations]", error);
    return NextResponse.json({ error: "Failed to create reservation" }, { status: 500 });
  }
}

class InsufficientStockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InsufficientStockError";
  }
}

class StockNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StockNotFoundError";
  }
}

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
    product: {
      id: r.product.id,
      name: r.product.name,
      sku: r.product.sku,
      price: r.product.price.toString(),
    },
    warehouse: {
      id: r.warehouse.id,
      name: r.warehouse.name,
      location: r.warehouse.location,
    },
  };
}
