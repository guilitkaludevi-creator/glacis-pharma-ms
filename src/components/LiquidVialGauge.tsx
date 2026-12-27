"use client";

import { motion, useReducedMotion } from "motion/react";
import {
  formatContainerPlural,
  formatUnitShort,
  resolveCategory,
} from "@/lib/categories";
import type {
  AlertLevel,
  ContainerLabel,
  ProductCategory,
  VolumeUnit,
} from "@/lib/types";

interface LiquidVialGaugeProps {
  openedRemainingMl: number;
  bottleVolumeMl: number;
  sealedBottles: number;
  alertLevel: AlertLevel;
  category?: ProductCategory;
  containerLabel?: ContainerLabel;
  unit?: VolumeUnit;
}

const LIQUID_COLORS: Record<AlertLevel, string> = {
  rupture: "from-rose-500/85 via-rose-400/80 to-rose-300/85",
  critique: "from-rose-500/80 via-orange-400/75 to-amber-300/80",
  a_commander: "from-amber-500/80 via-amber-400/75 to-yellow-200/85",
  peremption_proche: "from-orange-500/80 via-amber-400/75 to-amber-200/85",
  ok: "from-sky-500/80 via-cyan-400/75 to-teal-300/85",
  termine: "from-slate-400/70 to-slate-300/75",
};

export function LiquidVialGauge({
  openedRemainingMl,
  bottleVolumeMl,
  sealedBottles,
  alertLevel,
  category,
  containerLabel,
  unit = "ml",
}: LiquidVialGaugeProps) {
  const catMeta = resolveCategory(category, unit);
  const shouldReduceMotion = useReducedMotion();
  const isLiquid = catMeta.id === "liquide";
  const displayUnit: VolumeUnit = isLiquid ? "ml" : "unite";

  const ratio =
    bottleVolumeMl > 0
      ? Math.max(0, Math.min(1, openedRemainingMl / bottleVolumeMl))
      : 0;
  const pct = Math.round(ratio * 100);
  const sealedLabel = formatContainerPlural(
    sealedBottles,
    catMeta.id,
    containerLabel || catMeta.containerLabel
  );

  return (
    <div className="flex items-center gap-3.5">
      {isLiquid ? (
        /* Refracting Glass Bottle Vial */
        <div
          className="relative w-11 h-16 flex flex-col items-center shrink-0"
          title={`Flacon ouvert : ${formatUnitShort(
            openedRemainingMl,
            displayUnit,
            catMeta.id
          )} / ${formatUnitShort(bottleVolumeMl, displayUnit, catMeta.id)} (${pct}%)`}
        >
          <div className="w-5 h-2.5 rounded-t-md bg-gradient-to-b from-white/95 to-white/60 border border-white shadow-[0_1px_2px_rgba(15,42,74,0.12)]" />
          <div className="w-3.5 h-1 bg-white/55 border-x border-white/80" />
          <div className="relative w-10 h-12 rounded-2xl overflow-hidden bg-gradient-to-br from-white/55 via-white/25 to-sky-100/35 border border-white/85 shadow-[inset_0_1px_3px_rgba(255,255,255,0.95),inset_0_-2px_4px_rgba(14,48,82,0.08),0_8px_18px_-6px_rgba(14,48,82,0.18)]">
            <motion.div
              initial={false}
              animate={{ scaleY: ratio }}
              style={{ transformOrigin: "bottom" }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { type: "spring", bounce: 0, duration: 0.42 }
              }
              className={`absolute inset-x-0 bottom-0 h-full bg-gradient-to-t ${LIQUID_COLORS[alertLevel]}`}
            >
              <div className="h-[2px] w-full bg-white/85 shadow-[0_0_6px_rgba(255,255,255,0.9)]" />
            </motion.div>
            <div className="pointer-events-none absolute inset-y-1.5 left-1 w-1.5 rounded-full bg-gradient-to-b from-white/90 via-white/40 to-white/10" />
            <div className="pointer-events-none absolute inset-y-2 right-0.5 w-0.5 rounded-full bg-white/55" />
            <span className="relative z-10 flex size-full items-center justify-center text-[10px] font-bold tabular-nums text-slate-950 drop-shadow-[0_1px_2px_rgba(255,255,255,0.95)]">
              {pct}%
            </span>
          </div>
        </div>
      ) : (
        /* Translucent Glass Box / Pack Gauge for tablets, pads, compresses, consumables */
        <div
          className="relative w-12 h-14 flex flex-col items-center justify-end shrink-0"
          title={`Entamé : ${formatUnitShort(
            openedRemainingMl,
            displayUnit,
            catMeta.id
          )} / ${formatUnitShort(bottleVolumeMl, displayUnit, catMeta.id)} (${pct}%)`}
        >
          <div className="relative w-11 h-12 rounded-xl overflow-hidden bg-gradient-to-br from-white/60 via-white/30 to-sky-100/35 border border-white/85 shadow-[inset_0_1px_3px_rgba(255,255,255,0.95),0_8px_18px_-6px_rgba(14,48,82,0.16)]">
            <motion.div
              initial={false}
              animate={{ scaleY: ratio }}
              style={{ transformOrigin: "bottom" }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { type: "spring", bounce: 0, duration: 0.42 }
              }
              className={`absolute inset-x-0 bottom-0 h-full bg-gradient-to-t ${LIQUID_COLORS[alertLevel]}`}
            >
              <div className="h-[2px] w-full bg-white/85" />
            </motion.div>
            <div className="pointer-events-none absolute inset-x-2 top-1.5 h-1 rounded-full bg-white/60" />
            <span className="relative z-10 flex size-full items-center justify-center text-[10px] font-bold tabular-nums text-slate-950 drop-shadow-[0_1px_2px_rgba(255,255,255,0.95)]">
              {pct}%
            </span>
          </div>
        </div>
      )}

      {/* Volume / Units + Sealed Reserve Pills */}
      <div className="flex flex-col gap-1.5 min-w-0">
        <div className="text-xs font-medium text-slate-700 tabular-nums">
          {isLiquid ? "Ouvert :" : "Entamé :"}{" "}
          <strong className="font-bold text-slate-950">
            {formatUnitShort(openedRemainingMl, displayUnit, catMeta.id)}
          </strong>{" "}
          <span className="text-slate-600">
            / {formatUnitShort(bottleVolumeMl, displayUnit, catMeta.id)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border backdrop-blur-md ${
              sealedBottles > 0
                ? "bg-white/60 text-sky-950 border-white/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]"
                : "bg-rose-500/14 text-rose-900 border-rose-300/60"
            }`}
          >
            <span
              className={`size-1.5 rounded-full ${
                sealedBottles > 0 ? "bg-sky-500" : "bg-rose-500"
              }`}
            />
            +{sealedBottles} {sealedLabel} {sealedBottles > 1 ? "neufs" : "neuf"}
          </span>
        </div>
      </div>
    </div>
  );
}
