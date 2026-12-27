"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  FolderUp,
  UploadCloud,
  UserRound,
} from "lucide-react";
import { extractTextFromBrowserFile } from "@/lib/browser-pdf";
import { formatFrDate } from "@/lib/calculator";
import {
  parseDeliveryNoteText,
  parseNetvieExportText,
  type ParsedDeliveryNote,
} from "@/lib/parsers";
import { mergeWithRealMasResidents } from "@/lib/residents-seed";
import type {
  AutomationLog,
  DeliveryNoteRecord,
  Resident,
  UpsertTreatmentInput,
} from "@/lib/types";

interface IngestionPanelProps {
  residents?: Resident[];
  deliveryNotes: DeliveryNoteRecord[];
  logs: AutomationLog[];
  onIngestDeliveryNote: (
    parsed: ParsedDeliveryNote,
    fileName: string
  ) => Promise<string>;
  onIngestNetvieInputs: (
    inputs: UpsertTreatmentInput[],
    fileName: string
  ) => Promise<string>;
}

export function IngestionPanel({
  residents = [],
  deliveryNotes,
  logs,
  onIngestDeliveryNote,
  onIngestNetvieInputs,
}: IngestionPanelProps) {
  const mergedResidents = useMemo(
    () => mergeWithRealMasResidents(residents),
    [residents]
  );

  const unitNames = useMemo(() => {
    const set = new Set<string>(["Unité 1", "Unité 2", "Unité 3"]);
    for (const r of mergedResidents) {
      if (r.unitName && r.unitName !== "Stock général") set.add(r.unitName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "fr"));
  }, [mergedResidents]);

  const [rxScope, setRxScope] = useState<"global" | "resident">("global");
  const [selectedUnit, setSelectedUnit] = useState<string>("Unité 1");

  const residentsInUnit = useMemo(
    () =>
      mergedResidents
        .filter(
          (r) =>
            r.unitName !== "Stock général" &&
            r.unitName.toLowerCase() === selectedUnit.toLowerCase()
        )
        .sort((a, b) => {
          const nA = parseInt((a.netvieId || "").replace(/\D/g, ""), 10);
          const nB = parseInt((b.netvieId || "").replace(/\D/g, ""), 10);
          if (!Number.isNaN(nA) && !Number.isNaN(nB) && nA !== nB) {
            return nA - nB;
          }
          return a.fullName.localeCompare(b.fullName, "fr");
        }),
    [mergedResidents, selectedUnit]
  );

  const [selectedResident, setSelectedResident] = useState<string>("");
  const activeResidentObj =
    residentsInUnit.find(
      (r) => r.fullName.toLowerCase() === selectedResident.trim().toLowerCase()
    ) ||
    residentsInUnit[0] ||
    null;

  const [busyKind, setBusyKind] = useState<"delivery" | "netsoins" | null>(
    null
  );
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [dragTarget, setDragTarget] = useState<"delivery" | "netsoins" | null>(
    null
  );
  const [showMore, setShowMore] = useState(false);
  const [manualText, setManualText] = useState("");
  const [manualKind, setManualKind] = useState<"delivery" | "netsoins">(
    "netsoins"
  );
  const shouldReduceMotion = useReducedMotion();

  async function processRawContent(
    rawText: string,
    fileName: string,
    kind: "delivery" | "netsoins"
  ) {
    if (!rawText.trim()) {
      throw new Error("Le fichier fourni ne contient aucun texte exploitable.");
    }

    if (kind === "delivery") {
      const parsed = parseDeliveryNoteText(rawText, fileName);
      if (parsed.items.length === 0) {
        throw new Error("Aucune ligne reconnue dans ce bon de livraison.");
      }
      const msg = await onIngestDeliveryNote(parsed, fileName);
      setFeedback({ type: "ok", text: msg });
    } else {
      const treatments = parseNetvieExportText(rawText, {
        targetResident:
          rxScope === "resident" && activeResidentObj
            ? {
                fullName: activeResidentObj.fullName,
                unitName: activeResidentObj.unitName,
                netvieId: activeResidentObj.netvieId,
              }
            : null,
        knownResidents: mergedResidents,
        fileName,
      });
      if (treatments.length === 0) {
        throw new Error(
          "Aucune prescription NETSoins valide détectée dans ce fichier (.xlsx, .pdf, .csv, .json)."
        );
      }
      const msg = await onIngestNetvieInputs(treatments, fileName);
      setFeedback({ type: "ok", text: msg });
    }
  }

  async function uploadFile(file: File, kind: "delivery" | "netsoins") {
    setBusyKind(kind);
    setFeedback(null);
    try {
      const rawText = await extractTextFromBrowserFile(file);
      await processRawContent(rawText, file.name, kind);
    } catch (e) {
      setFeedback({
        type: "err",
        text: e instanceof Error ? e.message : "Erreur d'analyse du fichier.",
      });
    } finally {
      setBusyKind(null);
    }
  }

  async function submitRawText() {
    if (!manualText.trim()) return;
    setBusyKind(manualKind);
    setFeedback(null);
    try {
      await processRawContent(
        manualText,
        manualKind === "delivery" ? "coller-bl.txt" : "coller-netsoins.txt",
        manualKind
      );
      setManualText("");
    } catch (e) {
      setFeedback({
        type: "err",
        text: e instanceof Error ? e.message : "Erreur d'analyse.",
      });
    } finally {
      setBusyKind(null);
    }
  }

  return (
    <div className="space-y-5">
      <AnimatePresence initial={false}>
        {feedback && (
          <motion.div
            key={feedback.text}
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
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className={`liquid-glass rounded-2xl p-4 flex items-center gap-3 text-sm font-medium ${
              feedback.type === "ok"
                ? "text-teal-950 border-teal-400/50 bg-teal-400/15"
                : "text-rose-950 border-rose-400/50 bg-rose-400/15"
            }`}
          >
            {feedback.type === "ok" ? (
              <CheckCircle2 className="size-5 text-teal-700 shrink-0" />
            ) : (
              <AlertCircle className="size-5 text-rose-700 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2 Clean File Import Dropzones */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* NETSoins Prescriptions File Import */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragTarget("netsoins");
          }}
          onDragLeave={() => setDragTarget(null)}
          onDrop={(e) => {
            e.preventDefault();
            setDragTarget(null);
            const file = e.dataTransfer.files?.[0];
            if (file) void uploadFile(file, "netsoins");
          }}
          className={`liquid-glass rounded-[28px] p-5 space-y-4 transition-[transform,box-shadow,border-color,background-color] duration-200 ease-[var(--ease-out)] ${
            dragTarget === "netsoins" ? "ring-2 ring-teal-500 scale-[1.01]" : ""
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-2xl bg-teal-500/15 border border-teal-300/60 flex items-center justify-center text-teal-700">
              <FolderUp className="size-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-950">
                Importer les prescriptions NETSoins
              </h3>
              <p className="text-xs text-slate-700">
                Excel (.xlsx), PDF, CSV ou JSON — fichier global ou ordonnance
                par résident.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="inline-flex flex-wrap items-center gap-1 bg-white/55 p-1 rounded-full border border-white/80">
              <button
                type="button"
                onClick={() => setRxScope("global")}
                className={`relative px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  rxScope === "global" ? "text-slate-950" : "text-slate-700"
                }`}
              >
                {rxScope === "global" && (
                  <motion.span
                    layoutId="ingest-rx-scope"
                    transition={{
                      type: "spring",
                      bounce: 0,
                      duration: shouldReduceMotion ? 0 : 0.26,
                    }}
                    className="absolute inset-0 rounded-full bg-white shadow-xs"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1">
                  <FileSpreadsheet className="size-3 text-teal-600" />
                  Tout l&apos;établissement
                </span>
              </button>
              <button
                type="button"
                onClick={() => setRxScope("resident")}
                className={`relative px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  rxScope === "resident" ? "text-slate-950" : "text-slate-700"
                }`}
              >
                {rxScope === "resident" && (
                  <motion.span
                    layoutId="ingest-rx-scope"
                    transition={{
                      type: "spring",
                      bounce: 0,
                      duration: shouldReduceMotion ? 0 : 0.26,
                    }}
                    className="absolute inset-0 rounded-full bg-white shadow-xs"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1">
                  <UserRound className="size-3 text-sky-600" />
                  Pour un résident
                </span>
              </button>
            </div>

            <AnimatePresence initial={false}>
              {rxScope === "resident" && (
                <motion.div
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                    <select
                      value={selectedUnit}
                      onChange={(e) => {
                        setSelectedUnit(e.target.value);
                        setSelectedResident("");
                      }}
                      aria-label="Unité pour l'import"
                      className="px-3 py-2 rounded-xl text-xs font-semibold liquid-glass-input"
                    >
                      {unitNames.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                    <select
                      value={activeResidentObj?.fullName || ""}
                      onChange={(e) => setSelectedResident(e.target.value)}
                      aria-label="Résident cible pour l'import"
                      className="px-3 py-2 rounded-xl text-xs font-semibold liquid-glass-input"
                    >
                      {residentsInUnit.map((r) => (
                        <option key={r.id} value={r.fullName}>
                          {r.netvieId ? `${r.netvieId} · ` : ""}
                          {r.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <label className="block cursor-pointer rounded-2xl border border-dashed border-teal-400/65 bg-white/40 hover:bg-white/60 transition-colors p-5 text-center space-y-1.5">
            <input
              type="file"
              accept=".pdf,.xlsx,.xlsm,.csv,.txt,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadFile(file, "netsoins");
                e.target.value = "";
              }}
            />
            <FolderUp className="size-6 mx-auto text-teal-600" />
            <div className="text-xs font-semibold text-slate-900">
              {busyKind === "netsoins"
                ? "Import du fichier NETSoins..."
                : rxScope === "resident" && activeResidentObj
                ? `Glisser l'ordonnance (.xlsx / PDF) de ${activeResidentObj.fullName}`
                : "Glisser un fichier (.xlsx, PDF, CSV) ici ou cliquer"}
            </div>
          </label>
        </div>

        {/* Pharmacy Delivery Note Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragTarget("delivery");
          }}
          onDragLeave={() => setDragTarget(null)}
          onDrop={(e) => {
            e.preventDefault();
            setDragTarget(null);
            const file = e.dataTransfer.files?.[0];
            if (file) void uploadFile(file, "delivery");
          }}
          className={`liquid-glass rounded-[28px] p-5 space-y-4 transition-[transform,box-shadow,border-color,background-color] duration-200 ease-[var(--ease-out)] ${
            dragTarget === "delivery" ? "ring-2 ring-sky-500 scale-[1.01]" : ""
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-2xl bg-sky-500/15 border border-sky-300/60 flex items-center justify-center text-sky-700">
              <UploadCloud className="size-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-950">
                Importer un Bon de livraison pharmacie
              </h3>
              <p className="text-xs text-slate-700">
                Excel (.xlsx), PDF, CSV ou JSON — ajoute automatiquement les
                flacons, boîtes ou paquets reçus au stock.
              </p>
            </div>
          </div>

          <label className="block cursor-pointer rounded-2xl border border-dashed border-sky-400/65 bg-white/40 hover:bg-white/60 transition-colors p-5 text-center space-y-1.5">
            <input
              type="file"
              accept=".pdf,.xlsx,.xlsm,.csv,.txt,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadFile(file, "delivery");
                e.target.value = "";
              }}
            />
            <FileText className="size-6 mx-auto text-sky-600" />
            <div className="text-xs font-semibold text-slate-900">
              {busyKind === "delivery"
                ? "Analyse du BL en cours..."
                : "Glisser le BL (.xlsx, PDF, CSV) ici ou cliquer"}
            </div>
          </label>
        </div>
      </div>

      {/* Collapsible History & Manual Paste */}
      <div className="liquid-glass rounded-[24px] p-4">
        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-slate-800"
        >
          <span>
            Historique BL ({deliveryNotes.length}) &amp; import par collage texte
          </span>
          <ChevronDown
            className={`size-4 transition-transform duration-200 ease-[var(--ease-out)] ${
              showMore ? "rotate-180" : ""
            }`}
          />
        </button>

        <AnimatePresence initial={false}>
          {showMore && (
            <motion.div
              initial={
                shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }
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
                      transition: { duration: 0.16, ease: [0.23, 1, 0.32, 1] },
                    }
              }
              className="overflow-hidden"
            >
              <div className="mt-4 pt-4 border-t border-white/55 space-y-5">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Collage rapide texte / CSV
                    </span>
                    <div className="flex gap-1 bg-white/50 p-1 rounded-full border border-white/70">
                      <button
                        type="button"
                        onClick={() => setManualKind("netsoins")}
                        className={`liquid-btn px-3 py-1 rounded-full text-[11px] font-semibold ${
                          manualKind === "netsoins"
                            ? "bg-teal-600 text-white"
                            : "text-slate-700"
                        }`}
                      >
                        Export NETSoins
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualKind("delivery")}
                        className={`liquid-btn px-3 py-1 rounded-full text-[11px] font-semibold ${
                          manualKind === "delivery"
                            ? "bg-sky-600 text-white"
                            : "text-slate-700"
                        }`}
                      >
                        BL Pharmacie
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    spellCheck={false}
                    autoCorrect="off"
                    placeholder="Coller des lignes d'export NETSoins ou de bon de livraison..."
                    className="w-full rounded-2xl p-3 text-xs font-mono liquid-glass-input"
                  />
                  <button
                    type="button"
                    disabled={!manualText.trim() || busyKind !== null}
                    onClick={() => void submitRawText()}
                    className="liquid-btn glass-dark-button px-4 py-2 rounded-full text-white text-xs font-semibold disabled:opacity-50"
                  >
                    Importer
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-800">
                      Bons de livraison intégrés ({deliveryNotes.length})
                    </div>
                    <div className="space-y-2 max-h-52 overflow-y-auto scroll-contain pr-1">
                      {deliveryNotes.map((bl) => (
                        <div
                          key={bl.id}
                          className="liquid-glass-subtle rounded-xl p-3 text-xs space-y-1"
                        >
                          <div className="flex justify-between font-semibold text-slate-900">
                            <span>{bl.reference}</span>
                            <span className="tabular-nums text-slate-600">
                              {formatFrDate(bl.deliveryDate)}
                            </span>
                          </div>
                          <div className="text-slate-600">
                            {bl.matchedCount}/{bl.items.length} ligne(s) rapprochée(s)
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-800">
                      Journal ({logs.length})
                    </div>
                    <div className="space-y-2 max-h-52 overflow-y-auto scroll-contain pr-1">
                      {logs.slice(0, 12).map((log) => (
                        <div
                          key={log.id}
                          className="liquid-glass-subtle rounded-xl p-2.5 text-xs flex justify-between gap-2"
                        >
                          <span className="font-medium text-slate-800 truncate">
                            {log.title}
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                            {new Date(log.createdAt).toLocaleTimeString("fr-FR", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
