import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { ProductWithStock } from "@/lib/schemas";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const products = await prisma.product.findMany({
      include: {
        warehouseStock: {
          include: {
            warehouse: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    const now = new Date();

    // For each product, compute available units by accounting for expired
    // reservations that haven't been cleaned up yet (lazy cleanup).
    const productIds = products.map((p: { id: string }) => p.id);

    // Get all pending-but-expired reservations for these products
    const expiredPendingReservations = await prisma.reservation.findMany({
      where: {
        productId: { in: productIds },
        status: "PENDING",
        expiresAt: { lt: now },
      },
    });

    // Build a map: `${productId}-${warehouseId}` → units being "ghost-held"
    const ghostHeld = new Map<string, number>();
    for (const r of expiredPendingReservations) {
      const key = `${r.productId}-${r.warehouseId}`;
      ghostHeld.set(key, (ghostHeld.get(key) ?? 0) + r.quantity);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const response: ProductWithStock[] = products.map((product: any) => ({
      id: product.id,
      name: product.name,
      description: product.description,
      sku: product.sku,
      price: product.price.toString(),
      imageUrl: product.imageUrl,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      stock: product.warehouseStock.map((s: any) => {
        const key = `${product.id}-${s.warehouseId}`;
        const ghost = ghostHeld.get(key) ?? 0;
        const effectiveReserved = Math.max(0, s.reservedUnits - ghost);
        return {
          warehouseId: s.warehouseId,
          warehouseName: s.warehouse.name,
          warehouseLocation: s.warehouse.location,
          totalUnits: s.totalUnits,
          reservedUnits: effectiveReserved,
          availableUnits: Math.max(0, s.totalUnits - effectiveReserved),
        };
      }),
    }));

    return NextResponse.json(response);
  } catch (error) {
    console.error("[GET /api/products]", error);
    return NextResponse.json({ error: "Failed to fetch products" }, { status: 500 });
  }
}
