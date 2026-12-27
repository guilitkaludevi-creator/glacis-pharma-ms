"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertOctagon,
  ArrowDownWideNarrow,
  BellRing,
  Building2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ClipboardPlus,
  Clock,
  Droplets,
  FileDown,
  FileUp,
  LogOut,
  PackageCheck,
  Pencil,
  Pill,
  Plus,
  Search,
  Settings2,
  ShoppingCart,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { formatFrDate } from "@/lib/calculator";
import { extractTextFromBrowserFile } from "@/lib/browser-pdf";
import {
  formatContainerPlural,
  formatUnitShort,
  resolveCategory,
} from "@/lib/categories";
import {
  parseNetvieExportText,
  type ParsedDeliveryNote,
} from "@/lib/parsers";
import { downloadPurchaseOrderPdf } from "@/lib/purchase-orders";
import {
  isPlaceholderRoster,
  mergeWithRealMasResidents,
} from "@/lib/residents-seed";
import type {
  AlertLevel,
  AutomationLog,
  DeliveryNoteRecord,
  EstablishmentMember,
  EstablishmentSettings,
  MemberRole,
  PurchaseOrderRecord,
  PurchaseOrderStatus,
  Resident,
  StockMode,
  TreatmentView,
  UpsertTreatmentInput,
} from "@/lib/types";
import { AlertBadge } from "./AlertBadge";
import { BdpmSearchPanel } from "./BdpmSearchPanel";
import { IngestionPanel } from "./IngestionPanel";
import { InitialStockPanel } from "./InitialStockPanel";
import { LiquidVialGauge } from "./LiquidVialGauge";
import { PurchaseOrdersPanel } from "./PurchaseOrdersPanel";
import { SettingsPanel } from "./SettingsPanel";
import { SimulatorPanel } from "./SimulatorPanel";

export type TabId =
  | "residents"
  | "initial"
  | "general"
  | "orders"
  | "bdpm"
  | "simulator"
  | "settings";
export type GeneralSortMode = "urgency" | "alpha" | "quantity";

const APPLE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const SHEET_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

const ALERT_PRIORITY: Record<AlertLevel, number> = {
  rupture: 0,
  critique: 1,
  a_commander: 2,
  peremption_proche: 3,
  ok: 4,
  termine: 5,
};

const TAB_TITLES: Record<TabId, { title: string; subtitle: string }> = {
  residents: {
    title: "Fiches résidents — 3 unités",
    subtitle: "Ouvrez un résident pour consulter ou ajouter ses prescriptions",
  },
  initial: {
    title: "Stock initial",
    subtitle:
      "Saisie des stocks initiaux de médicaments et consommables (par résident ou stock général)",
  },
  general: {
    title: "Stock général MAS",
    subtitle:
      "Vue globale triée par urgence, quantité restante ou ordre alphabétique",
  },
  orders: {
    title: "Commandes & Imports NETSoins / BL",
    subtitle:
      "Bons de commande PDF automatiques, imports NETSoins et bons de livraison",
  },
  bdpm: {
    title: "Référentiel Médicaments BDPM",
    subtitle:
      "Base officielle ANSM / data.gouv.fr (Licence Ouverte 2.0 Etalab — mise à jour quotidienne)",
  },
  simulator: {
    title: "Calculateur rapide",
    subtitle: "Calcul par résident ou pour le stock général MAS",
  },
  settings: {
    title: "Réglages établissement",
    subtitle: "Délais pharmacie, fiches résidents des 3 unités et équipe",
  },
};

export interface PharmaDashboardViewProps {
  userEmail: string;
  userDisplayName: string;
  currentUserRole: MemberRole;
  settings: EstablishmentSettings;
  residents: Resident[];
  treatments: TreatmentView[];
  deliveryNotes: DeliveryNoteRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  logs: AutomationLog[];
  members: EstablishmentMember[];
  errorMsg: string | null;
  toast: string | null;
  initialTab?: TabId;
  onSignOut: () => void;
  onIngestDeliveryNote: (
    parsed: ParsedDeliveryNote,
    fileName: string
  ) => Promise<string>;
  onIngestNetvieInputs: (
    inputs: UpsertTreatmentInput[],
    fileName: string
  ) => Promise<string>;
  onTriggerAutoOrderCheck: () => Promise<void>;
  onUpdateOrderStatus: (
    order: PurchaseOrderRecord,
    nextStatus: PurchaseOrderStatus
  ) => Promise<void>;
  onDeleteTreatment: (id: string) => Promise<void>;
  onConsumePrnDose?: (treatment: TreatmentView) => Promise<void>;
  onSaveTreatment: (input: UpsertTreatmentInput) => Promise<void>;
  onSaveInitialStock: (input: UpsertTreatmentInput) => Promise<void>;
  onSaveResident?: (params: {
    residentId?: string;
    existingCreatedAt?: string;
    fullName: string;
    unitName: string;
    roomNumber?: string | null;
  }) => Promise<void>;
  onSaveSettings: (
    patch: Partial<
      Pick<
        EstablishmentSettings,
        | "name"
        | "pharmacyName"
        | "defaultPharmacyLeadDays"
        | "defaultSafetyMarginDays"
        | "autoOrderLeadTriggerDays"
      >
    >
  ) => Promise<void>;
  onAddMember: (params: {
    memberUid: string;
    email: string;
    displayName: string;
    role: MemberRole;
  }) => Promise<void>;
  onResetRealExamples: () => Promise<void>;
  onClearAllTreatments: () => Promise<void>;
}

function getWorstAlertLevel(items: TreatmentView[]): AlertLevel {
  if (items.length === 0) return "ok";
  return items.reduce<AlertLevel>(
    (best, cur) =>
      ALERT_PRIORITY[cur.forecast.alertLevel] < ALERT_PRIORITY[best]
        ? cur.forecast.alertLevel
        : best,
    items[0].forecast.alertLevel
  );
}

function triggerTactileTap() {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(8);
    } catch {
      // ignore unsupported vibration contexts
    }
  }
}

function getRemainingRatio(t: TreatmentView): number {
  if (t.bottleVolumeMl <= 0) return 0;
  return (
    t.sealedBottles +
    Math.max(0, t.openedBottleRemainingMl) / t.bottleVolumeMl
  );
}

function TreatmentRowCard({
  t,
  title,
  subtitle,
  onDeleteTreatment,
  onConsumePrnDose,
}: {
  t: TreatmentView;
  title?: string;
  subtitle?: string;
  onDeleteTreatment: (id: string) => Promise<void>;
  onConsumePrnDose?: (treatment: TreatmentView) => Promise<void>;
}) {
  const catMeta = resolveCategory(t.category, t.bottleVolumeUnit);
  const dailyUnit = catMeta.id === "liquide" ? "ml" : "unite";
  const isPrn = t.stockMode === "si_besoin";
  const cmdWord = formatContainerPlural(
    t.forecast.recommendedOrderBottles,
    catMeta.id,
    t.containerLabel
  );

  return (
    <div className="liquid-glass-subtle rounded-2xl p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
      <div className="lg:col-span-4 space-y-1 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="text-sm font-bold text-slate-950 truncate">
            {title || t.medicationName}
          </span>
          {isPrn && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/30 border border-amber-500/50 text-amber-950 shrink-0">
              Si besoin · à part
            </span>
          )}
        </div>
        <div className="text-xs text-slate-700 tabular-nums">
          {subtitle ? `${subtitle} · ` : ""}
          {isPrn
            ? `Dose : ${formatUnitShort(
                t.dosePerAdminMl || t.dailyDoseMl,
                dailyUnit,
                catMeta.id
              )} / prise`
            : `${formatUnitShort(t.dailyDoseMl, dailyUnit, catMeta.id)}/jour · ${
                t.forecast.effectiveDaysPerBottle
              } j / ${catMeta.containerSingular}`}
        </div>
      </div>

      <div className="lg:col-span-3">
        <LiquidVialGauge
          openedRemainingMl={t.openedBottleRemainingMl}
          bottleVolumeMl={t.bottleVolumeMl}
          sealedBottles={t.sealedBottles}
          alertLevel={t.forecast.alertLevel}
          category={catMeta.id}
          containerLabel={t.containerLabel}
          unit={t.bottleVolumeUnit}
        />
      </div>

      <div className="lg:col-span-3 flex items-center justify-between gap-2 text-xs tabular-nums">
        {isPrn ? (
          <>
            <div>
              <div className="text-base font-bold text-slate-950">
                {t.forecast.remainingDoses} prise
                {t.forecast.remainingDoses > 1 ? "s" : ""}
              </div>
              <div className="text-[11px] text-slate-600">en réserve</div>
            </div>
            <div className="text-right">
              <div className="font-semibold text-amber-900">À la demande</div>
              {onConsumePrnDose && t.forecast.remainingDoses > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    triggerTactileTap();
                    void onConsumePrnDose(t);
                  }}
                  className="mt-1 liquid-btn px-2.5 py-1 rounded-full bg-amber-400/35 hover:bg-amber-400/50 border border-amber-500/55 text-[11px] font-bold text-amber-950"
                >
                  −1 prise
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="text-base font-bold text-slate-950">
                {t.forecast.totalRemainingDays} j
              </div>
              <div className="text-[11px] text-slate-600">restants</div>
            </div>
            <div className="text-right">
              <div className="font-semibold text-slate-900">
                Fin {formatFrDate(t.forecast.stockoutDate)}
              </div>
              <div className="text-[11px] text-slate-600">
                Cmd {formatFrDate(t.forecast.reorderDate)}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="lg:col-span-2 flex lg:flex-col items-center lg:items-end justify-between gap-2">
        <AlertBadge level={t.forecast.alertLevel} />
        <div className="flex items-center gap-2">
          {t.forecast.alertLevel !== "ok" &&
            t.forecast.recommendedOrderBottles > 0 && (
              <span className="text-[11px] font-semibold text-slate-700 tabular-nums">
                +{t.forecast.recommendedOrderBottles} {cmdWord}
              </span>
            )}
          <button
            type="button"
            onClick={() => void onDeleteTreatment(t.id)}
            aria-label={`Supprimer ${t.medicationName}`}
            className="liquid-btn size-8 sm:size-7 rounded-full glass-pill-button flex items-center justify-center text-slate-500 hover:text-rose-700"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function PharmaDashboardView({
  userEmail,
  userDisplayName,
  currentUserRole,
  settings,
  residents,
  treatments,
  deliveryNotes,
  purchaseOrders,
  logs,
  members,
  errorMsg,
  toast,
  initialTab = "residents",
  onSignOut,
  onIngestDeliveryNote,
  onIngestNetvieInputs,
  onTriggerAutoOrderCheck,
  onUpdateOrderStatus,
  onDeleteTreatment,
  onConsumePrnDose,
  onSaveTreatment,
  onSaveInitialStock,
  onSaveResident,
  onSaveSettings,
  onAddMember,
  onResetRealExamples,
  onClearAllTreatments,
}: PharmaDashboardViewProps) {
  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  const [search, setSearch] = useState("");
  const shouldReduceMotion = useReducedMotion();

  // Per-resident state
  const [unitFilter, setUnitFilter] = useState<string>("all");
  const [residentViewMode, setResidentViewMode] = useState<
    "all" | "with_rx" | "alerts"
  >("all");
  const [expandedResidents, setExpandedResidents] = useState<Set<string>>(
    () => new Set()
  );

  // Inline create/rename resident form state
  const [showResidentForm, setShowResidentForm] = useState(false);
  const [editingResident, setEditingResident] = useState<Resident | null>(null);
  const [resFormName, setResFormName] = useState("");
  const [resFormUnit, setResFormUnit] = useState("Unité 1");
  const [resFormRoom, setResFormRoom] = useState("");
  const [savingResident, setSavingResident] = useState(false);

  // Placeholder migration state
  const [migratingRoster, setMigratingRoster] = useState(false);
  const [importingResidentId, setImportingResidentId] = useState<string | null>(
    null
  );
  const [residentImportMsg, setResidentImportMsg] = useState<{
    residentId: string;
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const hasPlaceholderData = useMemo(
    () => isPlaceholderRoster(residents),
    [residents]
  );

  // General stock state (3 explicit sort modes + PRN filter)
  const [generalSort, setGeneralSort] = useState<GeneralSortMode>("urgency");
  const [generalUnitFilter, setGeneralUnitFilter] = useState<string>("all");
  const [generalModeFilter, setGeneralModeFilter] = useState<
    "all" | StockMode
  >("all");
  const [generalOnlyAlerts, setGeneralOnlyAlerts] = useState(false);
  const [expandedGeneralGroups, setExpandedGeneralGroups] = useState<
    Set<string>
  >(() => new Set());

  // Calculator & Stock initial prefill context
  const [calcTarget, setCalcTarget] = useState<{
    scope: "resident" | "general";
    unitName?: string;
    residentName?: string;
    key: number;
  }>({ scope: "resident", key: 0 });
  const [initialTarget, setInitialTarget] = useState<{
    scope: "resident" | "general";
    unitName?: string;
    residentName?: string;
    stockMode?: StockMode;
    key: number;
  }>({ scope: "resident", stockMode: "regulier", key: 0 });

  const mergedResidents = useMemo(
    () => mergeWithRealMasResidents(residents),
    [residents]
  );

  const unitNames = useMemo(() => {
    const set = new Set<string>(["Unité 1", "Unité 2", "Unité 3"]);
    for (const r of mergedResidents) {
      if (r.unitName && r.unitName !== "Stock général") {
        set.add(r.unitName);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "fr"));
  }, [mergedResidents]);

  const urgentOrders = useMemo(
    () =>
      treatments
        .filter(
          (t) =>
            t.forecast.alertLevel === "rupture" ||
            t.forecast.alertLevel === "critique" ||
            t.forecast.alertLevel === "a_commander"
        )
        .sort(
          (a, b) =>
            a.forecast.totalRemainingDays - b.forecast.totalRemainingDays
        ),
    [treatments]
  );

  const openPurchaseOrders = useMemo(
    () =>
      purchaseOrders.filter(
        (o) => o.status === "auto_generated" || o.status === "sent"
      ),
    [purchaseOrders]
  );

  const kpiMetrics = useMemo(() => {
    const criticalCount = treatments.filter(
      (t) =>
        t.forecast.alertLevel === "rupture" ||
        t.forecast.alertLevel === "critique"
    ).length;
    const anticipateCount = treatments.filter(
      (t) =>
        t.forecast.alertLevel === "a_commander" ||
        t.forecast.alertLevel === "peremption_proche"
    ).length;
    const prnCount = treatments.filter(
      (t) => t.stockMode === "si_besoin"
    ).length;
    const coveredResidents = new Set(
      treatments.map((t) => t.residentId)
    ).size;
    const openUnitsTotal = openPurchaseOrders.reduce(
      (sum, o) => sum + o.totalBottles,
      0
    );
    return {
      totalTracked: treatments.length,
      coveredResidents,
      criticalCount,
      anticipateCount,
      prnCount,
      openOrdersCount: openPurchaseOrders.length,
      openUnitsTotal,
    };
  }, [treatments, openPurchaseOrders]);

  const latestAutoOrder = purchaseOrders.find(
    (o) => o.status === "auto_generated"
  );

  // Group treatments by resident
  const residentGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const byResident = new Map<string, TreatmentView[]>();
    for (const t of treatments) {
      const list = byResident.get(t.residentId) || [];
      list.push(t);
      byResident.set(t.residentId, list);
    }

    // Build roster from merged residents (excluding Stock général)
    const roster = mergedResidents.filter(
      (r) => r.unitName !== "Stock général" && r.fullName !== "Stock général MAS"
    );

    const entries = roster.map((r) => {
      const items = (byResident.get(r.id) || []).sort(
        (a, b) =>
          ALERT_PRIORITY[a.forecast.alertLevel] -
            ALERT_PRIORITY[b.forecast.alertLevel] ||
          a.forecast.totalRemainingDays - b.forecast.totalRemainingDays
      );
      const regularItems = items.filter((i) => i.stockMode !== "si_besoin");
      const prnItems = items.filter((i) => i.stockMode === "si_besoin");
      const worstAlert = getWorstAlertLevel(items);
      const hasAlert = items.some(
        (i) =>
          i.forecast.alertLevel === "rupture" ||
          i.forecast.alertLevel === "critique" ||
          i.forecast.alertLevel === "a_commander"
      );
      return {
        resident: r,
        items,
        regularItems,
        prnItems,
        worstAlert,
        hasAlert,
      };
    });

    return entries
      .filter((e) => {
        if (unitFilter !== "all" && e.resident.unitName !== unitFilter) {
          return false;
        }
        if (residentViewMode === "with_rx" && e.items.length === 0) {
          return false;
        }
        if (residentViewMode === "alerts" && !e.hasAlert) {
          return false;
        }
        if (q) {
          const matchesRes =
            e.resident.fullName.toLowerCase().includes(q) ||
            e.resident.unitName.toLowerCase().includes(q) ||
            (e.resident.netvieId || "").toLowerCase().includes(q);
          const matchesMed = e.items.some((i) =>
            i.medicationName.toLowerCase().includes(q)
          );
          return matchesRes || matchesMed;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.hasAlert !== b.hasAlert) return a.hasAlert ? -1 : 1;
        if (a.items.length !== b.items.length) {
          return b.items.length - a.items.length;
        }
        const unitCmp = a.resident.unitName.localeCompare(
          b.resident.unitName,
          "fr"
        );
        if (unitCmp !== 0) return unitCmp;
        const roomA = parseInt(
          (a.resident.netvieId || "").replace(/\D/g, ""),
          10
        );
        const roomB = parseInt(
          (b.resident.netvieId || "").replace(/\D/g, ""),
          10
        );
        if (!Number.isNaN(roomA) && !Number.isNaN(roomB) && roomA !== roomB) {
          return roomA - roomB;
        }
        return a.resident.fullName.localeCompare(b.resident.fullName, "fr");
      });
  }, [mergedResidents, treatments, unitFilter, residentViewMode, search]);

  // Group treatments for Stock Général (separating regular stock vs "si besoin" separate stock)
  const generalProductGroups = useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = treatments.filter((t) => {
      if (generalUnitFilter !== "all" && t.unitName !== generalUnitFilter) {
        return false;
      }
      const mode: StockMode = t.stockMode ?? "regulier";
      if (generalModeFilter !== "all" && mode !== generalModeFilter) {
        return false;
      }
      if (generalOnlyAlerts) {
        const lvl = t.forecast.alertLevel;
        if (
          lvl !== "rupture" &&
          lvl !== "critique" &&
          lvl !== "a_commander" &&
          lvl !== "peremption_proche"
        ) {
          return false;
        }
      }
      if (q) {
        return (
          t.medicationName.toLowerCase().includes(q) ||
          t.residentName.toLowerCase().includes(q) ||
          t.unitName.toLowerCase().includes(q)
        );
      }
      return true;
    });

    const groupedMap = new Map<string, TreatmentView[]>();
    for (const t of filtered) {
      const mode: StockMode = t.stockMode ?? "regulier";
      const key = `${t.medicationName.trim()}::${mode}`;
      const arr = groupedMap.get(key) || [];
      arr.push(t);
      groupedMap.set(key, arr);
    }

    const groups = Array.from(groupedMap.entries()).map(([groupKey, items]) => {
      const sortedItems = [...items].sort(
        (a, b) =>
          ALERT_PRIORITY[a.forecast.alertLevel] -
            ALERT_PRIORITY[b.forecast.alertLevel] ||
          getRemainingRatio(a) - getRemainingRatio(b)
      );
      const totalContainers = items.reduce(
        (acc, i) => acc + getRemainingRatio(i),
        0
      );
      const totalRemainingBase = items.reduce(
        (acc, i) => acc + i.forecast.totalRemainingMl,
        0
      );
      const totalDoses = items.reduce(
        (acc, i) => acc + i.forecast.remainingDoses,
        0
      );
      const minDaysLeft = Math.min(
        ...items.map((i) => i.forecast.totalRemainingDays)
      );
      const minRemainingRatio = Math.min(...items.map(getRemainingRatio));
      const worstAlert = getWorstAlertLevel(items);
      const sample = items[0];
      const catMeta = resolveCategory(
        sample.category,
        sample.bottleVolumeUnit
      );

      return {
        key: groupKey,
        medicationName: sample.medicationName.trim(),
        stockMode: (sample.stockMode ?? "regulier") as StockMode,
        category: catMeta.id,
        containerLabel: sample.containerLabel || catMeta.containerLabel,
        unit: sample.bottleVolumeUnit,
        items: sortedItems,
        totalContainers: Number(totalContainers.toFixed(1)),
        totalRemainingBase: Number(totalRemainingBase.toFixed(1)),
        totalDoses,
        minDaysLeft: Number(minDaysLeft.toFixed(1)),
        minRemainingRatio,
        worstAlert,
      };
    });

    return groups.sort((a, b) => {
      if (generalSort === "alpha") {
        return a.medicationName.localeCompare(b.medicationName, "fr");
      }
      if (generalSort === "quantity") {
        return (
          a.totalContainers - b.totalContainers ||
          a.minRemainingRatio - b.minRemainingRatio
        );
      }
      // "urgency"
      return (
        ALERT_PRIORITY[a.worstAlert] - ALERT_PRIORITY[b.worstAlert] ||
        a.minDaysLeft - b.minDaysLeft
      );
    });
  }, [
    treatments,
    generalUnitFilter,
    generalModeFilter,
    generalOnlyAlerts,
    generalSort,
    search,
  ]);

  function toggleResidentExpand(id: string) {
    setExpandedResidents((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleGeneralGroupExpand(key: string) {
    setExpandedGeneralGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function openCalculatorFor(params: {
    scope: "resident" | "general";
    unitName?: string;
    residentName?: string;
  }) {
    setCalcTarget({ ...params, key: Date.now() });
    setActiveTab("simulator");
  }

  function openInitialStockFor(params: {
    scope: "resident" | "general";
    unitName?: string;
    residentName?: string;
    stockMode?: StockMode;
  }) {
    setInitialTarget({
      stockMode: "regulier",
      ...params,
      key: Date.now(),
    });
    setActiveTab("initial");
  }

  function openNewResidentForm() {
    setEditingResident(null);
    setResFormName("");
    setResFormUnit(
      unitFilter !== "all" ? unitFilter : unitNames[0] || "Unité 1"
    );
    setResFormRoom("");
    setShowResidentForm(true);
  }

  function openEditResidentForm(r: Resident) {
    setEditingResident(r);
    setResFormName(r.fullName);
    setResFormUnit(r.unitName);
    setResFormRoom(r.netvieId || "");
    setShowResidentForm(true);
  }

  async function handleResidentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!onSaveResident || !resFormName.trim()) return;
    setSavingResident(true);
    try {
      await onSaveResident({
        residentId: editingResident?.id,
        existingCreatedAt: editingResident?.createdAt,
        fullName: resFormName.trim(),
        unitName: resFormUnit,
        roomNumber: resFormRoom.trim() || null,
      });
      setShowResidentForm(false);
      setEditingResident(null);
    } finally {
      setSavingResident(false);
    }
  }

  async function handleDirectResidentFileImport(resident: Resident, file: File) {
    setImportingResidentId(resident.id);
    setResidentImportMsg(null);
    try {
      const rawText = await extractTextFromBrowserFile(file);
      const parsed = parseNetvieExportText(rawText, {
        targetResident: {
          fullName: resident.fullName,
          unitName: resident.unitName,
          netvieId: resident.netvieId,
        },
        knownResidents: mergedResidents,
        fileName: file.name,
      });
      if (parsed.length === 0) {
        throw new Error(
          `Aucune ligne reconnue pour ${resident.fullName} dans « ${file.name} » (.xlsx, .pdf, .csv, .json).`
        );
      }
      const msg = await onIngestNetvieInputs(parsed, file.name);
      setResidentImportMsg({ residentId: resident.id, type: "ok", text: msg });
    } catch (e) {
      setResidentImportMsg({
        residentId: resident.id,
        type: "err",
        text: e instanceof Error ? e.message : "Erreur d'import.",
      });
    } finally {
      setImportingResidentId(null);
    }
  }

  const navItems: Array<{
    id: TabId;
    label: string;
    shortLabel: string;
    Icon: typeof Users;
    badge?: number;
    badgeTone?: "rose" | "sky";
  }> = [
    {
      id: "residents",
      label: "Par résident",
      shortLabel: "Résidents",
      Icon: Users,
      badge: urgentOrders.length,
      badgeTone: "rose",
    },
    {
      id: "initial",
      label: "Stock initial",
      shortLabel: "Initial",
      Icon: ClipboardPlus,
    },
    {
      id: "general",
      label: "Stock général",
      shortLabel: "Général",
      Icon: Building2,
    },
    {
      id: "orders",
      label: "Commandes & BL",
      shortLabel: "Imports",
      Icon: ShoppingCart,
      badge: openPurchaseOrders.length,
      badgeTone: "sky",
    },
    {
      id: "bdpm",
      label: "BDPM Médicaments",
      shortLabel: "BDPM",
      Icon: Pill,
    },
    {
      id: "simulator",
      label: "Calculateur",
      shortLabel: "Calcul",
      Icon: Calculator,
    },
    {
      id: "settings",
      label: "Réglages",
      shortLabel: "Réglages",
      Icon: Settings2,
    },
  ];

  const currentMeta = TAB_TITLES[activeTab];

  return (
    <div className="relative z-10 min-h-dvh w-full max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 pt-[max(0.85rem,env(safe-area-inset-top,0px))] pb-[calc(6.4rem+env(safe-area-inset-bottom,0px))] lg:pt-4 lg:pb-8 flex gap-5">
      {/* FLOATING GLASS SIDEBAR */}
      <aside className="hidden lg:flex flex-col justify-between w-64 shrink-0 sticky top-4 h-[calc(100dvh-2rem)] glass-chrome rounded-[30px] p-4 z-20">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2 pt-1">
            <div className="size-10 rounded-2xl bg-gradient-to-br from-sky-400 via-cyan-400 to-teal-500 border border-white/90 shadow-md shadow-sky-500/20 flex items-center justify-center text-white shrink-0">
              <Droplets className="size-5" />
            </div>
            <div className="min-w-0">
              <div className="text-base font-bold tracking-tight text-slate-950 truncate">
                Glacis Pharma
              </div>
              <div className="text-[11px] font-medium text-slate-700 truncate">
                {settings.name}
              </div>
            </div>
          </div>

          <nav aria-label="Navigation principale" className="space-y-1">
            {navItems.map(({ id, label, Icon, badge, badgeTone }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`relative w-full px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition-colors flex items-center justify-between gap-2 ${
                    active
                      ? "text-slate-950"
                      : "text-slate-700 hover:text-slate-950"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebar-nav-pill"
                      transition={{
                        duration: shouldReduceMotion ? 0 : 0.38,
                        ease: APPLE_EASE,
                      }}
                      className="absolute inset-0 rounded-[18px] bg-white/88 border border-white shadow-[0_8px_20px_-6px_rgba(14,48,82,0.18),inset_0_1px_0_rgba(255,255,255,0.98)]"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2.5 truncate">
                    <Icon
                      className={`size-4 shrink-0 ${
                        active ? "text-sky-600" : "text-slate-600"
                      }`}
                    />
                    <span className="truncate">{label}</span>
                  </span>
                  {badge !== undefined && badge > 0 && (
                    <span
                      className={`relative z-10 px-2 py-0.5 rounded-full text-[10px] font-bold text-white tabular-nums ${
                        badgeTone === "sky" ? "bg-sky-600" : "bg-rose-500"
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="liquid-glass-subtle rounded-2xl p-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-950 truncate">
              {userDisplayName}
            </div>
            <div className="text-[11px] text-slate-700 truncate">
              {userEmail}
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Se déconnecter"
            title="Se déconnecter"
            className="liquid-btn size-8 rounded-xl glass-pill-button flex items-center justify-center text-slate-700 hover:text-rose-700 shrink-0"
          >
            <LogOut className="size-3.5" />
          </button>
        </div>
      </aside>

      {/* MAIN WORKSPACE */}
      <div className="flex-1 min-w-0 space-y-5">
        {/* STICKY TOP GLASS BAR */}
        <header
          className="sticky z-20 glass-chrome rounded-[26px] px-4 sm:px-5 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
          style={{ top: "max(0.75rem, env(safe-area-inset-top, 0px))" }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="lg:hidden size-10 rounded-xl bg-gradient-to-br from-sky-400 via-cyan-400 to-teal-500 border border-white/85 flex items-center justify-center text-white shrink-0">
                <Droplets className="size-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-display text-slate-950 truncate">
                  {currentMeta.title}
                </h1>
                <p className="text-xs text-slate-700 truncate">
                  {currentMeta.subtitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              aria-label="Se déconnecter"
              className="lg:hidden liquid-btn size-9 rounded-xl glass-pill-button flex items-center justify-center text-slate-700"
            >
              <LogOut className="size-4" />
            </button>
          </div>

          <div
            className={`${
              activeTab === "residents" || activeTab === "general"
                ? "flex"
                : "hidden sm:flex"
            } items-center gap-2`}
          >
            {(activeTab === "residents" || activeTab === "general") && (
              <div className="relative flex-1 min-w-0 sm:flex-initial sm:w-60">
                <Search className="size-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Résident, médicament..."
                  className="w-full pl-8 pr-3 py-2 rounded-full text-xs liquid-glass-input"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setActiveTab("orders")}
              className="liquid-btn glass-primary-button inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full text-white text-xs font-semibold shrink-0"
            >
              <FileUp className="size-3.5" />
              <span className="sm:hidden">Importer</span>
              <span className="hidden sm:inline">Importer NETSoins / BL</span>
            </button>
          </div>
        </header>

        <AnimatePresence initial={false}>
          {errorMsg && (
            <motion.div
              key="err-banner"
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: -8, scale: 0.98 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: shouldReduceMotion ? 0.2 : 0.32, ease: APPLE_EASE }}
              className="liquid-glass rounded-2xl px-4 py-3 text-xs font-medium text-rose-950 bg-rose-500/18 border-rose-300/70"
            >
              Erreur Firestore : {errorMsg}
            </motion.div>
          )}

          {toast && (
            <motion.div
              key={toast}
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: -8, scale: 0.98 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: -6, scale: 0.98 }
              }
              transition={{ duration: shouldReduceMotion ? 0.2 : 0.36, ease: APPLE_EASE }}
              className="liquid-glass rounded-2xl px-4 py-3 text-sm font-medium text-teal-950 border-teal-300/70 bg-teal-400/20"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Placeholder data migration notice */}
        {hasPlaceholderData && (activeTab === "residents" || activeTab === "initial") && (
          <div className="liquid-glass rounded-[22px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-amber-300/75 bg-amber-300/18">
            <div className="text-xs text-slate-900">
              <strong className="font-bold">Anciennes données d&apos;exemple détectées.</strong>{" "}
              Cliquez pour charger les fiches officielles des 3 unités et supprimer tous les exemples fictifs.
            </div>
            <button
              type="button"
              disabled={migratingRoster}
              onClick={async () => {
                setMigratingRoster(true);
                try {
                  await onResetRealExamples();
                } finally {
                  setMigratingRoster(false);
                }
              }}
              className="liquid-btn glass-primary-button px-4 py-2 rounded-full text-white text-xs font-semibold shrink-0 disabled:opacity-50"
            >
              {migratingRoster
                ? "Mise à jour..."
                : "Charger les fiches réelles (3 unités)"}
            </button>
          </div>
        )}

        {/* Shared Admin Dashboard V45 Bento KPI Strip on Stocks pages */}
        {(activeTab === "residents" || activeTab === "general") && (
          <section
            aria-label="Indicateurs clés pharmacie"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <motion.button
              type="button"
              onClick={() => {
                setActiveTab("general");
                setGeneralOnlyAlerts(false);
                setGeneralModeFilter("all");
              }}
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 10, scale: 0.985 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{
                duration: shouldReduceMotion ? 0.2 : 0.42,
                delay: shouldReduceMotion ? 0 : 0.02,
                ease: APPLE_EASE,
              }}
              className="bento-kpi bento-kpi-sky bento-kpi-interactive p-4 text-left space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-sky-900/80">
                  Stocks suivis
                </span>
                <span className="size-7 rounded-xl bg-sky-500/18 border border-white/75 flex items-center justify-center text-sky-700 shrink-0">
                  <PackageCheck className="size-3.5" />
                </span>
              </div>
              <div className="text-2xl sm:text-[28px] font-bold text-kpi text-slate-950">
                {kpiMetrics.totalTracked}
              </div>
              <div className="text-[11px] font-medium text-sky-950/75 tabular-nums truncate">
                {kpiMetrics.coveredResidents} fiche
                {kpiMetrics.coveredResidents > 1 ? "s" : ""} active
                {kpiMetrics.coveredResidents > 1 ? "s" : ""}
              </div>
            </motion.button>

            <motion.button
              type="button"
              onClick={() => {
                if (activeTab === "residents") {
                  setResidentViewMode("alerts");
                } else {
                  setGeneralOnlyAlerts(true);
                  setGeneralSort("urgency");
                }
              }}
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 10, scale: 0.985 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{
                duration: shouldReduceMotion ? 0.2 : 0.42,
                delay: shouldReduceMotion ? 0 : 0.075,
                ease: APPLE_EASE,
              }}
              className="bento-kpi bento-kpi-rose bento-kpi-interactive p-4 text-left space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-rose-900/85">
                  Ruptures &amp; Critiques
                </span>
                <span className="size-7 rounded-xl bg-rose-500/18 border border-white/75 flex items-center justify-center text-rose-700 shrink-0">
                  <AlertOctagon className="size-3.5" />
                </span>
              </div>
              <div className="text-2xl sm:text-[28px] font-bold text-kpi text-rose-950">
                {kpiMetrics.criticalCount}
              </div>
              <div className="text-[11px] font-medium text-rose-950/80 truncate">
                {kpiMetrics.criticalCount > 0
                  ? "Action aujourd'hui"
                  : "Aucune rupture"}
              </div>
            </motion.button>

            <motion.button
              type="button"
              onClick={() => {
                setActiveTab("general");
                setGeneralOnlyAlerts(false);
                setGeneralSort("urgency");
              }}
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 10, scale: 0.985 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{
                duration: shouldReduceMotion ? 0.2 : 0.42,
                delay: shouldReduceMotion ? 0 : 0.13,
                ease: APPLE_EASE,
              }}
              className="bento-kpi bento-kpi-amber bento-kpi-interactive p-4 text-left space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-900/85">
                  À anticiper
                </span>
                <span className="size-7 rounded-xl bg-amber-500/20 border border-white/75 flex items-center justify-center text-amber-800 shrink-0">
                  <Clock className="size-3.5" />
                </span>
              </div>
              <div className="text-2xl sm:text-[28px] font-bold text-kpi text-amber-950">
                {kpiMetrics.anticipateCount}
              </div>
              <div className="text-[11px] font-medium text-amber-950/80 tabular-nums truncate">
                {kpiMetrics.prnCount} réserve{kpiMetrics.prnCount > 1 ? "s" : ""}{" "}
                « si besoin »
              </div>
            </motion.button>

            <motion.button
              type="button"
              onClick={() => setActiveTab("orders")}
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 10, scale: 0.985 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{
                duration: shouldReduceMotion ? 0.2 : 0.42,
                delay: shouldReduceMotion ? 0 : 0.185,
                ease: APPLE_EASE,
              }}
              className="bento-kpi bento-kpi-teal bento-kpi-interactive p-4 text-left space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-teal-900/85">
                  Commandes ouvertes
                </span>
                <span className="size-7 rounded-xl bg-teal-500/18 border border-white/75 flex items-center justify-center text-teal-700 shrink-0">
                  <ShoppingCart className="size-3.5" />
                </span>
              </div>
              <div className="text-2xl sm:text-[28px] font-bold text-kpi text-teal-950">
                {kpiMetrics.openOrdersCount}
              </div>
              <div className="text-[11px] font-medium text-teal-950/80 tabular-nums truncate">
                {kpiMetrics.openUnitsTotal} unité
                {kpiMetrics.openUnitsTotal > 1 ? "s" : ""} en commande
              </div>
            </motion.button>
          </section>
        )}

        {/* Shared Alert Strip on Stocks pages */}
        {(activeTab === "residents" || activeTab === "general") &&
          (urgentOrders.length > 0 ? (
            <section className="liquid-glass rounded-[24px] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-2xl bg-rose-500/18 border border-rose-300/75 flex items-center justify-center text-rose-700 shrink-0">
                  <BellRing className="size-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-950">
                    {urgentOrders.length} produit
                    {urgentOrders.length > 1 ? "s" : ""} à commander
                  </div>
                  <div className="text-xs text-slate-700">
                    {urgentOrders
                      .slice(0, 3)
                      .map(
                        (t) =>
                          `${t.medicationName.split(",")[0]} (${Math.max(
                            0,
                            Math.floor(t.forecast.totalRemainingDays)
                          )} j)`
                      )
                      .join(" · ")}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {latestAutoOrder && (
                  <button
                    type="button"
                    onClick={() =>
                      void downloadPurchaseOrderPdf(
                        latestAutoOrder,
                        settings.name
                      )
                    }
                    className="liquid-btn glass-dark-button inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-white text-xs font-semibold"
                  >
                    <FileDown className="size-3.5" />
                    Bon PDF ({latestAutoOrder.totalBottles})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab("orders")}
                  className="liquid-btn glass-pill-button px-3.5 py-2 rounded-full text-slate-900 text-xs font-semibold"
                >
                  Commandes
                </button>
              </div>
            </section>
          ) : (
            treatments.length > 0 && (
              <div className="liquid-glass rounded-[20px] px-4 py-3 flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-teal-950">
                  <CheckCircle2 className="size-4 text-teal-600" />
                  Tous les stocks sont couverts.
                </span>
                <span className="text-xs text-slate-700 tabular-nums">
                  {treatments.length} suivi{treatments.length > 1 ? "s" : ""}
                </span>
              </div>
            )
          ))}

        {/* Animated Tab Content Wrapper (Yadokari Liquid Glass View Transitions) */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 10, scale: 0.985, filter: "blur(4px)" }
            }
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : { opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }
            }
            exit={
              shouldReduceMotion
                ? { opacity: 0, transition: { duration: 0.16 } }
                : {
                    opacity: 0,
                    y: -6,
                    scale: 0.99,
                    filter: "blur(2px)",
                    transition: { duration: 0.2, ease: APPLE_EASE },
                  }
            }
            transition={{
              duration: shouldReduceMotion ? 0.2 : 0.44,
              ease: APPLE_EASE,
            }}
          >
        {/* TAB 1: PAR RÉSIDENT (3 UNITÉS × FICHES RÉSIDENTS, LISTES DÉPLIABLES) */}
        {activeTab === "residents" && (
          <div className="space-y-4">
            {/* Unit filter + roster filter + add resident */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-1 flex-nowrap max-w-full mobile-pill-rail glass-chrome p-1 rounded-full">
                <button
                  type="button"
                  onClick={() => setUnitFilter("all")}
                  className={`relative liquid-btn px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    unitFilter === "all"
                      ? "text-slate-950"
                      : "text-slate-700 hover:text-slate-950"
                  }`}
                >
                  {unitFilter === "all" && (
                    <motion.span
                      layoutId="res-unit-pill"
                      transition={{
                        duration: shouldReduceMotion ? 0 : 0.34,
                        ease: APPLE_EASE,
                      }}
                      className="absolute inset-0 rounded-full bg-white/92 border border-white shadow-xs"
                    />
                  )}
                  <span className="relative z-10">Toutes les unités</span>
                </button>
                {unitNames.map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setUnitFilter(u)}
                    className={`relative liquid-btn px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      unitFilter === u
                        ? "text-slate-950"
                        : "text-slate-700 hover:text-slate-950"
                    }`}
                  >
                    {unitFilter === u && (
                      <motion.span
                        layoutId="res-unit-pill"
                        transition={{
                          type: "spring",
                          bounce: 0,
                          duration: shouldReduceMotion ? 0 : 0.34,
                        }}
                        className="absolute inset-0 rounded-full bg-white/92 border border-white shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{u}</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <div className="flex items-center gap-1 flex-nowrap max-w-full mobile-pill-rail glass-chrome p-1 rounded-full">
                  {(
                    [
                      {
                        id: "all",
                        label: `Tous (${mergedResidents.filter((r) => r.unitName !== "Stock général").length})`,
                      },
                      { id: "with_rx", label: "Avec prescriptions" },
                      { id: "alerts", label: "Alertes" },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setResidentViewMode(mode.id)}
                      className={`relative liquid-btn px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        residentViewMode === mode.id
                          ? "text-slate-950"
                          : "text-slate-700 hover:text-slate-950"
                      }`}
                    >
                      {residentViewMode === mode.id && (
                        <motion.span
                          layoutId="res-view-pill"
                          transition={{
                            type: "spring",
                            bounce: 0,
                            duration: shouldReduceMotion ? 0 : 0.28,
                          }}
                          className="absolute inset-0 rounded-full bg-white/92 border border-white shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{mode.label}</span>
                    </button>
                  ))}
                </div>

                {onSaveResident && (
                  <button
                    type="button"
                    onClick={openNewResidentForm}
                    className="liquid-btn glass-pill-button inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-slate-900 shrink-0"
                  >
                    <UserPlus className="size-3.5 text-sky-600" />
                    <span>+ Résident</span>
                  </button>
                )}
              </div>
            </div>

            <AnimatePresence initial={false}>
              {showResidentForm && onSaveResident && (
                <motion.form
                  onSubmit={handleResidentSubmit}
                  initial={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, height: 0 }
                  }
                  animate={{
                    opacity: 1,
                    height: "auto",
                    transition: { duration: 0.22, ease: [0.23, 1, 0.32, 1] },
                  }}
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : {
                          opacity: 0,
                          height: 0,
                          transition: {
                            duration: 0.16,
                            ease: [0.23, 1, 0.32, 1],
                          },
                        }
                  }
                  className="overflow-hidden"
                >
                  <div className="liquid-glass rounded-[24px] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-950">
                        {editingResident
                          ? `Modifier la fiche — ${editingResident.fullName}`
                          : "Ajouter une fiche résident"}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowResidentForm(false)}
                        className="text-xs font-semibold text-slate-600 hover:text-slate-950"
                      >
                        Fermer
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        required
                        autoComplete="name"
                        enterKeyHint="next"
                        value={resFormName}
                        onChange={(e) => setResFormName(e.target.value)}
                        placeholder="Prénom NOM"
                        className="sm:col-span-2 px-3.5 py-2 rounded-xl text-sm liquid-glass-input"
                      />
                      <select
                        value={resFormUnit}
                        onChange={(e) => setResFormUnit(e.target.value)}
                        className="px-3.5 py-2 rounded-xl text-sm liquid-glass-input"
                      >
                        {(unitNames.length > 0
                          ? unitNames
                          : ["Unité 1", "Unité 2", "Unité 3"]
                        ).map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        enterKeyHint="done"
                        value={resFormRoom}
                        onChange={(e) => setResFormRoom(e.target.value)}
                        placeholder="Chambre (ex. Ch 108)"
                        className="px-3.5 py-2 rounded-xl text-sm liquid-glass-input"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingResident}
                        className="liquid-btn glass-primary-button px-4 py-2 rounded-full text-white text-xs font-semibold disabled:opacity-50"
                      >
                        {savingResident
                          ? "Enregistrement..."
                          : editingResident
                          ? "Mettre à jour la fiche"
                          : "Créer la fiche"}
                      </button>
                    </div>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Expandable Resident Cards */}
            <div className="space-y-3">
              {residentGroups.length === 0 ? (
                <div className="liquid-glass rounded-[26px] p-10 text-center space-y-3">
                  <div className="text-sm font-medium text-slate-800">
                    {residentViewMode === "with_rx" && treatments.length === 0
                      ? "Aucune prescription enregistrée pour le moment. Saisissez le stock initial ou importez vos exports NETSoins."
                      : "Aucun résident ne correspond à ce filtre."}
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSearch("");
                        setUnitFilter("all");
                        setResidentViewMode("all");
                      }}
                      className="liquid-btn glass-pill-button px-4 py-2 rounded-full text-xs font-semibold text-slate-900"
                    >
                      Afficher tous les résidents
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("initial")}
                      className="liquid-btn glass-primary-button px-4 py-2 rounded-full text-xs font-semibold text-white"
                    >
                      Aller à Stock initial
                    </button>
                  </div>
                </div>
              ) : (
                residentGroups.map(({ resident, items, regularItems, prnItems, worstAlert }) => {
                  const isOpen = expandedResidents.has(resident.id);
                  return (
                    <section
                      key={resident.id}
                      className="liquid-glass rounded-[24px] overflow-hidden"
                    >
                      {/* Collapsible Resident Header */}
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleResidentExpand(resident.id)}
                        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left glass-disclosure-row"
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          {resident.netvieId && (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/15 border border-sky-300/70 text-sky-900 tabular-nums">
                              {resident.netvieId}
                            </span>
                          )}
                          <span className="text-sm font-bold text-slate-950">
                            {resident.fullName}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/65 border border-white/85 text-slate-800">
                            {resident.unitName}
                          </span>
                          <span className="text-xs text-slate-700 tabular-nums">
                            {regularItems.length} régulier
                            {regularItems.length > 1 ? "s" : ""}
                            {prnItems.length > 0
                              ? ` · ${prnItems.length} si besoin`
                              : ""}
                          </span>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          {items.length > 0 && (
                            <AlertBadge level={worstAlert} />
                          )}
                          <ChevronDown
                            className={`size-4 text-slate-700 transition-transform duration-200 ease-[var(--ease-out)] ${
                              isOpen ? "rotate-180" : ""
                            }`}
                          />
                        </div>
                      </button>

                      {/* Expandable Prescriptions List */}
                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            initial={
                              shouldReduceMotion
                                ? { opacity: 0 }
                                : { opacity: 0, height: 0 }
                            }
                            animate={{
                              opacity: 1,
                              height: "auto",
                              transition: {
                                duration: 0.32,
                                ease: SHEET_EASE,
                              },
                            }}
                            exit={
                              shouldReduceMotion
                                ? { opacity: 0 }
                                : {
                                    opacity: 0,
                                    height: 0,
                                    transition: {
                                      duration: 0.22,
                                      ease: SHEET_EASE,
                                    },
                                  }
                            }
                            className="overflow-hidden"
                          >
                            <div className="px-5 pb-5 pt-2 border-t border-white/55 space-y-3">
                          {residentImportMsg?.residentId === resident.id && (
                            <div
                              className={`rounded-2xl px-3.5 py-2.5 text-xs font-medium ${
                                residentImportMsg.type === "ok"
                                  ? "bg-teal-500/15 border border-teal-400/50 text-teal-950"
                                  : "bg-rose-500/15 border border-rose-400/50 text-rose-950"
                              }`}
                            >
                              {residentImportMsg.text}
                            </div>
                          )}
                          {items.length === 0 ? (
                            <div className="liquid-glass-subtle rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
                              <span>
                                Fiche prête pour{" "}
                                <strong className="text-slate-950">
                                  {resident.fullName}
                                </strong>
                                {resident.netvieId
                                  ? ` (${resident.netvieId})`
                                  : ""}{" "}
                                — aucune prescription saisie pour le moment.
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                {onSaveResident && (
                                  <button
                                    type="button"
                                    onClick={() => openEditResidentForm(resident)}
                                    className="liquid-btn glass-pill-button inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-slate-800 text-xs font-semibold"
                                  >
                                    <Pencil className="size-3" />
                                    Modifier
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCalculatorFor({
                                      scope: "resident",
                                      unitName: resident.unitName,
                                      residentName: resident.fullName,
                                    })
                                  }
                                  className="liquid-btn glass-pill-button inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-slate-900 text-xs font-semibold"
                                >
                                  <Calculator className="size-3.5 text-sky-600" />
                                  Calculer
                                </button>
                                <label className="cursor-pointer liquid-btn glass-pill-button inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-teal-950 text-xs font-semibold">
                                  <FileUp className="size-3.5 text-teal-600" />
                                  <span>
                                    {importingResidentId === resident.id
                                      ? "Import..."
                                      : "Importer (.xlsx / PDF)"}
                                  </span>
                                  <input
                                    type="file"
                                    accept=".pdf,.xlsx,.xlsm,.csv,.txt,.json"
                                    className="hidden"
                                    disabled={importingResidentId !== null}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) {
                                        void handleDirectResidentFileImport(
                                          resident,
                                          f
                                        );
                                      }
                                      e.target.value = "";
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openInitialStockFor({
                                      scope: "resident",
                                      unitName: resident.unitName,
                                      residentName: resident.fullName,
                                      stockMode: "si_besoin",
                                    })
                                  }
                                  className="liquid-btn px-3 py-1.5 rounded-full bg-amber-400/25 hover:bg-amber-400/40 border border-amber-500/50 text-amber-950 text-xs font-semibold inline-flex items-center gap-1"
                                >
                                  <Sparkles className="size-3.5 text-amber-700" />
                                  + Si besoin
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openInitialStockFor({
                                      scope: "resident",
                                      unitName: resident.unitName,
                                      residentName: resident.fullName,
                                      stockMode: "regulier",
                                    })
                                  }
                                  className="liquid-btn glass-primary-button inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-white text-xs font-semibold"
                                >
                                  <ClipboardPlus className="size-3.5" />
                                  Saisir stock initial
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              {regularItems.map((t) => (
                                <TreatmentRowCard
                                  key={t.id}
                                  t={t}
                                  onDeleteTreatment={onDeleteTreatment}
                                  onConsumePrnDose={onConsumePrnDose}
                                />
                              ))}

                              {prnItems.length > 0 && (
                                <div className="rounded-2xl p-3 bg-amber-400/12 border border-amber-400/40 space-y-2.5">
                                  <div className="flex items-center justify-between px-1">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-950">
                                      <Sparkles className="size-3.5 text-amber-700" />
                                      Stock « Si besoin » (à part) ·{" "}
                                      {prnItems.length}
                                    </span>
                                    <span className="text-[11px] font-medium text-amber-900">
                                      Décompte manuel à la demande
                                    </span>
                                  </div>
                                  {prnItems.map((t) => (
                                    <TreatmentRowCard
                                      key={t.id}
                                      t={t}
                                      onDeleteTreatment={onDeleteTreatment}
                                      onConsumePrnDose={onConsumePrnDose}
                                    />
                                  ))}
                                </div>
                              )}

                              <div className="flex flex-wrap justify-end gap-2 pt-1">
                                {onSaveResident && (
                                  <button
                                    type="button"
                                    onClick={() => openEditResidentForm(resident)}
                                    className="liquid-btn glass-pill-button inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold text-slate-800"
                                  >
                                    <Pencil className="size-3" />
                                    Modifier fiche
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCalculatorFor({
                                      scope: "resident",
                                      unitName: resident.unitName,
                                      residentName: resident.fullName,
                                    })
                                  }
                                  className="liquid-btn glass-pill-button inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-slate-900"
                                >
                                  <Calculator className="size-3.5 text-sky-600" />
                                  Calculer
                                </button>
                                <label className="cursor-pointer liquid-btn glass-pill-button inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-teal-950">
                                  <FileUp className="size-3.5 text-teal-600" />
                                  <span>
                                    {importingResidentId === resident.id
                                      ? "Import..."
                                      : "Importer (.xlsx / PDF)"}
                                  </span>
                                  <input
                                    type="file"
                                    accept=".pdf,.xlsx,.xlsm,.csv,.txt,.json"
                                    className="hidden"
                                    disabled={importingResidentId !== null}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) {
                                        void handleDirectResidentFileImport(
                                          resident,
                                          f
                                        );
                                      }
                                      e.target.value = "";
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openInitialStockFor({
                                      scope: "resident",
                                      unitName: resident.unitName,
                                      residentName: resident.fullName,
                                      stockMode: "si_besoin",
                                    })
                                  }
                                  className="liquid-btn px-3.5 py-1.5 rounded-full bg-amber-400/25 hover:bg-amber-400/40 border border-amber-500/50 text-amber-950 text-xs font-semibold inline-flex items-center gap-1.5"
                                >
                                  <Sparkles className="size-3.5 text-amber-700" />
                                  + Si besoin
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openInitialStockFor({
                                      scope: "resident",
                                      unitName: resident.unitName,
                                      residentName: resident.fullName,
                                      stockMode: "regulier",
                                    })
                                  }
                                  className="liquid-btn glass-primary-button inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-white"
                                >
                                  <Plus className="size-3.5" />
                                  Stock initial
                                </button>
                              </div>
                            </>
                          )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </section>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 2: STOCK GÉNÉRAL (3 TRIS DEMANDÉS + LISTES DÉPLIABLES PAR RÉSIDENT) */}
        {activeTab === "general" && (
          <div className="space-y-4">
            {/* Toolbar: 3 Requested Sort Modes + Scope Filter */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* 3 Sort Modes */}
              <div className="flex items-center gap-1 flex-nowrap max-w-full mobile-pill-rail glass-chrome p-1 rounded-full">
                <span className="pl-3 pr-1 text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                  <ArrowDownWideNarrow className="size-3.5" />
                  Trier :
                </span>
                {(
                  [
                    { id: "urgency", label: "Urgence de commande" },
                    { id: "quantity", label: "Quantité restante" },
                    { id: "alpha", label: "Ordre alphabétique" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setGeneralSort(s.id)}
                    className={`relative liquid-btn px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      generalSort === s.id
                        ? "text-slate-950"
                        : "text-slate-700 hover:text-slate-950"
                    }`}
                  >
                    {generalSort === s.id && (
                      <motion.span
                        layoutId="gen-sort-pill"
                        transition={{
                          type: "spring",
                          bounce: 0,
                          duration: shouldReduceMotion ? 0 : 0.34,
                        }}
                        className="absolute inset-0 rounded-full bg-white/92 border border-white shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{s.label}</span>
                  </button>
                ))}
              </div>

              {/* Mode + Unit Filter + General Stock Calc shortcut */}
              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <div className="inline-flex items-center gap-1 flex-nowrap max-w-full mobile-pill-rail glass-chrome p-1 rounded-full">
                  {(
                    [
                      { id: "all", label: "Tout" },
                      { id: "regulier", label: "Régulier" },
                      { id: "si_besoin", label: "« Si besoin »" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setGeneralModeFilter(m.id)}
                      className={`relative liquid-btn px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        generalModeFilter === m.id
                          ? "text-slate-950"
                          : "text-slate-700 hover:text-slate-950"
                      }`}
                    >
                      {generalModeFilter === m.id && (
                        <motion.span
                          layoutId="gen-mode-pill"
                          transition={{
                            type: "spring",
                            bounce: 0,
                            duration: shouldReduceMotion ? 0 : 0.28,
                          }}
                          className="absolute inset-0 rounded-full bg-white/92 border border-white shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{m.label}</span>
                    </button>
                  ))}
                </div>

                <select
                  value={generalUnitFilter}
                  onChange={(e) => setGeneralUnitFilter(e.target.value)}
                  className="px-3.5 py-2 rounded-full text-xs font-semibold liquid-glass-input"
                  aria-label="Filtrer par secteur"
                >
                  <option value="all">Tout l&apos;établissement</option>
                  <option value="Stock général">Stock général MAS seul</option>
                  {unitNames.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setGeneralOnlyAlerts((v) => !v)}
                  className={`liquid-btn px-3.5 py-2 rounded-full text-xs font-semibold border ${
                    generalOnlyAlerts
                      ? "bg-rose-500/20 text-rose-950 border-rose-300/75"
                      : "glass-pill-button text-slate-900"
                  }`}
                >
                  À commander ({urgentOrders.length})
                </button>

                <button
                  type="button"
                  onClick={() => openInitialStockFor({ scope: "general" })}
                  className="liquid-btn glass-pill-button inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-slate-900"
                >
                  <ClipboardPlus className="size-3.5 text-teal-600" />
                  + Stock initial
                </button>
              </div>
            </div>

            {/* Expandable General Product Groups */}
            <div className="space-y-3">
              {generalProductGroups.length === 0 ? (
                <div className="liquid-glass rounded-[26px] p-10 text-center space-y-3">
                  <div className="text-sm font-medium text-slate-800">
                    Aucun médicament ou consommable enregistré pour le moment.
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => openInitialStockFor({ scope: "general" })}
                      className="liquid-btn glass-primary-button px-4 py-2 rounded-full text-xs font-semibold text-white"
                    >
                      Saisir le stock initial
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("orders")}
                      className="liquid-btn glass-pill-button px-4 py-2 rounded-full text-xs font-semibold text-slate-900"
                    >
                      Importer un fichier NETSoins
                    </button>
                  </div>
                </div>
              ) : (
                generalProductGroups.map((group) => {
                  const isOpen = expandedGeneralGroups.has(group.key);
                  const contWord = formatContainerPlural(
                    Math.ceil(group.totalContainers),
                    group.category,
                    group.containerLabel
                  );
                  const displayUnit =
                    group.category === "liquide" ? "ml" : "unite";

                  return (
                    <section
                      key={group.key}
                      className="liquid-glass rounded-[24px] overflow-hidden"
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleGeneralGroupExpand(group.key)}
                        className="w-full px-5 py-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-left glass-disclosure-row"
                      >
                        <div className="md:col-span-5 min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="text-sm font-bold text-slate-950 truncate">
                              {group.medicationName}
                            </span>
                            {group.stockMode === "si_besoin" && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/30 border border-amber-500/50 text-amber-950 shrink-0">
                                Si besoin · à part
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-700">
                            {group.items.length} ligne
                            {group.items.length > 1 ? "s" : ""} (
                            {group.items
                              .map((i) => i.residentName)
                              .slice(0, 2)
                              .join(", ")}
                            {group.items.length > 2 ? "…" : ""})
                          </div>
                        </div>

                        <div className="md:col-span-3 text-xs tabular-nums">
                          <div className="font-bold text-slate-950">
                            {formatUnitShort(
                              group.totalRemainingBase,
                              displayUnit,
                              group.category
                            )}{" "}
                            <span className="font-medium text-slate-600">
                              ({group.totalContainers} {contWord})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600">
                            Quantité restante totale
                          </div>
                        </div>

                        <div className="md:col-span-2 text-xs tabular-nums">
                          <div className="font-bold text-slate-950">
                            {group.stockMode === "si_besoin"
                              ? `${group.totalDoses} prise${group.totalDoses > 1 ? "s" : ""}`
                              : `${group.minDaysLeft} j min`}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {group.stockMode === "si_besoin"
                              ? "réserve à la demande"
                              : "autonomie la plus courte"}
                          </div>
                        </div>

                        <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-2.5">
                          <AlertBadge level={group.worstAlert} />
                          <ChevronDown
                            className={`size-4 text-slate-700 transition-transform duration-200 ease-[var(--ease-out)] shrink-0 ${
                              isOpen ? "rotate-180" : ""
                            }`}
                          />
                        </div>
                      </button>

                      {/* Collapsible Resident Prescriptions for this Medication */}
                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            initial={
                              shouldReduceMotion
                                ? { opacity: 0 }
                                : { opacity: 0, height: 0 }
                            }
                            animate={{
                              opacity: 1,
                              height: "auto",
                              transition: {
                                duration: 0.32,
                                ease: SHEET_EASE,
                              },
                            }}
                            exit={
                              shouldReduceMotion
                                ? { opacity: 0 }
                                : {
                                    opacity: 0,
                                    height: 0,
                                    transition: {
                                      duration: 0.22,
                                      ease: SHEET_EASE,
                                    },
                                  }
                            }
                            className="overflow-hidden"
                          >
                            <div className="px-5 pb-5 pt-2 border-t border-white/55 space-y-2.5">
                              {group.items.map((t) => (
                                <TreatmentRowCard
                                  key={t.id}
                                  t={t}
                                  title={t.residentName}
                                  subtitle={t.unitName}
                                  onDeleteTreatment={onDeleteTreatment}
                                  onConsumePrnDose={onConsumePrnDose}
                                />
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </section>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 2: STOCK INITIAL */}
        {activeTab === "initial" && (
          <InitialStockPanel
            key={initialTarget.key}
            residents={residents}
            treatments={treatments}
            defaultLeadDays={settings.defaultPharmacyLeadDays}
            defaultSafetyDays={settings.defaultSafetyMarginDays}
            initialScope={initialTarget.scope}
            initialUnitName={initialTarget.unitName}
            initialResidentName={initialTarget.residentName}
            initialStockMode={initialTarget.stockMode}
            onSaveInitialStock={onSaveInitialStock}
            onDeleteTreatment={onDeleteTreatment}
            onConsumePrnDose={onConsumePrnDose}
          />
        )}

        {/* TAB 3: ORDERS & FILE IMPORTS */}
        {activeTab === "orders" && (
          <div className="space-y-6">
            <PurchaseOrdersPanel
              orders={purchaseOrders}
              establishmentName={settings.name}
              onUpdateStatus={onUpdateOrderStatus}
              onTriggerAutoCheck={onTriggerAutoOrderCheck}
            />
            <IngestionPanel
              residents={residents}
              deliveryNotes={deliveryNotes}
              logs={logs}
              onIngestDeliveryNote={onIngestDeliveryNote}
              onIngestNetvieInputs={onIngestNetvieInputs}
            />
          </div>
        )}

        {/* TAB 3b: BDPM OFFICIAL REFERENCE */}
        {activeTab === "bdpm" && (
          <BdpmSearchPanel
            onPrefillTreatment={(med, cip13) => {
              const info = `Sélectionné depuis BDPM : ${med.denomination}${cip13 ? ` (CIP13 ${cip13})` : ` (CIS ${med.cis})`}`;
              try {
                navigator.clipboard?.writeText(cip13 ? `${med.denomination} — CIP13 ${cip13}` : med.denomination);
              } catch {
                /* ignore clipboard */
              }
              setActiveTab("initial");
              console.info("[GlacisBDPM]", info);
            }}
          />
        )}

        {/* TAB 4: DUAL-MODE CALCULATOR */}
        {activeTab === "simulator" && (
          <SimulatorPanel
            key={calcTarget.key}
            residents={residents}
            defaultLeadDays={settings.defaultPharmacyLeadDays}
            defaultSafetyDays={settings.defaultSafetyMarginDays}
            initialScope={calcTarget.scope}
            initialUnitName={calcTarget.unitName}
            initialResidentName={calcTarget.residentName}
            onSaveTreatment={async (input) => {
              await onSaveTreatment(input);
              setActiveTab(
                input.residentName === "Stock général MAS"
                  ? "general"
                  : "residents"
              );
            }}
          />
        )}

        {/* TAB 5: SETTINGS */}
        {activeTab === "settings" && (
          <SettingsPanel
            settings={settings}
            members={members}
            currentUserRole={currentUserRole}
            onSaveSettings={onSaveSettings}
            onAddMember={onAddMember}
            onResetRealExamples={onResetRealExamples}
            onClearAllTreatments={onClearAllTreatments}
          />
        )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* MOBILE FLOATING BOTTOM DOCK */}
      <nav
        aria-label="Navigation mobile"
        className="lg:hidden fixed inset-x-3 z-30 glass-chrome rounded-[26px] p-1.5 flex items-center justify-around"
        style={{ bottom: "max(0.65rem, env(safe-area-inset-bottom, 0px))" }}
      >
        {navItems.map(({ id, shortLabel, Icon, badge, badgeTone }) => {
          const active = activeTab === id;
          return (
            <button
              key={`mob-${id}`}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`relative liquid-btn min-h-11 flex-1 flex flex-col items-center justify-center gap-0.5 px-1 sm:px-2 py-1.5 rounded-2xl text-[10px] font-semibold ${
                active ? "text-slate-950" : "text-slate-700"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-dock-pill"
                  transition={{
                    duration: shouldReduceMotion ? 0 : 0.36,
                    ease: APPLE_EASE,
                  }}
                  className="absolute inset-0 rounded-[18px] bg-white/90 border border-white shadow-[0_6px_16px_-4px_rgba(14,48,82,0.16),inset_0_1px_0_rgba(255,255,255,0.98)]"
                />
              )}
              <span className="relative z-10">
                <Icon
                  className={`size-4 ${
                    active ? "text-sky-600" : "text-slate-700"
                  }`}
                />
                {badge !== undefined && badge > 0 && (
                  <span
                    className={`absolute -top-1 -right-2 px-1 rounded-full text-[9px] font-bold text-white tabular-nums ${
                      badgeTone === "sky" ? "bg-sky-600" : "bg-rose-500"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </span>
              <span className="relative z-10">{shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
