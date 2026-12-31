"use client";

import { useState, useTransition, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCart } from "@/context/CartContext";
import CartItemRow from "@/components/store/CartItemRow";
import { createOrder, type CheckoutFormData } from "@/lib/actions/orders";
import type { TartaFlavor, EmpanadasFlavor } from "@/lib/actions/settings";


const ALIAS = "big-nona";
const TAKEAWAY_ADDRESS = "Fatone 657";

const INITIAL_FORM: CheckoutFormData = {
  customerName: "",
  phone: "",
  deliveryType: "DELIVERY",
  address: "",
  apartment: "",
  notes: "",
  paymentMethod: "TRANSFER",
};

type DeliveryState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "free"; reason: string }
  | { status: "calculated"; fee: number; distance_km: number }
  | { status: "error"; message: string };

export default function CartClient({ tartaFlavors, empanadasFlavors }: { tartaFlavors: TartaFlavor[]; empanadasFlavors: EmpanadasFlavor[] }) {
  const { items, totalItems, totalPrice, addToCart, decrementFromCart, removeFromCart, updateItem, clearCart } = useCart();
  const { data: session } = useSession();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<CheckoutFormData>({
    ...INITIAL_FORM,
    customerName: session?.user?.name ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [storeOpen, setStoreOpen] = useState(true);
  const [storeHoursLabel, setStoreHoursLabel] = useState("");
  const [delivery, setDelivery] = useState<DeliveryState>({ status: "idle" });
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const coordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const [predictions, setPredictions] = useState<{ description: string; place_id: string }[]>([]);
  const [showPredictions, setShowPredictions] = useState(false);
  const placesDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setMounted(true);
    fetch("/api/store-hours", { cache: "no-store" })
      .then((r) => r.json())
      .then(({ open, label }) => { setStoreOpen(open); setStoreHoursLabel(label); })
      .catch(() => {});
  }, []);

  const isDelivery = form.deliveryType === "DELIVERY";

  const deliveryFee = delivery.status === "calculated" ? delivery.fee
    : delivery.status === "free" ? 0
    : null;

  const orderTotal = deliveryFee !== null ? totalPrice + deliveryFee : totalPrice;

  const deliveryReady = !isDelivery
    || delivery.status === "calculated"
    || delivery.status === "free";

  const calculateDelivery = useCallback((address: string, subtotal: number, coords?: { lat: number; lng: number }) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (address.trim().length < 5) {
      setDelivery({ status: "idle" });
      return;
    }

    setDelivery({ status: "loading" });

    debounceRef.current = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ subtotal: String(subtotal), address: address.trim() });
        if (coords) {
          params.set("lat", String(coords.lat));
          params.set("lng", String(coords.lng));
        }
        const res = await fetch(`/api/delivery-cost?${params.toString()}`, { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) {
          setDelivery({ status: "error", message: data.error ?? "No se pudo calcular el envío" });
        } else if (!data.deliverable) {
          setDelivery({ status: "error", message: data.error });
        } else if (data.free) {
          setDelivery({ status: "free", reason: "¡Envío gratis por el monto de tu pedido! 🎉" });
        } else {
          setDelivery({ status: "calculated", fee: data.fee, distance_km: data.distance_km });
        }
      } catch {
        setDelivery({ status: "error", message: "Error al calcular el envío" });
      }
    }, 600);
  }, []);

  useEffect(() => {
    if (!isDelivery) {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      setDelivery({ status: "idle" });
      return;
    }
    calculateDelivery(form.address, totalPrice, coordsRef.current ?? undefined);
  }, [form.address, totalPrice, isDelivery, calculateDelivery]);

  function handleField(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (name === "address") {
      coordsRef.current = null;
      if (value.trim().length >= 3) {
        if (placesDebounceRef.current) clearTimeout(placesDebounceRef.current);
        placesDebounceRef.current = setTimeout(async () => {
          try {
            const res = await fetch(`/api/places?input=${encodeURIComponent(value)}`);
            const data = await res.json();
            setPredictions(data.predictions ?? []);
            setShowPredictions((data.predictions ?? []).length > 0);
          } catch {
            setPredictions([]);
          }
        }, 350);
      } else {
        setPredictions([]);
        setShowPredictions(false);
      }
    }
  }

  async function selectPrediction(description: string, placeId: string) {
    setPredictions([]);
    setShowPredictions(false);
    setForm((prev) => ({ ...prev, address: description }));
    coordsRef.current = null;
    try {
      const res = await fetch(`/api/places/details?place_id=${encodeURIComponent(placeId)}`);
      const data = await res.json();
      if (res.ok && data.lat && data.lng) {
        const coords = { lat: data.lat, lng: data.lng };
        coordsRef.current = coords;
        const finalAddress = data.formatted_address || description;
        if (data.formatted_address) {
          setForm((prev) => ({ ...prev, address: finalAddress }));
        }
        // Calcular con coords ya resueltas, sin esperar al useEffect
        calculateDelivery(finalAddress, totalPrice, coords);
      }
    } catch {}
  }

  function handleDeliveryType(type: "DELIVERY" | "TAKEAWAY") {
    setDelivery({ status: "idle" });
    coordsRef.current = null;
    setPredictions([]);
    setShowPredictions(false);
    setForm((prev) => ({
      ...prev,
      deliveryType: type,
      paymentMethod: type === "DELIVERY" ? "TRANSFER" : prev.paymentMethod,
    }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!storeOpen) {
      setError("El local está cerrado en este momento.");
      return;
    }
    if (isDelivery && delivery.status === "loading") {
      setError("Esperá a que se calcule el costo de envío.");
      return;
    }
    if (isDelivery && delivery.status === "error") {
      setError("Verificá la dirección de entrega.");
      return;
    }
    if (isDelivery && delivery.status === "idle") {
      if (form.address.trim().length >= 5) {
        calculateDelivery(form.address, totalPrice, undefined);
        setError("Calculando el costo de envío, intentá de nuevo en un momento.");
      } else {
        setError("Ingresá tu dirección de entrega.");
      }
      return;
    }
    if (form.paymentMethod === "TRANSFER") {
      setShowTransferModal(true);
      return;
    }
    confirmOrder();
  }

  function confirmOrder() {
    startTransition(async () => {
      const result = await createOrder(form, items, isDelivery ? (deliveryFee ?? 0) : 0);
      if (result.success) {
        router.push(`/orders/${result.orderId}?new=1`);
        clearCart();
      } else {
        setError(result.error);
      }
    });
  }

  if (!mounted || totalItems === 0) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 text-center gap-4">
        {!mounted ? (
          <span className="text-4xl animate-pulse">🛒</span>
        ) : (
          <>
            <span className="text-7xl">🛒</span>
            <h2 className="text-xl font-bold text-gray-700">Tu carrito está vacío</h2>
            <p className="text-gray-400 text-sm">
              Todavía no agregaste nada. ¡Mirá el menú y elegí lo que se te antoje!
            </p>
            <Link
              href="/"
              className="mt-2 bg-brand-500 hover:bg-brand-600 text-white px-6 py-3 rounded-xl font-semibold transition"
            >
              Ver el menú
            </Link>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6">
      <h1 className="text-2xl font-bold text-gray-800 mb-6">Tu pedido</h1>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Columna izquierda: ítems */}
        <div className="flex-1">
          <div className="bg-white rounded-2xl shadow-sm p-4">
            {items.map((item) => (
              <CartItemRow
                key={`${item.product.id}-${item.note ?? ""}`}
                item={item}
                onAdd={() => addToCart(item.product, item.note, item.unitPrice)}
                onDecrement={() => decrementFromCart(item.product.id, item.note)}
                onRemove={() => removeFromCart(item.product.id, item.note)}
                onUpdate={(note, unitPrice) => updateItem(item.product.id, item.note, note, unitPrice)}
                tartaFlavors={tartaFlavors}
                empanadasFlavors={empanadasFlavors}
              />
            ))}

            <div className="mt-4 pt-4 border-t border-gray-100 space-y-1.5">
              <div className="flex justify-between text-sm text-gray-500">
                <span>Subtotal ({totalItems} {totalItems === 1 ? "ítem" : "ítems"})</span>
                <span>${totalPrice.toLocaleString("es-AR", { minimumFractionDigits: 0 })}</span>
              </div>

              {isDelivery && (
                <div className="flex justify-between text-sm text-gray-500">
                  <span>Envío</span>
                  <span>
                    {delivery.status === "idle" && <span className="text-gray-400">Ingresá tu dirección</span>}
                    {delivery.status === "loading" && <span className="text-gray-400 animate-pulse">Calculando...</span>}
                    {delivery.status === "free" && <span className="text-green-600 font-semibold">¡Gratis! 🎉</span>}
                    {delivery.status === "calculated" && (
                      <span className="text-orange-500 font-medium">
                        ${delivery.fee.toLocaleString("es-AR")}
                        <span className="text-xs text-gray-400 ml-1">({delivery.distance_km} km)</span>
                      </span>
                    )}
                    {delivery.status === "error" && <span className="text-red-400 text-xs">{delivery.message}</span>}
                  </span>
                </div>
              )}

              <div className="flex justify-between text-base font-bold text-gray-800 pt-1">
                <span>Total</span>
                <span className="text-brand-600">
                  ${orderTotal.toLocaleString("es-AR", { minimumFractionDigits: 0 })}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Columna derecha: formulario checkout */}
        <div className="lg:w-96">
          <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-sm p-4 space-y-4">

            {!storeOpen && (
              <div className="bg-red-50 border border-red-200 rounded-2xl px-4 py-4 text-center">
                <p className="text-2xl mb-1">🔒</p>
                <p className="text-sm font-bold text-red-700">El local está cerrado</p>
                <p className="text-xs text-red-500 mt-1">Podrás hacer tu pedido durante el horario de atención:</p>
                <p className="text-xs font-semibold text-red-700 mt-1">{storeHoursLabel}</p>
              </div>
            )}

            <div>
              <p className="text-xs font-medium text-gray-500 mb-2">Tipo de entrega *</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleDeliveryType("DELIVERY")}
                  className={`rounded-2xl py-3 px-3 text-sm font-semibold border-2 transition flex flex-col items-center gap-1 ${
                    isDelivery
                      ? "border-brand-500 bg-brand-50 text-brand-600"
                      : "border-gray-200 text-gray-600 hover:border-brand-300"
                  }`}
                >
                  <span className="text-xl">🛵</span>
                  <span>Delivery</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeliveryType("TAKEAWAY")}
                  className={`rounded-2xl py-3 px-3 text-sm font-semibold border-2 transition flex flex-col items-center gap-1 ${
                    !isDelivery
                      ? "border-brand-500 bg-brand-50 text-brand-600"
                      : "border-gray-200 text-gray-600 hover:border-brand-300"
                  }`}
                >
                  <span className="text-xl">🏪</span>
                  <span>Take away</span>
                  <span className="text-xs font-normal opacity-70">{TAKEAWAY_ADDRESS}</span>
                </button>
              </div>
            </div>

            <h2 className="text-base font-bold text-gray-700">
              {isDelivery ? "Datos de entrega" : "Tus datos"}
            </h2>

            {!session && (
              <Field label="Nombre completo *">
                <input
                  name="customerName"
                  required
                  placeholder="Juan García"
                  value={form.customerName}
                  onChange={handleField}
                  className={inputCls}
                />
              </Field>
            )}

            <Field label="Teléfono de contacto *">
              <input
                name="phone"
                required
                type="tel"
                placeholder="11 1234-5678"
                value={form.phone}
                onChange={handleField}
                className={inputCls}
              />
            </Field>

            {isDelivery && (
              <>
                <Field label="Dirección *">
                  <div className="relative">
                    <input
                      name="address"
                      required
                      autoComplete="off"
                      placeholder="Av. Alem 1234"
                      value={form.address}
                      onChange={handleField}
                      onBlur={() => setTimeout(() => setShowPredictions(false), 150)}
                      className={inputCls}
                    />
                    {showPredictions && predictions.length > 0 && (
                      <ul className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
                        {predictions.map((p) => (
                          <li
                            key={p.place_id}
                            onMouseDown={() => selectPrediction(p.description, p.place_id)}
                            className="px-3 py-2.5 text-sm text-gray-700 hover:bg-brand-50 cursor-pointer border-b border-gray-100 last:border-0"
                          >
                            📍 {p.description.split(",")[0]}
                            <span className="text-xs text-gray-400 ml-1">{p.description.split(",").slice(1).join(",")}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </Field>

                {/* Feedback de envío inline */}
                {delivery.status !== "idle" && (
                  <div className={`rounded-xl px-3 py-2.5 text-sm flex items-center gap-2 ${
                    delivery.status === "free" ? "bg-green-50 text-green-700" :
                    delivery.status === "calculated" ? "bg-orange-50 text-orange-700" :
                    delivery.status === "error" ? "bg-red-50 text-red-500" :
                    "bg-gray-50 text-gray-400"
                  }`}>
                    {delivery.status === "loading" && <><span className="animate-spin">⏳</span> Calculando costo de envío...</>}
                    {delivery.status === "free" && <>{delivery.reason}</>}
                    {delivery.status === "calculated" && <>🛵 Envío: <strong>${delivery.fee.toLocaleString("es-AR")}</strong> ({delivery.distance_km} km)</>}
                    {delivery.status === "error" && <>⚠️ {delivery.message}</>}
                  </div>
                )}

                <Field label="Piso / Depto">
                  <input
                    name="apartment"
                    placeholder="3° B"
                    value={form.apartment}
                    onChange={handleField}
                    className={inputCls}
                  />
                </Field>

                <Field label="Aclaraciones para el repartidor">
                  <textarea
                    name="notes"
                    rows={2}
                    placeholder="Timbre roto, llamar al llegar..."
                    value={form.notes}
                    onChange={handleField}
                    className={`${inputCls} resize-none`}
                  />
                </Field>
              </>
            )}

            {!isDelivery && (
              <div className="bg-brand-50 border border-brand-100 rounded-2xl px-4 py-3 text-sm text-brand-700">
                <p className="font-semibold mb-0.5">📍 Punto de retiro</p>
                <p>{TAKEAWAY_ADDRESS}</p>
              </div>
            )}

            <Field label="Método de pago *">
              {isDelivery ? (
                <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm text-gray-600">
                  <span>🏦</span>
                  <span>Transferencia bancaria</span>
                </div>
              ) : (
                <select
                  name="paymentMethod"
                  value={form.paymentMethod}
                  onChange={handleField}
                  className={inputCls}
                >
                  <option value="TRANSFER">🏦 Transferencia bancaria</option>
                  <option value="CASH">💵 Efectivo en el local</option>
                </select>
              )}
            </Field>

            {error && (
              <p className="text-sm text-red-500 bg-red-50 rounded-xl px-3 py-2">{error}</p>
            )}

            <button
              type="submit"
              disabled={isPending || delivery.status === "loading"}
              className="w-full bg-brand-500 hover:bg-brand-600 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold py-3.5 rounded-xl transition text-base"
            >
              {isPending
                ? "Confirmando pedido..."
                : `Confirmar pedido · $${orderTotal.toLocaleString("es-AR", { minimumFractionDigits: 0 })}`}
            </button>
          </form>
        </div>
      </div>

      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-6 space-y-5">
            <div className="text-center">
              <span className="text-4xl">🏦</span>
              <h2 className="text-lg font-bold text-gray-800 mt-2">Pago por transferencia</h2>
              <p className="text-sm text-gray-500 mt-1">Realizá la transferencia antes de confirmar el pedido.</p>
            </div>

            <div className="bg-gray-50 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-gray-400">Alias</p>
                <p className="text-base font-bold text-gray-800 tracking-wide">{ALIAS}</p>
              </div>
              <button
                onClick={() => navigator.clipboard.writeText(ALIAS)}
                className="text-xs bg-brand-100 text-brand-600 font-semibold px-3 py-1.5 rounded-xl hover:bg-brand-200 transition"
              >
                Copiar
              </button>
            </div>

            <div className="bg-brand-50 rounded-2xl px-4 py-3 space-y-1">
              <div className="flex items-center justify-between">
                <p className="text-sm text-gray-500">Subtotal</p>
                <p className="text-sm font-medium text-gray-700">${totalPrice.toLocaleString("es-AR", { minimumFractionDigits: 0 })}</p>
              </div>
              {isDelivery && deliveryFee !== null && deliveryFee > 0 && (
                <div className="flex items-center justify-between">
                  <p className="text-sm text-gray-500">Envío</p>
                  <p className="text-sm font-medium text-gray-700">${deliveryFee.toLocaleString("es-AR")}</p>
                </div>
              )}
              {isDelivery && delivery.status === "free" && (
                <div className="flex items-center justify-between">
                  <p className="text-sm text-gray-500">Envío</p>
                  <p className="text-sm font-semibold text-green-600">¡Gratis!</p>
                </div>
              )}
              <div className="flex items-center justify-between pt-1 border-t border-brand-100">
                <p className="text-sm text-gray-500">Total a transferir</p>
                <p className="text-xl font-bold text-brand-600">${orderTotal.toLocaleString("es-AR", { minimumFractionDigits: 0 })}</p>
              </div>
            </div>

            <div className="flex gap-3 pt-1">
              <button
                onClick={() => setShowTransferModal(false)}
                className="flex-1 border border-gray-300 text-gray-600 rounded-2xl py-3 text-sm font-medium hover:bg-gray-50 transition"
              >
                Cancelar
              </button>
              <button
                onClick={() => { setShowTransferModal(false); confirmOrder(); }}
                disabled={isPending}
                className="flex-1 bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white rounded-2xl py-3 text-sm font-bold transition"
              >
                {isPending ? "Confirmando..." : "Ya transferí ✔️"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const inputCls =
  "w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-gray-50";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-medium text-gray-500">{label}</label>
      {children}
    </div>
  );
}
