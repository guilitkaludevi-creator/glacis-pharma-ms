"use client";

import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
} from "lucide-react";
import type { AlertLevel } from "@/lib/types";

const CONFIG: Record<
  AlertLevel,
  { label: string; dot: string; className: string; Icon: typeof CheckCircle2 }
> = {
  rupture: {
    label: "Rupture",
    dot: "bg-rose-600",
    className:
      "bg-rose-500/20 text-rose-950 border-rose-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_4px_12px_rgba(244,63,94,0.16)]",
    Icon: AlertOctagon,
  },
  critique: {
    label: "Commander aujourd'hui",
    dot: "bg-rose-500",
    className:
      "bg-rose-500/16 text-rose-950 border-rose-300/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_4px_12px_rgba(244,63,94,0.12)]",
    Icon: ShieldAlert,
  },
  a_commander: {
    label: "À commander",
    dot: "bg-amber-500",
    className:
      "bg-amber-400/22 text-amber-950 border-amber-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]",
    Icon: AlertTriangle,
  },
  peremption_proche: {
    label: "Péremption proche",
    dot: "bg-orange-500",
    className:
      "bg-orange-400/22 text-orange-950 border-orange-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]",
    Icon: Clock,
  },
  ok: {
    label: "Stock optimal",
    dot: "bg-teal-500",
    className:
      "bg-teal-400/20 text-teal-950 border-teal-300/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]",
    Icon: CheckCircle2,
  },
  termine: {
    label: "Terminé",
    dot: "bg-slate-400",
    className:
      "bg-white/55 text-slate-700 border-white/80",
    Icon: CheckCircle2,
  },
};

export function AlertBadge({ level }: { level: AlertLevel }) {
  const { label, className, Icon } = CONFIG[level];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums border backdrop-blur-md whitespace-nowrap shrink-0 ${className}`}
    >
      <Icon className="size-3.5 shrink-0" />
      {label}
    </span>
  );
}
