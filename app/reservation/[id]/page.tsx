"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { use } from "react";
import type { ReservationResponse } from "@/lib/schemas";

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatPrice(price: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(price));
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return "00:00";
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

// ── Countdown component ───────────────────────────────────────────────────────

function Countdown({ expiresAt, onExpired }: { expiresAt: string; onExpired: () => void }) {
  const [remaining, setRemaining] = useState(() => new Date(expiresAt).getTime() - Date.now());
  const calledExpired = useRef(false);

  useEffect(() => {
    const tick = () => {
      const ms = new Date(expiresAt).getTime() - Date.now();
      setRemaining(ms);
      if (ms <= 0 && !calledExpired.current) {
        calledExpired.current = true;
        onExpired();
      }
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [expiresAt, onExpired]);

  const pct = Math.max(0, (remaining / (10 * 60 * 1000)) * 100);
  const urgent = remaining < 60_000;
  const expired = remaining <= 0;

  return (
    <div className={`rounded-2xl p-5 ${expired ? "bg-red-50 border border-red-200" : urgent ? "bg-amber-50 border border-amber-200" : "bg-indigo-50 border border-indigo-200"}`}>
      <div className="flex items-center justify-between mb-3">
        <span className={`text-sm font-medium ${expired ? "text-red-700" : urgent ? "text-amber-700" : "text-indigo-700"}`}>
          {expired ? "⏰ Reservation expired" : urgent ? "⚠️ Expiring soon!" : "⏱ Time remaining"}
        </span>
        <span className={`text-3xl font-mono font-bold tabular-nums ${expired ? "text-red-600" : urgent ? "text-amber-600" : "text-indigo-600"}`}>
          {expired ? "00:00" : formatCountdown(remaining)}
        </span>
      </div>
      <div className="w-full bg-white/60 rounded-full h-2 overflow-hidden">
        <div
          className={`h-2 rounded-full transition-all duration-1000 ${expired ? "bg-red-400" : urgent ? "bg-amber-400" : "bg-indigo-500"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {!expired && (
        <p className={`text-xs mt-2 ${urgent ? "text-amber-600" : "text-indigo-500"}`}>
          Complete your purchase before the timer runs out to secure this item.
        </p>
      )}
    </div>
  );
}

// ── Status badge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  switch (status) {
    case "PENDING":
      return <span className="px-3 py-1 rounded-full text-sm font-medium bg-amber-100 text-amber-700">Pending</span>;
    case "CONFIRMED":
      return <span className="px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-700">✓ Confirmed</span>;
    case "RELEASED":
      return <span className="px-3 py-1 rounded-full text-sm font-medium bg-gray-100 text-gray-600">Released</span>;
    default:
      return null;
  }
}

// ── Main Page ─────────────────────────────────────────────────────────────────

type ActionState = "idle" | "loading" | "done";

export default function ReservationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const [reservation, setReservation] = useState<ReservationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [actionState, setActionState] = useState<ActionState>("idle");
  const [actionError, setActionError] = useState<string | null>(null);
  const [isExpired, setIsExpired] = useState(false);

  const fetchReservation = useCallback(async () => {
    try {
      const res = await fetch(`/api/reservations/${id}`);
      if (!res.ok) {
        const data = await res.json();
        setFetchError(data.error ?? "Reservation not found");
        return;
      }
      const data: ReservationResponse = await res.json();
      setReservation(data);
      setIsExpired(new Date(data.expiresAt) < new Date() && data.status === "PENDING");
    } catch {
      setFetchError("Failed to load reservation");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchReservation();
  }, [fetchReservation]);

  async function handleConfirm() {
    setActionState("loading");
    setActionError(null);
    try {
      const res = await fetch(`/api/reservations/${id}/confirm`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setActionError(
          res.status === 410
            ? "This reservation has expired and can no longer be confirmed."
            : data.error ?? "Failed to confirm"
        );
        setActionState("idle");
        return;
      }
      setReservation(data);
      setActionState("done");
    } catch {
      setActionError("Network error. Please try again.");
      setActionState("idle");
    }
  }

  async function handleCancel() {
    setActionState("loading");
    setActionError(null);
    try {
      const res = await fetch(`/api/reservations/${id}/release`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error ?? "Failed to cancel");
        setActionState("idle");
        return;
      }
      setReservation(data);
      setActionState("done");
    } catch {
      setActionError("Network error. Please try again.");
      setActionState("idle");
    }
  }

  // ── Loading ───────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="max-w-lg mx-auto space-y-4 animate-pulse">
        <div className="h-6 bg-gray-200 rounded w-1/3" />
        <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
          <div className="h-20 bg-gray-100 rounded-xl" />
          <div className="h-24 bg-gray-100 rounded-xl" />
          <div className="h-12 bg-gray-200 rounded-xl" />
        </div>
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="max-w-lg mx-auto">
        <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center">
          <p className="text-red-700 font-medium">❌ {fetchError}</p>
          <a href="/" className="inline-block mt-4 text-sm text-indigo-600 hover:underline">
            ← Back to products
          </a>
        </div>
      </div>
    );
  }

  if (!reservation) return null;

  const isPending = reservation.status === "PENDING";
  const isConfirmed = reservation.status === "CONFIRMED";
  const isReleased = reservation.status === "RELEASED";
  const canAct = isPending && !isExpired && actionState !== "done";

  return (
    <div className="max-w-lg mx-auto">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-gray-500 mb-6">
        <a href="/" className="hover:text-indigo-600">Products</a>
        <span>›</span>
        <span className="text-gray-900">Checkout</span>
      </div>

      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-gray-900">Reservation</h1>
          <StatusBadge status={reservation.status} />
        </div>

        {/* Countdown — only for PENDING */}
        {isPending && (
          <Countdown
            expiresAt={reservation.expiresAt}
            onExpired={() => {
              setIsExpired(true);
              fetchReservation();
            }}
          />
        )}

        {/* Expired notice */}
        {isExpired && isPending && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4">
            <p className="text-sm font-medium text-red-700">⏰ This reservation has expired</p>
            <p className="text-sm text-red-600 mt-1">
              The 10-minute hold has ended and these units have been released back to inventory.
            </p>
          </div>
        )}

        {/* Order summary */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-100">
            <h2 className="font-semibold text-gray-900 text-sm uppercase tracking-wide">Order Summary</h2>
          </div>
          <div className="p-6 space-y-4">
            <div className="flex justify-between">
              <div>
                <p className="font-medium text-gray-900">{reservation.product.name}</p>
                <p className="text-xs font-mono text-gray-400 mt-0.5">{reservation.product.sku}</p>
              </div>
              <p className="font-bold text-gray-900">{formatPrice(reservation.product.price)}</p>
            </div>

            <div className="flex justify-between text-sm text-gray-500">
              <span>Quantity</span>
              <span className="text-gray-900 font-medium">× {reservation.quantity}</span>
            </div>

            <div className="flex justify-between text-sm text-gray-500">
              <span>Warehouse</span>
              <span className="text-gray-900 font-medium">{reservation.warehouse.name}</span>
            </div>

            <div className="border-t border-gray-100 pt-3 flex justify-between">
              <span className="font-semibold text-gray-900">Total</span>
              <span className="font-bold text-lg text-indigo-600">
                {formatPrice((Number(reservation.product.price) * reservation.quantity).toString())}
              </span>
            </div>
          </div>
        </div>

        {/* Reservation meta */}
        <div className="bg-gray-50 rounded-xl p-4 space-y-2 text-xs text-gray-500 font-mono">
          <div className="flex justify-between">
            <span>Reservation ID</span>
            <span className="text-gray-700">{reservation.id.slice(0, 12)}…</span>
          </div>
          <div className="flex justify-between">
            <span>Created</span>
            <span className="text-gray-700">{new Date(reservation.createdAt).toLocaleTimeString()}</span>
          </div>
          {!isReleased && (
            <div className="flex justify-between">
              <span>Expires</span>
              <span className="text-gray-700">{new Date(reservation.expiresAt).toLocaleTimeString()}</span>
            </div>
          )}
        </div>

        {/* Action error */}
        {actionError && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4">
            <p className="text-sm font-medium text-red-700">❌ Error</p>
            <p className="text-sm text-red-600 mt-1">{actionError}</p>
          </div>
        )}

        {/* Confirmed state */}
        {isConfirmed && (
          <div className="bg-green-50 border border-green-200 rounded-2xl p-6 text-center">
            <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
              <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="font-semibold text-green-800">Purchase confirmed!</p>
            <p className="text-sm text-green-600 mt-1">Your order has been placed successfully.</p>
            <a href="/" className="inline-block mt-4 text-sm text-indigo-600 hover:underline">
              ← Back to products
            </a>
          </div>
        )}

        {/* Released state */}
        {isReleased && (
          <div className="bg-gray-50 border border-gray-200 rounded-2xl p-6 text-center">
            <p className="font-semibold text-gray-700">Reservation cancelled</p>
            <p className="text-sm text-gray-500 mt-1">The units have been returned to inventory.</p>
            <a href="/" className="inline-block mt-4 text-sm text-indigo-600 hover:underline">
              ← Back to products
            </a>
          </div>
        )}

        {/* Action buttons — only when PENDING and not expired */}
        {canAct && (
          <div className="flex gap-3">
            <button
              onClick={handleCancel}
              disabled={actionState === "loading"}
              className="flex-1 py-3 border border-gray-300 text-gray-700 rounded-xl font-medium hover:bg-gray-50 disabled:opacity-50 transition-colors"
            >
              {actionState === "loading" ? "…" : "Cancel"}
            </button>
            <button
              onClick={handleConfirm}
              disabled={actionState === "loading"}
              className="flex-2 flex-grow-[2] py-3 bg-indigo-600 text-white rounded-xl font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              {actionState === "loading" ? "Processing…" : "Confirm purchase"}
            </button>
          </div>
        )}

        {/* Expired — only show back link */}
        {isExpired && isPending && (
          <a
            href="/"
            className="block w-full py-3 text-center bg-indigo-600 text-white rounded-xl font-medium hover:bg-indigo-700 transition-colors"
          >
            ← Back to products
          </a>
        )}
      </div>
    </div>
  );
}
