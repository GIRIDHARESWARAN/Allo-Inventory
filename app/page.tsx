"use client";

import { useState, useEffect, useCallback } from "react";
import { v4 as uuidv4 } from "uuid";
import type { ProductWithStock, WarehouseStockEntry } from "@/lib/schemas";

function formatPrice(price: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(price));
}

function StockBadge({ available }: { available: number }) {
  if (available === 0)
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-700">
        Out of stock
      </span>
    );
  if (available <= 3)
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-700">
        Only {available} left
      </span>
    );
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700">
      {available} available
    </span>
  );
}

type ReserveState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; reservationId: string }
  | { status: "error"; message: string; code?: string };

function ReserveModal({
  product,
  onClose,
  onRefresh,
}: {
  product: ProductWithStock;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const [selectedWarehouse, setSelectedWarehouse] = useState<WarehouseStockEntry | null>(
    product.stock.find((s) => s.availableUnits > 0) ?? null
  );
  const [quantity, setQuantity] = useState(1);
  const [state, setState] = useState<ReserveState>({ status: "idle" });

  const maxQty = selectedWarehouse?.availableUnits ?? 0;

  async function handleReserve() {
    if (!selectedWarehouse) return;
    setState({ status: "loading" });
    try {
      const idempotencyKey = uuidv4();
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          productId: product.id,
          warehouseId: selectedWarehouse.warehouseId,
          quantity,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setState({ status: "error", message: data.error ?? "Failed to reserve", code: data.code });
        return;
      }
      setState({ status: "success", reservationId: data.id });
      onRefresh();
    } catch {
      setState({ status: "error", message: "Network error. Please try again." });
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
        {state.status === "success" ? (
          <div className="text-center py-4">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Reserved!</h3>
            <p className="text-gray-500 text-sm mb-6">Your item is held for 10 minutes. Complete checkout before the timer runs out.</p>
            <div className="flex gap-3">
              <button onClick={onClose} className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50">
                Continue shopping
              </button>
              <a href={`/reservation/${state.reservationId}`} className="flex-1 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 text-center">
                Go to checkout →
              </a>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">{product.name}</h3>
                <p className="text-indigo-600 font-bold">{formatPrice(product.price)}</p>
              </div>
              <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">Ship from warehouse</label>
              <div className="space-y-2">
                {product.stock.map((s) => (
                  <label
                    key={s.warehouseId}
                    className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-colors ${
                      selectedWarehouse?.warehouseId === s.warehouseId
                        ? "border-indigo-500 bg-indigo-50"
                        : s.availableUnits === 0
                        ? "border-gray-200 bg-gray-50 opacity-50 cursor-not-allowed"
                        : "border-gray-200 hover:border-indigo-300"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="warehouse"
                        disabled={s.availableUnits === 0}
                        checked={selectedWarehouse?.warehouseId === s.warehouseId}
                        onChange={() => { setSelectedWarehouse(s); setQuantity(1); }}
                        className="text-indigo-600"
                      />
                      <div>
                        <p className="text-sm font-medium text-gray-900">{s.warehouseName}</p>
                        <p className="text-xs text-gray-500">{s.warehouseLocation}</p>
                      </div>
                    </div>
                    <StockBadge available={s.availableUnits} />
                  </label>
                ))}
              </div>
            </div>
            {selectedWarehouse && maxQty > 0 && (
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">Quantity</label>
                <div className="flex items-center gap-3">
                  <button onClick={() => setQuantity((q) => Math.max(1, q - 1))} className="w-8 h-8 rounded-full border border-gray-300 flex items-center justify-center text-gray-600 hover:bg-gray-50">−</button>
                  <span className="text-lg font-semibold w-8 text-center">{quantity}</span>
                  <button onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))} className="w-8 h-8 rounded-full border border-gray-300 flex items-center justify-center text-gray-600 hover:bg-gray-50">+</button>
                  <span className="text-xs text-gray-400">max {maxQty}</span>
                </div>
              </div>
            )}
            {state.status === "error" && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-sm font-medium text-red-700">{state.code === "INSUFFICIENT_STOCK" ? "⚠️ Not enough stock" : "❌ Error"}</p>
                <p className="text-sm text-red-600 mt-0.5">{state.message}</p>
              </div>
            )}
            <button
              onClick={handleReserve}
              disabled={!selectedWarehouse || maxQty === 0 || state.status === "loading"}
              className="w-full py-3 bg-indigo-600 text-white rounded-xl font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {state.status === "loading" ? "Reserving..." : maxQty === 0 ? "Out of stock" : "Reserve for 10 minutes"}
            </button>
            <p className="text-xs text-gray-400 text-center mt-2">Held for 10 minutes — no charge until you confirm</p>
          </>
        )}
      </div>
    </div>
  );
}

function ProductCard({ product, onReserve }: { product: ProductWithStock; onReserve: (p: ProductWithStock) => void }) {
  const totalAvailable = product.stock.reduce((sum, s) => sum + s.availableUnits, 0);
  return (
    <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden hover:shadow-md transition-shadow">
      <div className="h-48 bg-gradient-to-br from-indigo-50 to-indigo-100 flex items-center justify-center">
        <div className="text-5xl opacity-40">🛍️</div>
      </div>
      <div className="p-5">
        <div className="flex items-start justify-between gap-2 mb-1">
          <h3 className="font-semibold text-gray-900 leading-snug">{product.name}</h3>
          <span className="text-xs font-mono text-gray-400 shrink-0 mt-0.5">{product.sku}</span>
        </div>
        {product.description && <p className="text-sm text-gray-500 mb-3 line-clamp-2">{product.description}</p>}
        <p className="text-xl font-bold text-indigo-600 mb-3">{formatPrice(product.price)}</p>
        <div className="space-y-1.5 mb-4">
          {product.stock.map((s) => (
            <div key={s.warehouseId} className="flex items-center justify-between text-xs">
              <span className="text-gray-500">{s.warehouseName}</span>
              <StockBadge available={s.availableUnits} />
            </div>
          ))}
        </div>
        <button
          onClick={() => onReserve(product)}
          disabled={totalAvailable === 0}
          className="w-full py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-medium hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {totalAvailable === 0 ? "Unavailable" : "Reserve →"}
        </button>
      </div>
    </div>
  );
}

export default function HomePage() {
  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reservingProduct, setReservingProduct] = useState<ProductWithStock | null>(null);

  const fetchProducts = useCallback(async () => {
    try {
      const res = await fetch("/api/products");
      if (!res.ok) throw new Error("Failed to load products");
      setProducts(await res.json());
      setError(null);
    } catch {
      setError("Could not load products. Please refresh.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  return (
    <>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Products</h1>
        <p className="text-gray-500 text-sm mt-1">Reserve an item for 10 minutes while you complete checkout</p>
      </div>
      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="bg-white rounded-2xl border border-gray-200 overflow-hidden animate-pulse">
              <div className="h-48 bg-gray-100" />
              <div className="p-5 space-y-3">
                <div className="h-4 bg-gray-200 rounded w-3/4" />
                <div className="h-4 bg-gray-200 rounded w-1/2" />
                <div className="h-8 bg-gray-200 rounded" />
              </div>
            </div>
          ))}
        </div>
      )}
      {error && <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm">{error}</div>}
      {!loading && !error && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} onReserve={setReservingProduct} />
          ))}
        </div>
      )}
      {reservingProduct && (
        <ReserveModal product={reservingProduct} onClose={() => setReservingProduct(null)} onRefresh={fetchProducts} />
      )}
    </>
  );
}
