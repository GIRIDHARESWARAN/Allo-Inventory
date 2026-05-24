import { z } from "zod";

// ─── Request schemas ──────────────────────────────────────────────────────────

export const CreateReservationSchema = z.object({
  productId: z.string().min(1, "productId is required"),
  warehouseId: z.string().min(1, "warehouseId is required"),
  quantity: z.number().int().positive("quantity must be a positive integer"),
});

export type CreateReservationInput = z.infer<typeof CreateReservationSchema>;

// ─── Response types ───────────────────────────────────────────────────────────

export type WarehouseStockEntry = {
  warehouseId: string;
  warehouseName: string;
  warehouseLocation: string;
  totalUnits: number;
  reservedUnits: number;
  availableUnits: number;
};

export type ProductWithStock = {
  id: string;
  name: string;
  description: string | null;
  sku: string;
  price: string;
  imageUrl: string | null;
  stock: WarehouseStockEntry[];
};

export type WarehouseResponse = {
  id: string;
  name: string;
  location: string;
};

export type ReservationResponse = {
  id: string;
  productId: string;
  warehouseId: string;
  quantity: number;
  status: "PENDING" | "CONFIRMED" | "RELEASED";
  expiresAt: string;
  createdAt: string;
  product: {
    id: string;
    name: string;
    sku: string;
    price: string;
  };
  warehouse: {
    id: string;
    name: string;
    location: string;
  };
};

// ─── API error shape ──────────────────────────────────────────────────────────

export type ApiError = {
  error: string;
  code?: string;
};
