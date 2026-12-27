"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ClipboardPlus,
  Droplets,
  Package,
  PackageCheck,
  Pill,
  ShieldPlus,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import {
  calculateTreatmentForecast,
  formatFrDate,
  todayIsoDate,
  toMl,
} from "@/lib/calculator";
import {
  CATEGORY_LIST,
  CATEGORY_META,
  formatContainerPlural,
  formatUnitShort,
} from "@/lib/categories";
import { mergeWithRealMasResidents } from "@/lib/residents-seed";
import type {
  ProductCategory,
  Resident,
  StockMode,
  TreatmentRecord,
  TreatmentView,
  UpsertTreatmentInput,
  VolumeUnit,
} from "@/lib/types";
import { AlertBadge } from "./AlertBadge";

const CATEGORY_ICON: Record<ProductCategory, typeof Droplets> = {
  liquide: Droplets,
  comprime: Pill,
  protection: ShieldPlus,
  pansement: Package,
  consommable: Package,
};

interface InitialStockPanelProps {
  residents: Resident[];
  treatments: TreatmentView[];
  defaultLeadDays: number;
  defaultSafetyDays: number;
  initialScope?: "resident" | "general";
  initialUnitName?: string;
  initialResidentName?: string;
  initialStockMode?: StockMode;
  onSaveInitialStock: (input: UpsertTreatmentInput) => Promise<void>;
  onDeleteTreatment: (id: string) => Promise<void>;
  onConsumePrnDose?: (treatment: TreatmentView) => Promise<void>;
}

const PLACEHOLDER_BY_CATEGORY: Record<ProductCategory, string> = {
  liquide: "Ex. Dépakine 200 mg/ml, Risperdal 1 mg/ml, Haldol...",
  comprime: "Ex. Lévothyrox 75 µg, Doliprane 1000 mg, Kardégic...",
  protection: "Ex. Changes complets adultes M/L, Alèses...",
  pansement: "Ex. Compresses stériles non tissées 10×10...",
  consommable: "Ex. Gants nitrile M, Seringues nutrition, Sérum phy...",
};

function triggerTactileTap() {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(8);
    } catch {
      // ignore unsupported vibration contexts
    }
  }
}

function compareRoomOrder(a: Resident, b: Resident): number {
  const numA = parseInt((a.netvieId || "").replace(/\D/g, ""), 10);
  const numB = parseInt((b.netvieId || "").replace(/\D/g, ""), 10);
  if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
    return numA - numB;
  }
  return a.fullName.localeCompare(b.fullName, "fr");
}

export function InitialStockPanel({
  residents,
  treatments,
  defaultLeadDays,
  defaultSafetyDays,
  initialScope = "resident",
  initialUnitName,
  initialResidentName,
  initialStockMode = "regulier",
  onSaveInitialStock,
  onDeleteTreatment,
  onConsumePrnDose,
}: InitialStockPanelProps) {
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

  const initialCat: ProductCategory =
    initialScope === "general" ? "protection" : "liquide";
  const initMeta = CATEGORY_META[initialCat];

  const [scope, setScope] = useState<"resident" | "general">(initialScope);
  const [stockMode, setStockMode] = useState<StockMode>(initialStockMode);
  const [selectedUnit, setSelectedUnit] = useState<string>(
    initialUnitName && initialUnitName !== "Stock général"
      ? initialUnitName
      : "Unité 1"
  );

  const activeUnit =
    selectedUnit === "all"
      ? "all"
      : unitNames.find(
          (u) => u.toLowerCase() === selectedUnit.trim().toLowerCase()
        ) || unitNames[0];

  const residentsInUnit = useMemo(
    () =>
      mergedResidents
        .filter(
          (r) =>
            r.unitName !== "Stock général" &&
            r.fullName !== "Stock général MAS" &&
            (activeUnit === "all" ||
              r.unitName.trim().toLowerCase() === activeUnit.toLowerCase())
        )
        .sort((a, b) => {
          if (activeUnit === "all") {
            const uc = a.unitName.localeCompare(b.unitName, "fr");
            if (uc !== 0) return uc;
          }
          return compareRoomOrder(a, b);
        }),
    [mergedResidents, activeUnit]
  );

  const [selectedResident, setSelectedResident] = useState<string>(
    initialResidentName && initialResidentName !== "Stock général MAS"
      ? initialResidentName
      : ""
  );

  const activeResidentObj = useMemo(() => {
    if (scope === "general") {
      return (
        mergedResidents.find(
          (r) =>
            r.unitName === "Stock général" ||
            r.fullName === "Stock général MAS"
        ) || null
      );
    }
    return (
      residentsInUnit.find(
        (r) => r.fullName.toLowerCase() === selectedResident.trim().toLowerCase()
      ) ||
      residentsInUnit[0] ||
      null
    );
  }, [scope, mergedResidents, residentsInUnit, selectedResident]);

  const effectiveResidentName =
    scope === "general"
      ? "Stock général MAS"
      : activeResidentObj?.fullName || "";
  const effectiveUnitName =
    scope === "general"
      ? "Stock général"
      : activeResidentObj?.unitName ||
        (activeUnit === "all" ? "Unité 1" : activeUnit);

  // Product & Stock form states (intentionally empty product name -> zero fictional prefill)
  const [category, setCategory] = useState<ProductCategory>(initialCat);
  const catMeta = CATEGORY_META[category];

  const [productName, setProductName] = useState("");
  const [cipCode, setCipCode] = useState("");
  const [containerCapacity, setContainerCapacity] = useState(
    String(initMeta.defaultCapacity)
  );
  const [unit, setUnit] = useState<VolumeUnit>(initMeta.defaultUnit);

  const [sealedCount, setSealedCount] = useState("1");
  const [openedRemaining, setOpenedRemaining] = useState("0");
  const [openedStartedAt, setOpenedStartedAt] = useState(todayIsoDate());

  const [dosePerAdmin, setDosePerAdmin] = useState(
    String(initMeta.defaultDose)
  );
  const [doseUnit, setDoseUnit] = useState<VolumeUnit>(initMeta.defaultUnit);
  const [adminsPerDay, setAdminsPerDay] = useState(
    String(initMeta.defaultFreq)
  );

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [maxOpenDays, setMaxOpenDays] = useState(initMeta.defaultMaxOpenDays);
  const [lotExpiryDate, setLotExpiryDate] = useState("");
  const [leadDays, setLeadDays] = useState(String(defaultLeadDays));
  const [safetyDays, setSafetyDays] = useState(String(defaultSafetyDays));
  const [notes, setNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const shouldReduceMotion = useReducedMotion();

  function handleUnitChange(nextUnit: string) {
    setSelectedUnit(nextUnit);
    const list = mergedResidents
      .filter(
        (r) =>
          r.unitName !== "Stock général" &&
          r.fullName !== "Stock général MAS" &&
          (nextUnit === "all" ||
            r.unitName.trim().toLowerCase() === nextUnit.trim().toLowerCase())
      )
      .sort(compareRoomOrder);
    setSelectedResident(list[0]?.fullName || "");
  }

  function handleCategoryChange(next: ProductCategory) {
    const meta = CATEGORY_META[next];
    setCategory(next);
    setContainerCapacity(String(meta.defaultCapacity));
    setUnit(meta.defaultUnit);
    setDosePerAdmin(String(meta.defaultDose));
    setDoseUnit(meta.defaultUnit);
    setAdminsPerDay(String(meta.defaultFreq));
    setMaxOpenDays(meta.defaultMaxOpenDays);
    setOpenedRemaining("0");
    setStatusMsg(null);
  }

  // Treatments already recorded for this exact resident / general stock
  const residentExistingItems = useMemo(() => {
    if (scope === "general") {
      return treatments.filter(
        (t) =>
          t.unitName === "Stock général" ||
          t.residentName === "Stock général MAS"
      );
    }
    if (activeResidentObj) {
      return treatments.filter((t) => t.residentId === activeResidentObj.id);
    }
    return [];
  }, [treatments, scope, activeResidentObj]);

  // Live forecast preview
  const preview = useMemo(() => {
    const today = todayIsoDate();
    const capVal = Math.max(0.1, Number(containerCapacity) || 0);
    const capBase = toMl(capVal, unit);
    const doseVal = Math.max(0.05, Number(dosePerAdmin) || 0);
    const doseBase = toMl(doseVal, doseUnit);
    const freq = Math.max(0.25, Number(adminsPerDay) || 1);
    const dailyBase = Number((doseBase * freq).toFixed(4));
    const sealed = Math.max(0, Math.floor(Number(sealedCount) || 0));
    const openedBase = Math.max(
      0,
      Math.min(capBase, toMl(Number(openedRemaining) || 0, unit))
    );
    const maxDays =
      catMeta.supportsAfterOpeningLimit && maxOpenDays.trim()
        ? Math.max(1, Number(maxOpenDays))
        : null;

    const synthetic: TreatmentRecord = {
      id: "preview",
      residentId: activeResidentObj?.id || "preview-res",
      residentName: effectiveResidentName || "Résident",
      unitName: effectiveUnitName,
      medicationName: productName.trim() || "Produit saisi",
      cipCode: cipCode.trim() || null,
      category,
      containerLabel: catMeta.containerLabel,
      stockMode,
      bottleVolumeValue: capVal,
      bottleVolumeUnit: unit,
      bottleVolumeMl: capBase || 1,
      dosePerAdminValue: doseVal,
      dosePerAdminUnit: doseUnit,
      dosePerAdminMl: doseBase,
      adminsPerDay: freq,
      dailyDoseMl: dailyBase,
      maxBottleDurationDays: maxDays,
      prescriptionStartDate: today,
      prescriptionEndDate: null,
      pharmacyLeadDays: Math.max(0, Number(leadDays) || 0),
      safetyMarginDays: Math.max(0, Number(safetyDays) || 0),
      sealedBottles: sealed,
      openedBottleRemainingMl: openedBase,
      openedBottleStartedAt: openedBase > 0 ? openedStartedAt || today : null,
      lastReconciledAt: today,
      lotExpiryDate: lotExpiryDate || null,
      source: "manual",
      netvieExternalId: null,
      notes: notes.trim() || null,
      updatedAt: today,
    };

    return {
      dailyBase,
      openedBase,
      forecast: calculateTreatmentForecast(synthetic, today),
    };
  }, [
    containerCapacity,
    unit,
    dosePerAdmin,
    doseUnit,
    adminsPerDay,
    sealedCount,
    openedRemaining,
    openedStartedAt,
    catMeta,
    maxOpenDays,
    activeResidentObj,
    effectiveResidentName,
    effectiveUnitName,
    productName,
    cipCode,
    category,
    stockMode,
    leadDays,
    safetyDays,
    lotExpiryDate,
    notes,
  ]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!productName.trim()) {
      setStatusMsg({
        type: "err",
        text: "Indiquez le nom du médicament ou consommable.",
      });
      return;
    }
    if (scope === "resident" && !effectiveResidentName) {
      setStatusMsg({
        type: "err",
        text: "Sélectionnez d'abord un résident dans l'unité.",
      });
      return;
    }

    const capVal = Number(containerCapacity);
    const doseVal = Number(dosePerAdmin);
    const freq = Number(adminsPerDay);
    if (
      !Number.isFinite(capVal) ||
      capVal <= 0 ||
      !Number.isFinite(doseVal) ||
      doseVal <= 0 ||
      !Number.isFinite(freq) ||
      freq <= 0
    ) {
      setStatusMsg({
        type: "err",
        text: "Vérifiez la contenance, la dose par prise et le nombre de prises par jour.",
      });
      return;
    }

    const sealed = Math.max(0, Math.floor(Number(sealedCount) || 0));
    const openedBase = Math.max(
      0,
      Math.min(
        toMl(capVal, unit),
        toMl(Math.max(0, Number(openedRemaining) || 0), unit)
      )
    );

    setSaving(true);
    setStatusMsg(null);
    try {
      await onSaveInitialStock({
        residentName: effectiveResidentName,
        unitName: effectiveUnitName,
        netvieResidentId: activeResidentObj?.netvieId ?? null,
        medicationName: productName.trim(),
        cipCode: cipCode.trim() || null,
        category,
        containerLabel: catMeta.containerLabel,
        stockMode,
        bottleVolumeValue: capVal,
        bottleVolumeUnit: unit,
        dosePerAdminValue: doseVal,
        dosePerAdminUnit: doseUnit,
        adminsPerDay: freq,
        maxBottleDurationDays:
          catMeta.supportsAfterOpeningLimit && maxOpenDays.trim()
            ? Math.max(1, Number(maxOpenDays))
            : null,
        pharmacyLeadDays: Math.max(0, Number(leadDays) || 0),
        safetyMarginDays: Math.max(0, Number(safetyDays) || 0),
        sealedBottles: sealed,
        openedBottleRemainingMl: openedBase,
        openedBottleStartedAt:
          openedBase > 0 ? openedStartedAt || todayIsoDate() : null,
        lotExpiryDate: lotExpiryDate || null,
        source: "manual",
        notes: notes.trim() || null,
      });

      const savedLabel = productName.trim();
      setProductName("");
      setCipCode("");
      setSealedCount("1");
      setOpenedRemaining("0");
      setLotExpiryDate("");
      setNotes("");
      setStatusMsg({
        type: "ok",
        text: `${
          stockMode === "si_besoin"
            ? "Stock « Si besoin » (à part)"
            : "Stock initial régulier"
        } enregistré pour ${effectiveResidentName} : ${savedLabel}.`,
      });
    } catch (err) {
      setStatusMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Impossible d'enregistrer le stock initial.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Scope Switch + Stock régulier vs "Si besoin" Switch */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
        <div className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex items-center gap-1 glass-chrome p-1.5 rounded-full">
          <button
            type="button"
            onClick={() => {
              setScope("resident");
              setStatusMsg(null);
            }}
            className={`relative liquid-btn px-3 sm:px-4 py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
              scope === "resident"
                ? "text-slate-950"
                : "text-slate-700 hover:text-slate-950"
            }`}
          >
            {scope === "resident" && (
              <motion.span
                layoutId="init-scope-pill"
                transition={{
                  type: "spring",
                  bounce: 0,
                  duration: shouldReduceMotion ? 0 : 0.28,
                }}
                className="absolute inset-0 rounded-full bg-white/92 border border-white shadow-xs"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <Users className="size-3.5 text-sky-600 shrink-0" />
              <span className="sm:hidden">Par résident</span>
              <span className="hidden sm:inline">Stock initial par résident</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setScope("general");
              setStatusMsg(null);
            }}
            className={`relative liquid-btn px-3 sm:px-4 py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
              scope === "general"
                ? "text-slate-950"
                : "text-slate-700 hover:text-slate-950"
            }`}
          >
            {scope === "general" && (
              <motion.span
                layoutId="init-scope-pill"
                transition={{
                  type: "spring",
                  bounce: 0,
                  duration: shouldReduceMotion ? 0 : 0.28,
                }}
                className="absolute inset-0 rounded-full bg-white/92 border border-white shadow-xs"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <Building2 className="size-3.5 text-teal-600 shrink-0" />
              <span className="sm:hidden">Stock général MAS</span>
              <span className="hidden sm:inline">Stock initial général MAS</span>
            </span>
          </button>
        </div>

        <div className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex items-center gap-1 glass-chrome p-1.5 rounded-full">
          <button
            type="button"
            onClick={() => {
              setStockMode("regulier");
              setStatusMsg(null);
            }}
            className={`relative liquid-btn px-3 sm:px-3.5 py-2 rounded-full text-xs font-semibold flex items-center justify-center whitespace-nowrap transition-colors ${
              stockMode === "regulier"
                ? "text-slate-950"
                : "text-slate-700 hover:text-slate-950"
            }`}
          >
            {stockMode === "regulier" && (
              <motion.span
                layoutId="init-mode-pill"
                transition={{
                  type: "spring",
                  bounce: 0,
                  duration: shouldReduceMotion ? 0 : 0.28,
                }}
                className="absolute inset-0 rounded-full bg-white/92 border border-white shadow-xs"
              />
            )}
            <span className="relative z-10">Traitement régulier</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setStockMode("si_besoin");
              setStatusMsg(null);
            }}
            className={`relative liquid-btn px-3 sm:px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
              stockMode === "si_besoin"
                ? "text-amber-950"
                : "text-slate-700 hover:text-slate-950"
            }`}
          >
            {stockMode === "si_besoin" && (
              <motion.span
                layoutId="init-mode-pill"
                transition={{
                  type: "spring",
                  bounce: 0,
                  duration: shouldReduceMotion ? 0 : 0.28,
                }}
                className="absolute inset-0 rounded-full bg-amber-400/38 border border-amber-500/60 shadow-xs"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <Sparkles className="size-3.5 text-amber-700 shrink-0" />
              <span className="sm:hidden">« Si besoin »</span>
              <span className="hidden sm:inline">« Si besoin » (stock à part)</span>
            </span>
          </button>
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex items-center gap-1.5 flex-nowrap sm:flex-wrap max-w-full mobile-pill-rail glass-chrome p-1.5 rounded-full">
        {CATEGORY_LIST.map((meta) => {
          const Icon = CATEGORY_ICON[meta.id];
          const active = category === meta.id;
          return (
            <button
              key={meta.id}
              type="button"
              onClick={() => handleCategoryChange(meta.id)}
              className={`relative liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? "text-slate-950"
                  : "text-slate-700 hover:text-slate-950"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="init-cat-pill"
                  transition={{
                    type: "spring",
                    bounce: 0,
                    duration: shouldReduceMotion ? 0 : 0.28,
                  }}
                  className="absolute inset-0 rounded-full bg-white/92 border border-white shadow-xs"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <Icon
                  className={`size-3.5 ${
                    active ? "text-sky-600" : "text-slate-600"
                  }`}
                />
                {meta.shortLabel}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT FORM */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 liquid-glass rounded-[28px] p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-2xl bg-sky-500/15 border border-sky-300/60 flex items-center justify-center text-sky-700 shrink-0">
              <ClipboardPlus className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-950">
                {scope === "general"
                  ? "Saisie du stock initial — Stock général MAS"
                  : "Saisie du stock initial d'un résident"}
                {stockMode === "si_besoin" ? " · « Si besoin »" : ""}
              </h2>
              <p className="text-xs text-slate-700">
                {stockMode === "si_besoin"
                  ? "Stock à part « si besoin » : aucune déduction quotidienne automatique, suivi par prises disponibles."
                  : "Sélectionnez le résident puis enchaînez ses traitements et quantités en réserve."}
              </p>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {stockMode === "si_besoin" && (
              <motion.div
                key="prn-callout"
                initial={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, height: 0 }
                }
                animate={{ opacity: 1, height: "auto" }}
                exit={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, height: 0 }
                }
                transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                className="overflow-hidden"
              >
                <div className="rounded-2xl px-4 py-2.5 bg-amber-400/20 border border-amber-400/55 text-xs font-medium text-amber-950 flex items-center gap-2">
                  <Sparkles className="size-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>Stock « Si besoin » séparé :</strong> rangé à part
                    du traitement quotidien et décompté uniquement lorsque vous
                    cliquez sur <strong>−1 prise</strong>.
                  </span>
                </div>
              </motion.div>
            )}

            {statusMsg && (
              <motion.div
                key={statusMsg.text}
                initial={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: -6, scale: 0.98 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                className={`rounded-2xl px-4 py-3 text-xs font-medium flex items-center gap-2 ${
                  statusMsg.type === "ok"
                    ? "bg-teal-500/15 border border-teal-400/50 text-teal-950"
                    : "bg-rose-500/15 border border-rose-400/50 text-rose-950"
                }`}
              >
                <CheckCircle2 className="size-4 shrink-0" />
                <span>{statusMsg.text}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Unit & Resident Selection */}
          {scope === "resident" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-800 block mb-1.5">
                  Unité
                </label>
                <select
                  value={activeUnit}
                  onChange={(e) => handleUnitChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl text-sm font-medium liquid-glass-input"
                >
                  <option value="all">Toutes les unités</option>
                  {unitNames.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-800 block mb-1.5">
                  Résident ({residentsInUnit.length})
                </label>
                <select
                  value={activeResidentObj?.fullName || ""}
                  onChange={(e) => {
                    setSelectedResident(e.target.value);
                    setStatusMsg(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-2xl text-sm font-medium liquid-glass-input"
                >
                  {residentsInUnit.map((r) => (
                    <option key={r.id} value={r.fullName}>
                      {activeUnit === "all" ? `${r.unitName} · ` : ""}
                      {r.netvieId ? `${r.netvieId} · ` : ""}
                      {r.fullName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Product Name + CIP */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-800 block mb-1.5">
                Nom du médicament ou consommable *
              </label>
              <input
                type="text"
                required
                autoComplete="off"
                enterKeyHint="next"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder={PLACEHOLDER_BY_CATEGORY[category]}
                className="w-full px-3.5 py-2.5 rounded-2xl text-sm font-medium liquid-glass-input"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-800 block mb-1.5">
                Code CIP / ACL
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                value={cipCode}
                onChange={(e) => setCipCode(e.target.value)}
                placeholder="Optionnel"
                className="w-full px-3.5 py-2.5 rounded-2xl text-sm liquid-glass-input"
              />
            </div>
          </div>

          {/* Container Capacity + Initial Stock Quantities */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-800 block mb-1.5">
                Contenu d&apos;1 {catMeta.containerSingular} *
              </label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  inputMode="decimal"
                  enterKeyHint="next"
                  step="any"
                  min="0.1"
                  required
                  value={containerCapacity}
                  onChange={(e) => setContainerCapacity(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-2xl text-sm font-semibold tabular-nums liquid-glass-input"
                />
                {category === "liquide" ? (
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as VolumeUnit)}
                    className="px-2.5 py-2.5 rounded-2xl text-xs font-semibold liquid-glass-input"
                  >
                    <option value="ml">ml</option>
                    <option value="cl">cl</option>
                  </select>
                ) : (
                  <span className="px-2.5 py-2.5 rounded-2xl text-xs font-semibold liquid-glass-subtle flex items-center text-slate-800 shrink-0">
                    {catMeta.unitPlural}
                  </span>
                )}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-800 block mb-1.5">
                {catMeta.containerPlural.charAt(0).toUpperCase() +
                  catMeta.containerPlural.slice(1)}{" "}
                neufs (fermés) *
              </label>
              <input
                type="number"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="next"
                min="0"
                step="1"
                required
                value={sealedCount}
                onChange={(e) => setSealedCount(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-2xl text-sm font-semibold tabular-nums liquid-glass-input"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-800 block mb-1.5">
                Reste entamé ({category === "liquide" ? unit : catMeta.unitPlural})
              </label>
              <input
                type="number"
                inputMode="decimal"
                enterKeyHint="next"
                min="0"
                step="any"
                value={openedRemaining}
                onChange={(e) => setOpenedRemaining(e.target.value)}
                placeholder="0 si aucun ouvert"
                className="w-full px-3.5 py-2.5 rounded-2xl text-sm font-semibold tabular-nums liquid-glass-input"
              />
            </div>
          </div>

          {/* Posology */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-800 block mb-1.5">
                Quantité par prise *
              </label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  inputMode="decimal"
                  enterKeyHint="next"
                  step="any"
                  min="0.05"
                  required
                  value={dosePerAdmin}
                  onChange={(e) => setDosePerAdmin(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl text-sm font-semibold tabular-nums liquid-glass-input"
                />
                {category === "liquide" ? (
                  <select
                    value={doseUnit}
                    onChange={(e) => setDoseUnit(e.target.value as VolumeUnit)}
                    className="px-3 py-2.5 rounded-2xl text-xs font-semibold liquid-glass-input"
                  >
                    <option value="ml">ml</option>
                    <option value="cl">cl</option>
                  </select>
                ) : (
                  <span className="px-3 py-2.5 rounded-2xl text-xs font-semibold liquid-glass-subtle flex items-center text-slate-800 shrink-0">
                    {catMeta.unitPlural}
                  </span>
                )}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-800 block mb-1.5">
                {stockMode === "si_besoin"
                  ? "Prises max / jour (repère)"
                  : "Nombre de prises par jour *"}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  inputMode="decimal"
                  enterKeyHint="done"
                  step="0.25"
                  min="0.25"
                  required
                  value={adminsPerDay}
                  onChange={(e) => setAdminsPerDay(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl text-sm font-semibold tabular-nums liquid-glass-input"
                />
                <span className="text-xs font-semibold text-slate-700 whitespace-nowrap tabular-nums">
                  = {formatUnitShort(preview.dailyBase, category === "liquide" ? "ml" : "unite", category)}/j
                </span>
              </div>
            </div>
          </div>

          {/* Collapsible Advanced Shelf-life & Pharmacy Options */}
          <div>
            <button
              type="button"
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950"
            >
              <ChevronDown
                className={`size-3.5 transition-transform duration-200 ease-[var(--ease-out)] ${
                  showAdvanced ? "rotate-180" : ""
                }`}
              />
              Stabilité après ouverture, date du lot &amp; délais pharmacie
            </button>

            <AnimatePresence initial={false}>
              {showAdvanced && (
                <motion.div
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
                  <div className="mt-3 pt-3 border-t border-white/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {catMeta.supportsAfterOpeningLimit && (
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                          Stabilité ouvert (j)
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="1"
                          placeholder="Ex. 30"
                          value={maxOpenDays}
                          onChange={(e) => setMaxOpenDays(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl text-xs liquid-glass-input"
                        />
                      </div>
                    )}
                    {Number(openedRemaining) > 0 && (
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                          Entamé ouvert le
                        </label>
                        <input
                          type="date"
                          value={openedStartedAt}
                          onChange={(e) => setOpenedStartedAt(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl text-xs liquid-glass-input"
                        />
                      </div>
                    )}
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        Péremption du lot
                      </label>
                      <input
                        type="date"
                        value={lotExpiryDate}
                        onChange={(e) => setLotExpiryDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl text-xs liquid-glass-input"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        Délai pharmacie (j)
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={leadDays}
                        onChange={(e) => setLeadDays(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl text-xs liquid-glass-input"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        Marge sécurité (j)
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={safetyDays}
                        onChange={(e) => setSafetyDays(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl text-xs liquid-glass-input"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-4">
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        Précision / moment de prise (optionnel)
                      </label>
                      <input
                        type="text"
                        enterKeyHint="done"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Ex. Matin et soir pendant les repas"
                        className="w-full px-3 py-2 rounded-xl text-xs liquid-glass-input"
                      />
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-600">
              Cible :{" "}
              <strong className="text-slate-900">
                {effectiveResidentName || "Aucun résident"}
              </strong>
              {activeResidentObj?.netvieId
                ? ` (${activeResidentObj.netvieId})`
                : ""}
            </span>

            <button
              type="submit"
              disabled={saving}
              className="liquid-btn glass-primary-button inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-white text-xs font-semibold disabled:opacity-50"
            >
              <PackageCheck className="size-4" />
              {saving
                ? "Enregistrement..."
                : "Enregistrer ce stock initial"}
            </button>
          </div>
        </form>

        {/* RIGHT PREVIEW + RECORDED ITEMS FOR THIS RESIDENT */}
        <div className="lg:col-span-5 space-y-5">
          {/* Forecast Preview */}
          <div className="liquid-glass rounded-[28px] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                {stockMode === "si_besoin"
                  ? "Aperçu stock « Si besoin »"
                  : "Aperçu autonomie"}
              </span>
              <AlertBadge level={preview.forecast.alertLevel} />
            </div>

            {stockMode === "si_besoin" ? (
              <>
                <div className="liquid-glass-subtle rounded-2xl p-4 space-y-1">
                  <div className="text-xs text-slate-600">
                    Réserve disponible à la demande
                  </div>
                  <div className="text-3xl font-bold text-slate-950 text-display tabular-nums">
                    {preview.forecast.remainingDoses} prise
                    {preview.forecast.remainingDoses > 1 ? "s" : ""}
                  </div>
                  <div className="text-xs text-slate-700">
                    Soit {preview.forecast.totalRemainingMl}{" "}
                    {category === "liquide" ? "ml" : catMeta.unitPlural} en stock
                    à part (pas de déduction automatique)
                  </div>
                </div>
                <div className="liquid-glass-subtle rounded-2xl p-3.5 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Dose unitaire</span>
                    <span className="font-semibold text-slate-950 tabular-nums">
                      {dosePerAdmin} {category === "liquide" ? doseUnit : catMeta.unitPlural}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Statut</span>
                    <span className="font-semibold text-amber-900">
                      Stock « Si besoin » (à part)
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="liquid-glass-subtle rounded-2xl p-4 space-y-1">
                  <div className="text-xs text-slate-600">
                    Stock saisi estimé à
                  </div>
                  <div className="text-3xl font-bold text-slate-950 text-display tabular-nums">
                    {preview.forecast.totalRemainingDays} jour
                    {preview.forecast.totalRemainingDays > 1 ? "s" : ""}
                  </div>
                  <div className="text-xs text-slate-700">
                    1 {catMeta.containerSingular} dure{" "}
                    <strong>{preview.forecast.effectiveDaysPerBottle} j</strong>{" "}
                    (conso :{" "}
                    {formatUnitShort(
                      preview.dailyBase,
                      category === "liquide" ? "ml" : "unite",
                      category
                    )}
                    /jour)
                  </div>
                </div>

                <div className="liquid-glass-subtle rounded-2xl p-3.5 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Épuisement prévu</span>
                    <span className="font-semibold text-slate-950 tabular-nums">
                      {formatFrDate(preview.forecast.stockoutDate)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">À commander avant le</span>
                    <span className="font-semibold text-slate-950 tabular-nums">
                      {formatFrDate(preview.forecast.reorderDate)}
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Existing stocks already saved for selected resident / general */}
          <div className="liquid-glass rounded-[28px] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Déjà enregistrés ·{" "}
                {scope === "general"
                  ? "Stock général MAS"
                  : effectiveResidentName}
              </h3>
              <span className="text-xs font-semibold text-slate-700 tabular-nums">
                {residentExistingItems.length}
              </span>
            </div>

            {residentExistingItems.length === 0 ? (
              <div className="liquid-glass-subtle rounded-2xl p-4 text-xs text-slate-600">
                Aucun stock initial saisi pour{" "}
                {scope === "general"
                  ? "le stock général MAS"
                  : effectiveResidentName || "ce résident"}{" "}
                pour le moment.
              </div>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto scroll-contain pr-1">
                {residentExistingItems.map((t) => {
                  const isPrn = t.stockMode === "si_besoin";
                  return (
                    <div
                      key={t.id}
                      className="liquid-glass-subtle rounded-2xl p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-950 truncate">
                            {t.medicationName}
                          </span>
                          {isPrn && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/30 border border-amber-500/50 text-amber-950 shrink-0">
                              Si besoin
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-700 tabular-nums">
                          {t.sealedBottles}{" "}
                          {formatContainerPlural(
                            t.sealedBottles,
                            t.category,
                            t.containerLabel
                          )}{" "}
                          neuf{t.sealedBottles > 1 ? "s" : ""}
                          {t.openedBottleRemainingMl > 0
                            ? ` + ${formatUnitShort(
                                t.openedBottleRemainingMl,
                                t.bottleVolumeUnit === "unite" ? "unite" : "ml",
                                t.category
                              )} entamé`
                            : ""}{" "}
                          ·{" "}
                          {isPrn
                            ? `${t.forecast.remainingDoses} prise${t.forecast.remainingDoses > 1 ? "s" : ""}`
                            : `${t.forecast.totalRemainingDays} j`}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isPrn && onConsumePrnDose && t.forecast.remainingDoses > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerTactileTap();
                              void onConsumePrnDose(t);
                            }}
                            className="liquid-btn px-2.5 py-1 rounded-full bg-amber-400/30 hover:bg-amber-400/45 border border-amber-500/50 text-[10px] font-bold text-amber-950 tabular-nums"
                          >
                            −1 prise
                          </button>
                        )}
                        <AlertBadge level={t.forecast.alertLevel} />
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
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
