import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const reservation = await prisma.reservation.findUnique({
      where: { id },
      include: {
        product: true,
        warehouse: true,
      },
    });

    if (!reservation) {
      return NextResponse.json({ error: "Reservation not found" }, { status: 404 });
    }

    return NextResponse.json({
      id: reservation.id,
      productId: reservation.productId,
      warehouseId: reservation.warehouseId,
      quantity: reservation.quantity,
      status: reservation.status,
      expiresAt: reservation.expiresAt.toISOString(),
      createdAt: reservation.createdAt.toISOString(),
      product: {
        id: reservation.product.id,
        name: reservation.product.name,
        sku: reservation.product.sku,
        price: reservation.product.price.toString(),
      },
      warehouse: {
        id: reservation.warehouse.id,
        name: reservation.warehouse.name,
        location: reservation.warehouse.location,
      },
    });
  } catch (error) {
    console.error("[GET /api/reservations/:id]", error);
    return NextResponse.json({ error: "Failed to fetch reservation" }, { status: 500 });
  }
}
