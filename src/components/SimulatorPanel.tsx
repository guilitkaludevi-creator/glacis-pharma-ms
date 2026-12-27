"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Building2,
  Calculator,
  CalendarClock,
  ChevronDown,
  Droplets,
  Package,
  Pill,
  PlusCircle,
  ShieldPlus,
  UserRound,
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
  TreatmentRecord,
  UpsertTreatmentInput,
  VolumeUnit,
} from "@/lib/types";
import { AlertBadge } from "./AlertBadge";

interface SimulatorPanelProps {
  residents: Resident[];
  defaultLeadDays: number;
  defaultSafetyDays: number;
  initialScope?: "resident" | "general";
  initialUnitName?: string;
  initialResidentName?: string;
  onSaveTreatment: (input: UpsertTreatmentInput) => Promise<void>;
}

const CATEGORY_ICON: Record<ProductCategory, typeof Droplets> = {
  liquide: Droplets,
  comprime: Pill,
  protection: ShieldPlus,
  pansement: Package,
  consommable: Package,
};

export function SimulatorPanel({
  residents,
  defaultLeadDays,
  defaultSafetyDays,
  initialScope = "resident",
  initialUnitName,
  initialResidentName,
  onSaveTreatment,
}: SimulatorPanelProps) {
  const mergedResidents = useMemo(
    () => mergeWithRealMasResidents(residents),
    [residents]
  );

  const unitOptions = useMemo(() => {
    const set = new Set<string>(["Unité 1", "Unité 2", "Unité 3"]);
    for (const r of mergedResidents) {
      if (r.unitName && r.unitName !== "Stock général") {
        set.add(r.unitName);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "fr"));
  }, [mergedResidents]);

  const [scope, setScope] = useState<"resident" | "general">(initialScope);
  const [selectedUnit, setSelectedUnit] = useState(
    initialUnitName && initialUnitName !== "Stock général"
      ? initialUnitName
      : "Unité 1"
  );
  const activeUnit =
    selectedUnit === "all"
      ? "all"
      : unitOptions.find(
          (u) => u.toLowerCase() === selectedUnit.trim().toLowerCase()
        ) || unitOptions[0];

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
          const nA = parseInt((a.netvieId || "").replace(/\D/g, ""), 10);
          const nB = parseInt((b.netvieId || "").replace(/\D/g, ""), 10);
          if (!Number.isNaN(nA) && !Number.isNaN(nB) && nA !== nB) {
            return nA - nB;
          }
          return a.fullName.localeCompare(b.fullName, "fr");
        }),
    [mergedResidents, activeUnit]
  );

  const [selectedResident, setSelectedResident] = useState(
    initialResidentName && initialResidentName !== "Stock général MAS"
      ? initialResidentName
      : ""
  );
  const [customResidentName, setCustomResidentName] = useState("");

  const activeResidentValue =
    selectedResident === "__custom__"
      ? "__custom__"
      : residentsInUnit.find(
          (r) =>
            r.fullName.toLowerCase() === selectedResident.trim().toLowerCase()
        )?.fullName ||
        residentsInUnit[0]?.fullName ||
        "__custom__";
  const activeResidentObj = useMemo(
    () =>
      activeResidentValue === "__custom__"
        ? null
        : residentsInUnit.find((r) => r.fullName === activeResidentValue) ||
          null,
    [residentsInUnit, activeResidentValue]
  );

  const [category, setCategory] = useState<ProductCategory>(
    initialScope === "general" ? "protection" : "liquide"
  );
  const [productName, setProductName] = useState("");
  const [containerCapacity, setContainerCapacity] = useState(
    String(
      initialScope === "general"
        ? CATEGORY_META.protection.defaultCapacity
        : CATEGORY_META.liquide.defaultCapacity
    )
  );
  const [unit, setUnit] = useState<VolumeUnit>(
    initialScope === "general"
      ? CATEGORY_META.protection.defaultUnit
      : CATEGORY_META.liquide.defaultUnit
  );
  const [dailyQty, setDailyQty] = useState(
    initialScope === "general" ? "4" : "5"
  );
  const [dailyUnit, setDailyUnit] = useState<VolumeUnit>(
    initialScope === "general"
      ? CATEGORY_META.protection.defaultUnit
      : CATEGORY_META.liquide.defaultUnit
  );
  const [stockCount, setStockCount] = useState("1");

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [maxOpenDays, setMaxOpenDays] = useState(
    CATEGORY_META.liquide.defaultMaxOpenDays
  );
  const [leadDays, setLeadDays] = useState(String(defaultLeadDays));
  const [safetyDays, setSafetyDays] = useState(String(defaultSafetyDays));

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const shouldReduceMotion = useReducedMotion();

  const catMeta = CATEGORY_META[category];

  function handleScopeChange(nextScope: "resident" | "general") {
    setScope(nextScope);
    setSavedMsg(null);
    if (nextScope === "general" && category === "liquide") {
      selectCategory("protection");
    } else if (nextScope === "resident" && category === "protection") {
      selectCategory("liquide");
    }
  }

  function handleUnitChange(nextUnit: string) {
    setSelectedUnit(nextUnit);
    const firstInUnit = mergedResidents.find(
      (r) =>
        r.unitName !== "Stock général" &&
        r.fullName !== "Stock général MAS" &&
        (nextUnit === "all" ||
          r.unitName.trim().toLowerCase() === nextUnit.trim().toLowerCase())
    );
    if (firstInUnit) {
      setSelectedResident(firstInUnit.fullName);
      setCustomResidentName("");
    }
  }

  function selectCategory(next: ProductCategory) {
    const meta = CATEGORY_META[next];
    setCategory(next);
    setContainerCapacity(String(meta.defaultCapacity));
    setUnit(meta.defaultUnit);
    setDailyQty(
      String(Number((meta.defaultDose * meta.defaultFreq).toFixed(2)))
    );
    setDailyUnit(meta.defaultUnit);
    setMaxOpenDays(meta.defaultMaxOpenDays);
    setSavedMsg(null);
  }

  const effectiveResidentName =
    scope === "general"
      ? "Stock général MAS"
      : activeResidentValue === "__custom__"
      ? customResidentName.trim() ||
        `Nouveau résident (${activeUnit === "all" ? "Unité 1" : activeUnit})`
      : activeResidentObj?.fullName || activeResidentValue;
  const effectiveUnitName =
    scope === "general"
      ? "Stock général"
      : activeResidentObj?.unitName ||
        (activeUnit === "all" ? "Unité 1" : activeUnit);

  const result = useMemo(() => {
    const today = todayIsoDate();
    const capVal = Math.max(0.1, Number(containerCapacity) || 1);
    const dVal = Math.max(0.05, Number(dailyQty) || 1);
    const capBase = toMl(capVal, unit);
    const dBase = toMl(dVal, dailyUnit);
    const count = Math.max(1, Math.floor(Number(stockCount) || 1));
    const maxDays =
      catMeta.supportsAfterOpeningLimit && maxOpenDays.trim()
        ? Math.max(1, Number(maxOpenDays))
        : null;

    const synthetic: TreatmentRecord = {
      id: "sim",
      residentId: "sim-res",
      residentName: effectiveResidentName,
      unitName: effectiveUnitName,
      medicationName: productName,
      cipCode: null,
      category,
      containerLabel: catMeta.containerLabel,
      bottleVolumeValue: capVal,
      bottleVolumeUnit: unit,
      bottleVolumeMl: capBase,
      dosePerAdminValue: dVal,
      dosePerAdminUnit: dailyUnit,
      dosePerAdminMl: dBase,
      adminsPerDay: 1,
      dailyDoseMl: dBase,
      maxBottleDurationDays: maxDays,
      prescriptionStartDate: today,
      prescriptionEndDate: null,
      pharmacyLeadDays: Math.max(0, Number(leadDays) || 0),
      safetyMarginDays: Math.max(0, Number(safetyDays) || 0),
      sealedBottles: Math.max(0, count - 1),
      openedBottleRemainingMl: capBase,
      openedBottleStartedAt: today,
      lastReconciledAt: today,
      lotExpiryDate: null,
      source: "manual",
      netvieExternalId: null,
      notes: null,
      updatedAt: today,
    };

    return {
      synthetic,
      forecast: calculateTreatmentForecast(synthetic, today),
    };
  }, [
    category,
    catMeta,
    containerCapacity,
    unit,
    dailyQty,
    dailyUnit,
    stockCount,
    effectiveResidentName,
    effectiveUnitName,
    productName,
    maxOpenDays,
    leadDays,
    safetyDays,
  ]);

  async function handleAddStock() {
    setSaving(true);
    setSavedMsg(null);
    try {
      const count = Math.max(1, Math.floor(Number(stockCount) || 1));
      const today = todayIsoDate();
      await onSaveTreatment({
        residentName: effectiveResidentName,
        unitName: effectiveUnitName,
        medicationName: productName.trim() || catMeta.shortLabel,
        category,
        containerLabel: catMeta.containerLabel,
        bottleVolumeValue: Number(containerCapacity) || 1,
        bottleVolumeUnit: unit,
        dosePerAdminValue: Number(dailyQty) || 1,
        dosePerAdminUnit: dailyUnit,
        adminsPerDay: 1,
        maxBottleDurationDays:
          catMeta.supportsAfterOpeningLimit && maxOpenDays.trim()
            ? Number(maxOpenDays)
            : null,
        pharmacyLeadDays: Number(leadDays) || 3,
        safetyMarginDays: Number(safetyDays) || 4,
        sealedBottles: Math.max(0, count - 1),
        openedBottleRemainingMl: result.synthetic.bottleVolumeMl,
        openedBottleStartedAt: today,
        source: "manual",
      });
      setSavedMsg("Enregistré dans Firestore.");
    } catch (err) {
      setSavedMsg(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setSaving(false);
    }
  }

  const containerWord = catMeta.containerSingular;
  const containerPlural = formatContainerPlural(
    Number(stockCount) || 1,
    category,
    catMeta.containerLabel
  );
  const cmdPlural = formatContainerPlural(
    result.forecast.recommendedOrderBottles,
    category,
    catMeta.containerLabel
  );

  return (
    <div className="max-w-4xl space-y-4">
      {/* Scope Switcher: Par résident vs Stock général */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="glass-chrome rounded-full p-1 grid grid-cols-2 w-full sm:w-auto sm:inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleScopeChange("resident")}
            className={`relative liquid-btn inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
              scope === "resident"
                ? "text-slate-950"
                : "text-slate-700 hover:text-slate-950"
            }`}
          >
            {scope === "resident" && (
              <motion.span
                layoutId="sim-scope-pill"
                transition={{
                  type: "spring",
                  bounce: 0,
                  duration: shouldReduceMotion ? 0 : 0.28,
                }}
                className="absolute inset-0 rounded-full bg-white/92 border border-white shadow-xs"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <UserRound className="size-3.5 text-sky-600 shrink-0" />
              <span className="sm:hidden">Par résident</span>
              <span className="hidden sm:inline">Calculateur par résident</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleScopeChange("general")}
            className={`relative liquid-btn inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
              scope === "general"
                ? "text-slate-950"
                : "text-slate-700 hover:text-slate-950"
            }`}
          >
            {scope === "general" && (
              <motion.span
                layoutId="sim-scope-pill"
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
              <span className="hidden sm:inline">Calculateur stock général</span>
            </span>
          </button>
        </div>
      </div>

      {/* Category Pills */}
      <div className="glass-chrome rounded-full p-1.5 flex items-center gap-1 flex-nowrap sm:flex-wrap max-w-full mobile-pill-rail">
        {CATEGORY_LIST.map((item) => {
          const Icon = CATEGORY_ICON[item.id];
          const active = category === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectCategory(item.id)}
              className={`relative liquid-btn inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? "text-slate-950"
                  : "text-slate-700 hover:text-slate-950"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="sim-cat-pill"
                  transition={{
                    type: "spring",
                    bounce: 0,
                    duration: shouldReduceMotion ? 0 : 0.28,
                  }}
                  className="absolute inset-0 rounded-full bg-white/92 border border-white shadow-xs"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-2">
                <Icon
                  className={`size-3.5 ${
                    active ? "text-sky-600" : "text-slate-600"
                  }`}
                />
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Destination + 3 core numbers */}
        <div className="lg:col-span-7 liquid-glass rounded-[28px] p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-2xl bg-sky-500/15 border border-sky-300/60 flex items-center justify-center text-sky-700">
              <Calculator className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-950">
                {scope === "resident"
                  ? "Calcul pour un résident"
                  : "Calcul pour le stock général MAS"}
              </h2>
              <p className="text-xs text-slate-700">
                3 chiffres suffisent pour calculer la durée exacte et la
                recommande.
              </p>
            </div>
          </div>

          {scope === "resident" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-800">
                  Unité
                </span>
                <select
                  value={activeUnit}
                  onChange={(e) => handleUnitChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm font-medium liquid-glass-input"
                >
                  <option value="all">Toutes les unités</option>
                  {unitOptions.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-800">
                  Résident ({residentsInUnit.length})
                </span>
                <select
                  value={activeResidentValue}
                  onChange={(e) => setSelectedResident(e.target.value)}
                  className="w-full pl-3 pr-2 py-2.5 rounded-xl text-sm font-medium liquid-glass-input"
                >
                  {residentsInUnit.map((r) => (
                    <option key={r.id} value={r.fullName}>
                      {activeUnit === "all" ? `${r.unitName} · ` : ""}
                      {r.netvieId ? `${r.netvieId} · ` : ""}
                      {r.fullName}
                    </option>
                  ))}
                  <option value="__custom__">+ Saisir un autre nom...</option>
                </select>
              </label>

              {activeResidentValue === "__custom__" && (
                <input
                  type="text"
                  value={customResidentName}
                  onChange={(e) => setCustomResidentName(e.target.value)}
                  placeholder="Nom du résident"
                  className="sm:col-span-2 w-full px-3.5 py-2 rounded-xl text-sm liquid-glass-input"
                />
              )}
            </div>
          )}

          <div className="space-y-4">
            {/* 1. Contenu */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-800">
                1. Contenu d&apos;1 {containerWord}
              </span>
              <div className="flex gap-2">
                <input
                  type="number"
                  inputMode={category === "liquide" ? "decimal" : "numeric"}
                  enterKeyHint="next"
                  step={category === "liquide" ? "0.1" : "1"}
                  min="0.1"
                  value={containerCapacity}
                  onChange={(e) => setContainerCapacity(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl text-base font-semibold tabular-nums liquid-glass-input"
                />
                {category === "liquide" ? (
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as VolumeUnit)}
                    className="px-4 py-3 rounded-2xl text-sm font-semibold liquid-glass-input"
                  >
                    <option value="ml">ml</option>
                    <option value="cl">cl</option>
                  </select>
                ) : (
                  <span className="px-4 py-3 rounded-2xl text-xs font-semibold liquid-glass-subtle flex items-center text-slate-800 whitespace-nowrap">
                    {catMeta.unitPlural}
                  </span>
                )}
              </div>
            </div>

            {/* 2. Consommation par jour */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-800">
                2. Quantité utilisée par jour
              </span>
              <div className="flex gap-2">
                <input
                  type="number"
                  inputMode="decimal"
                  enterKeyHint="next"
                  step={category === "liquide" ? "0.1" : "0.5"}
                  min="0.05"
                  value={dailyQty}
                  onChange={(e) => setDailyQty(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl text-base font-semibold tabular-nums liquid-glass-input"
                />
                {category === "liquide" ? (
                  <select
                    value={dailyUnit}
                    onChange={(e) => setDailyUnit(e.target.value as VolumeUnit)}
                    className="px-4 py-3 rounded-2xl text-sm font-semibold liquid-glass-input"
                  >
                    <option value="ml">ml / jour</option>
                    <option value="cl">cl / jour</option>
                  </select>
                ) : (
                  <span className="px-4 py-3 rounded-2xl text-xs font-semibold liquid-glass-subtle flex items-center text-slate-800 whitespace-nowrap">
                    {catMeta.unitPlural} / jour
                  </span>
                )}
              </div>
            </div>

            {/* 3. Nombre en stock */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-800">
                3. Nombre de {catMeta.containerPlural} en stock
              </span>
              <input
                type="number"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                min="1"
                value={stockCount}
                onChange={(e) => setStockCount(e.target.value)}
                className="w-full px-4 py-3 rounded-2xl text-base font-semibold tabular-nums liquid-glass-input"
              />
            </div>
          </div>

          {/* Enregistrement rapide + options avancées */}
          <div className="pt-2 border-t border-white/55 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                aria-expanded={showAdvanced}
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-900 hover:underline"
              >
                <ChevronDown
                  className={`size-3.5 transition-transform duration-200 ease-[var(--ease-out)] ${
                    showAdvanced ? "rotate-180" : ""
                  }`}
                />
                {showAdvanced
                  ? "Masquer le nom & options"
                  : "Nom du produit & options"}
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAddStock()}
                className="liquid-btn glass-primary-button inline-flex items-center gap-2 px-4 py-2 rounded-full text-white text-xs font-semibold disabled:opacity-60"
              >
                <PlusCircle className="size-3.5" />
                {saving
                  ? "Enregistrement..."
                  : scope === "resident"
                  ? "Enregistrer pour ce résident"
                  : "Enregistrer en stock général"}
              </button>
            </div>

            <AnimatePresence initial={false}>
              {savedMsg && (
                <motion.div
                  key={savedMsg}
                  initial={
                    shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }
                  }
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                  className="text-xs font-semibold text-teal-900"
                >
                  {savedMsg}
                </motion.div>
              )}
            </AnimatePresence>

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
                  <div className="space-y-3 pt-2">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-slate-700">
                        Nom du médicament / consommable
                      </span>
                      <input
                        type="text"
                        autoComplete="off"
                        enterKeyHint="done"
                        value={productName}
                        onChange={(e) => setProductName(e.target.value)}
                        placeholder={`Ex. ${catMeta.exampleName}`}
                        className="w-full px-3.5 py-2 rounded-xl text-sm liquid-glass-input"
                      />
                    </label>

                    <div className="grid grid-cols-3 gap-2.5">
                      {catMeta.supportsAfterOpeningLimit && (
                        <label className="space-y-1">
                          <span className="text-[11px] font-medium text-slate-700">
                            Max après ouv. (j)
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min="1"
                            placeholder="Illimité"
                            value={maxOpenDays}
                            onChange={(e) => setMaxOpenDays(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl text-xs tabular-nums liquid-glass-input"
                          />
                        </label>
                      )}
                      <label className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-700">
                          Délai livr. (j)
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          value={leadDays}
                          onChange={(e) => setLeadDays(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl text-xs tabular-nums liquid-glass-input"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-700">
                          Marge sécu. (j)
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          value={safetyDays}
                          onChange={(e) => setSafetyDays(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl text-xs tabular-nums liquid-glass-input"
                        />
                      </label>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Right: Big Clear Outcome */}
        <div className="lg:col-span-5 liquid-glass rounded-[28px] p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <CalendarClock className="size-4 text-sky-700" />
              Résultat
            </span>
            <AlertBadge level={result.forecast.alertLevel} />
          </div>

          <div className="liquid-glass-subtle rounded-2xl p-5 space-y-1">
            <div className="text-xs font-medium text-slate-700">
              1 {containerWord} dure
            </div>
            <div className="text-4xl font-bold text-display tabular-nums text-slate-950">
              {result.forecast.effectiveDaysPerBottle} jours
            </div>
            <div className="text-xs text-slate-600">
              {result.forecast.limitingFactor === "ouverture"
                ? `Plafonné à ${maxOpenDays} j après ouverture (${result.forecast.discardedMlPerBottle} ml non utilisés)`
                : `Pour ${formatUnitShort(
                    result.synthetic.dailyDoseMl,
                    category === "liquide" ? "ml" : "unite",
                    category
                  )}/jour`}
            </div>
          </div>

          <div className="liquid-glass-subtle rounded-2xl p-4 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-700">Destination</span>
              <strong className="text-slate-950 truncate max-w-[180px]">
                {effectiveResidentName}
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-700">
                Avec {stockCount || 1} {containerPlural}
              </span>
              <strong className="tabular-nums text-slate-950">
                {result.forecast.totalRemainingDays} jours
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-700">Épuisement prévu</span>
              <strong className="tabular-nums text-slate-950">
                {formatFrDate(result.forecast.stockoutDate)}
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-700">À commander avant le</span>
              <strong className="tabular-nums text-sky-900">
                {formatFrDate(result.forecast.reorderDate)}
              </strong>
            </div>
            <div className="flex justify-between pt-2 border-t border-white/60 text-xs">
              <span className="text-slate-600">Prévision 30 jours</span>
              <span className="font-semibold tabular-nums text-slate-900">
                {result.forecast.recommendedOrderBottles} {cmdPlural}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
