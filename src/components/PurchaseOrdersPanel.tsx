"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileDown,
  PackageCheck,
  Send,
  Sparkles,
} from "lucide-react";
import { formatFrDate } from "@/lib/calculator";
import { formatContainerPlural, formatUnitShort } from "@/lib/categories";
import { downloadPurchaseOrderPdf } from "@/lib/purchase-orders";
import type { PurchaseOrderRecord, PurchaseOrderStatus } from "@/lib/types";

interface PurchaseOrdersPanelProps {
  orders: PurchaseOrderRecord[];
  establishmentName: string;
  onUpdateStatus: (
    order: PurchaseOrderRecord,
    nextStatus: PurchaseOrderStatus
  ) => Promise<void>;
  onTriggerAutoCheck: () => Promise<void>;
}

const STATUS_STYLE: Record<
  PurchaseOrderStatus,
  { label: string; className: string }
> = {
  auto_generated: {
    label: "Généré automatiquement",
    className: "bg-sky-500/15 text-sky-950 border-sky-400/40",
  },
  sent: {
    label: "Envoyé à la pharmacie",
    className: "bg-amber-400/20 text-amber-950 border-amber-400/45",
  },
  received: {
    label: "Réceptionné",
    className: "bg-teal-400/20 text-teal-950 border-teal-400/40",
  },
  cancelled: {
    label: "Annulé",
    className: "bg-slate-400/15 text-slate-700 border-slate-300/50",
  },
};

export function PurchaseOrdersPanel({
  orders,
  establishmentName,
  onUpdateStatus,
  onTriggerAutoCheck,
}: PurchaseOrdersPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const shouldReduceMotion = useReducedMotion();

  async function copyOrderText(order: PurchaseOrderRecord) {
    const lines = [
      `BON DE COMMANDE PHARMACIE — ${order.reference}`,
      `Établissement : ${establishmentName}`,
      `Pharmacie : ${order.pharmacyName}`,
      `Priorité : ${order.urgency === "urgent" ? "URGENTE" : "ANTICIPATION"}`,
      "------------------------------------------------------------",
      ...order.items.map(
        (i) =>
          `• ${i.residentName} (${i.unitName}) : ${i.medicationName} [${
            i.cipCode || "Sans CIP"
          }] — ${i.bottleVolumeValue} ${i.bottleVolumeUnit} — Qté : ${
            i.bottlesToOrder
          } flacon(s) (rupture prévue le ${formatFrDate(i.estimatedStockoutDate)})`
      ),
      "------------------------------------------------------------",
      `Total : ${order.totalBottles} flacon(s)`,
    ];
    await navigator.clipboard.writeText(lines.join("\n"));
    setCopiedId(order.id);
    setTimeout(() => setCopiedId(null), 2500);
  }

  async function changeStatus(
    order: PurchaseOrderRecord,
    next: PurchaseOrderStatus
  ) {
    setBusyId(order.id);
    try {
      await onUpdateStatus(order, next);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="liquid-glass rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-600" />
            Bons de commande générés automatiquement (anticipation des ruptures)
          </h2>
          <p className="text-xs text-slate-600">
            Dès qu&apos;un traitement approche sa date limite de recommande, un
            bon de commande PDF prêt à l&apos;envoi est généré automatiquement sans
            doublonner les commandes déjà en cours.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onTriggerAutoCheck()}
          className="liquid-btn glass-primary-button px-4 py-2.5 rounded-full text-white text-xs font-semibold shrink-0"
        >
          Vérifier &amp; générer maintenant
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="liquid-glass rounded-[28px] p-10 text-center text-sm text-slate-700">
          Aucun bon de commande en attente : tous les stocks sont confortables.
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const st = STATUS_STYLE[order.status];
            return (
              <article
                key={order.id}
                className="liquid-glass rounded-[28px] p-5 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-slate-900 tabular-nums">
                        {order.reference}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${st.className}`}
                      >
                        {st.label}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                          order.urgency === "urgent"
                            ? "bg-rose-500/15 text-rose-900 border border-rose-400/40"
                            : "bg-teal-500/12 text-teal-900 border border-teal-400/35"
                        }`}
                      >
                        {order.urgency === "urgent"
                          ? "Urgent"
                          : "Anticipation"}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600">
                      {order.pharmacyName} · Généré le{" "}
                      {formatFrDate(order.generatedAt.slice(0, 10))} ·{" "}
                      {order.triggerReason}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void downloadPurchaseOrderPdf(order, establishmentName)
                      }
                      className="liquid-btn glass-dark-button inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-white text-xs font-semibold"
                    >
                      <FileDown className="size-3.5" />
                      Télécharger PDF
                    </button>

                    <button
                      type="button"
                      onClick={() => void copyOrderText(order)}
                      className="liquid-btn glass-pill-button inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-slate-900 text-xs font-semibold"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        {copiedId === order.id ? (
                          <motion.span
                            key="copied"
                            initial={
                              shouldReduceMotion
                                ? { opacity: 1 }
                                : { opacity: 0, scale: 0.95 }
                            }
                            animate={{ opacity: 1, scale: 1 }}
                            exit={
                              shouldReduceMotion
                                ? { opacity: 0 }
                                : { opacity: 0, scale: 0.95 }
                            }
                            transition={{
                              duration: 0.14,
                              ease: [0.23, 1, 0.32, 1],
                            }}
                            className="inline-flex items-center gap-1.5 text-teal-800"
                          >
                            <Check className="size-3.5 text-teal-600" />
                            Copié
                          </motion.span>
                        ) : (
                          <motion.span
                            key="copy"
                            initial={
                              shouldReduceMotion
                                ? { opacity: 1 }
                                : { opacity: 0, scale: 0.95 }
                            }
                            animate={{ opacity: 1, scale: 1 }}
                            exit={
                              shouldReduceMotion
                                ? { opacity: 0 }
                                : { opacity: 0, scale: 0.95 }
                            }
                            transition={{
                              duration: 0.14,
                              ease: [0.23, 1, 0.32, 1],
                            }}
                            className="inline-flex items-center gap-1.5"
                          >
                            <ClipboardCopy className="size-3.5" />
                            Copier texte
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </button>

                    {order.status === "auto_generated" && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void changeStatus(order, "sent")}
                        className="liquid-btn glass-primary-button inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-white text-xs font-semibold disabled:opacity-50"
                      >
                        <Send className="size-3.5" />
                        Marquer envoyé
                      </button>
                    )}

                    {(order.status === "auto_generated" ||
                      order.status === "sent") && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void changeStatus(order, "received")}
                        className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-teal-600/90 hover:bg-teal-700 border border-teal-300/60 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
                      >
                        <PackageCheck className="size-3.5" />
                        Marquer réceptionné
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {order.items.map((item, idx) => {
                    const contLabel = formatContainerPlural(
                      item.bottlesToOrder,
                      undefined,
                      item.containerLabel
                    );
                    return (
                    <div
                      key={`${order.id}-${idx}`}
                      className="liquid-glass-subtle rounded-2xl p-3 space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {item.residentName}
                        </span>
                        <span className="font-bold text-sky-900 tabular-nums">
                          {item.bottlesToOrder} {contLabel}
                        </span>
                      </div>
                      <div className="text-slate-700 font-medium">
                        {item.medicationName}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center justify-between tabular-nums">
                        <span>
                          {formatUnitShort(
                            item.bottleVolumeValue,
                            item.bottleVolumeUnit,
                            item.containerLabel === "paquet"
                              ? "protection"
                              : /compresse|pansement/i.test(item.medicationName)
                              ? "pansement"
                              : item.bottleVolumeUnit === "unite"
                              ? "comprime"
                              : "liquide"
                          )}
                        </span>
                        <span>
                          Rupture : {formatFrDate(item.estimatedStockoutDate)} (
                          {item.currentRemainingDays} j)
                        </span>
                      </div>
                    </div>
                    );
                  })}
                </div>

                {order.receivedAt && (
                  <div className="inline-flex items-center gap-1.5 text-xs text-teal-800 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Réceptionné le {formatFrDate(order.receivedAt.slice(0, 10))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
