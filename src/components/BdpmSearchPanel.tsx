"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ExternalLink,
  Pill,
  PlusCircle,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  BDPM_LICENSE_INFO,
  getBdpmByCis,
  getBdpmHealth,
  searchBdpm,
  type BdpmHealth,
  type BdpmMedication,
  type BdpmSearchHit,
} from "@/lib/bdpm";
import { safeExternalUrl } from "@/lib/resilience";

export interface BdpmSearchPanelProps {
  onPrefillTreatment?: (med: BdpmMedication, cip13: string | null) => void;
  initialQuery?: string;
}

export function BdpmSearchPanel({
  onPrefillTreatment,
  initialQuery = "",
}: BdpmSearchPanelProps) {
  const [query, setQuery] = useState(initialQuery);
  const [onlyCommercialized, setOnlyCommercialized] = useState(true);
  const [onlyGenerics, setOnlyGenerics] = useState(false);
  const [results, setResults] = useState<BdpmSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<BdpmMedication | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [health, setHealth] = useState<BdpmHealth | null>(null);

  useEffect(() => {
    getBdpmHealth()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setError(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const hits = await searchBdpm(q, {
          limit: 30,
          onlyCommercialized,
          onlyGenerics,
        });
        setResults(hits);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Impossible de contacter le référentiel BDPM."
        );
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query, onlyCommercialized, onlyGenerics]);

  async function openCis(cis: string) {
    setLoadingDetail(true);
    setError(null);
    try {
      const med = await getBdpmByCis(cis);
      setSelected(med);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Erreur lors du chargement de la fiche CIS ${cis}.`
      );
    } finally {
      setLoadingDetail(false);
    }
  }

  const syncLabel = health?.lastSyncAt
    ? new Date(health.lastSyncAt).toLocaleDateString("fr-FR")
    : "indisponible";

  return (
    <div className="space-y-4">
      <div className="liquid-glass-subtle rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-700 shrink-0">
            <Pill className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-950 truncate">
              Référentiel Officiel BDPM — Médicaments
            </h2>
            <p className="text-xs text-slate-700">
              Recherche par nom, substance active, code CIS ou CIP7 / CIP13 — génériques, ruptures ANSM, RCP &amp; Notice
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${
            health?.status === "ok"
              ? "bg-emerald-500/12 border-emerald-500/35 text-emerald-900"
              : "bg-amber-500/15 border-amber-500/35 text-amber-900"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          {health?.status === "ok"
            ? `Synchro ${syncLabel} · ${health.totalSpecialites.toLocaleString("fr-FR")} spéc.`
            : "Vérification BDPM…"}
        </span>
      </div>

      <div className="liquid-glass-subtle rounded-2xl p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ex : Doliprane, Paracétamol, Lovenox, 60234100, 3400935955838…"
            aria-label="Rechercher un médicament dans la BDPM"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white/85 border border-slate-300/80 text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
          />
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-800">
          <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
            <input
              type="checkbox"
              checked={onlyCommercialized}
              onChange={(e) => setOnlyCommercialized(e.target.checked)}
              className="rounded border-slate-400"
            />
            Commercialisés uniquement
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
            <input
              type="checkbox"
              checked={onlyGenerics}
              onChange={(e) => setOnlyGenerics(e.target.checked)}
              className="rounded border-slate-400"
            />
            Avec groupe générique
          </label>
          <span className="ml-auto text-slate-600 tabular-nums">
            {loading
              ? "Recherche…"
              : query.trim().length >= 2
                ? `${results.length} résultat${results.length > 1 ? "s" : ""}`
                : "≥ 2 caractères"}
          </span>
        </div>
        {error && (
          <div className="p-2.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-xs text-rose-900">
            {error}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 space-y-2 max-h-[520px] overflow-y-auto pr-1">
          {results.length === 0 && !loading && query.trim().length >= 2 && (
            <div className="liquid-glass-subtle rounded-2xl p-4 text-xs text-slate-600">
              Aucun médicament trouvé pour « {query} ».
            </div>
          )}
          {results.length === 0 && query.trim().length < 2 && (
            <div className="liquid-glass-subtle rounded-2xl p-4 text-xs text-slate-600">
              Saisissez un nom commercial, une DCI (substance active), un code CIS ou un code CIP13 scanné sur une boîte.
            </div>
          )}
          {results.map((hit) => {
            const active = selected?.cis === hit.cis;
            return (
              <button
                key={hit.cis}
                type="button"
                onClick={() => void openCis(hit.cis)}
                className={`w-full text-left rounded-2xl p-3 border transition ${
                  active
                    ? "bg-sky-50/95 border-sky-500/60 shadow-sm"
                    : "liquid-glass-subtle border-white/60 hover:border-sky-400/50"
                }`}
              >
                <div className="text-xs sm:text-sm font-bold text-slate-950">
                  {hit.denomination}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                  <span className="font-mono">CIS {hit.cis}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-semibold ${
                      hit.commercialisee
                        ? "bg-emerald-500/15 text-emerald-900"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {hit.commercialisee ? "Commercialisé" : "Non comm."}
                  </span>
                  {hit.generiqueGroupId && (
                    <span className="px-2 py-0.5 rounded-full font-semibold bg-sky-500/15 text-sky-900">
                      Générique
                    </span>
                  )}
                  {hit.hasImportantInfo && (
                    <span className="px-2 py-0.5 rounded-full font-semibold bg-amber-500/20 text-amber-950">
                      Dispo ANSM
                    </span>
                  )}
                </div>
                {hit.substances && (
                  <div className="mt-1 text-[11px] text-slate-500 truncate">
                    {hit.substances}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-7 liquid-glass-subtle rounded-2xl p-4 max-h-[520px] overflow-y-auto space-y-4">
          {loadingDetail && (
            <p className="text-xs text-slate-600">Chargement de la fiche officielle…</p>
          )}
          {!loadingDetail && !selected && (
            <p className="text-xs text-slate-600">
              Sélectionnez une spécialité à gauche pour consulter ses présentations CIP13, sa composition, ses génériques équivalents, les tensions/ruptures ANSM, le RCP et la notice patient.
            </p>
          )}
          {!loadingDetail && selected && (
            <>
              <div className="space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-950">
                    {selected.denomination}
                  </h3>
                  {selected.mitm && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 border border-indigo-500/35 text-indigo-950">
                      MITM
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={safeExternalUrl(selected.rcpUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:opacity-90"
                  >
                    RCP officiel <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={safeExternalUrl(selected.noticeUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/15 text-sky-950 border border-sky-500/30 text-xs font-semibold hover:bg-sky-500/25"
                  >
                    Notice patient <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={safeExternalUrl(selected.ficheUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/80 text-slate-900 border border-slate-300 text-xs font-semibold hover:bg-white"
                  >
                    Fiche BDPM <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  {onPrefillTreatment && (
                    <button
                      type="button"
                      onClick={() =>
                        onPrefillTreatment(
                          selected,
                          selected.presentations.find((p) => p.cip13)?.cip13 ?? null
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:opacity-90"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      Pré-remplir stock
                    </button>
                  )}
                </div>
              </div>

              {selected.infosImportantes.length > 0 && (
                <div className="space-y-1.5">
                  {selected.infosImportantes.map((info, i) => (
                    <div
                      key={i}
                      className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-950 flex gap-2 items-start"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <strong>
                          Disponibilité ANSM ({info.dateDebut || "n/c"}) :
                        </strong>{" "}
                        {info.message}{" "}
                        {info.url && (
                          <a
                            href={safeExternalUrl(info.url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline font-semibold"
                          >
                            Détail ANSM ↗
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-white/60">
                  <dt className="text-slate-500 font-semibold">Code CIS</dt>
                  <dd className="font-mono font-bold text-slate-950">{selected.cis}</dd>
                </div>
                <div className="p-2.5 rounded-xl bg-white/60">
                  <dt className="text-slate-500 font-semibold">Forme</dt>
                  <dd className="text-slate-950">{selected.forme || "Non renseigné"}</dd>
                </div>
                <div className="p-2.5 rounded-xl bg-white/60">
                  <dt className="text-slate-500 font-semibold">Voies</dt>
                  <dd className="text-slate-950">{selected.voies || "Non renseigné"}</dd>
                </div>
                <div className="p-2.5 rounded-xl bg-white/60">
                  <dt className="text-slate-500 font-semibold">Titulaire</dt>
                  <dd className="text-slate-950">{selected.titulaire || "Non renseigné"}</dd>
                </div>
                <div className="p-2.5 rounded-xl bg-white/60 sm:col-span-2">
                  <dt className="text-slate-500 font-semibold">Conditions de prescription (CPD)</dt>
                  <dd className="text-slate-950">
                    {selected.cpd.length > 0
                      ? selected.cpd.join(" · ")
                      : "Non renseigné dans la BDPM"}
                  </dd>
                </div>
              </dl>

              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Présentations &amp; CIP13 ({selected.presentations.length})
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="text-left text-slate-600 border-b border-slate-300/70">
                        <th className="py-1.5 pr-2">CIP13</th>
                        <th className="py-1.5 pr-2">Présentation</th>
                        <th className="py-1.5 pr-2">Prix TTC</th>
                        <th className="py-1.5">Remb.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.presentations.map((p, i) => (
                        <tr key={`${p.cip13}-${i}`} className="border-b border-slate-200/70">
                          <td className="py-1.5 pr-2 font-mono whitespace-nowrap">
                            {p.cip13 || p.cip7 || "—"}
                          </td>
                          <td className="py-1.5 pr-2">{p.libelle || "—"}</td>
                          <td className="py-1.5 pr-2 whitespace-nowrap tabular-nums">
                            {p.prixHonoraires || p.prixHorsHonoraires || "—"} €
                          </td>
                          <td className="py-1.5 whitespace-nowrap">
                            {p.tauxRemboursement || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Composition
                </h4>
                <ul className="space-y-1 text-xs text-slate-800 list-disc pl-4">
                  {selected.compositions.length > 0 ? (
                    selected.compositions.map((c, i) => (
                      <li key={i}>
                        <strong>{c.substance}</strong> ({c.nature}) — {c.dosage || "n/c"}{" "}
                        {c.referenceDosage ? `/ ${c.referenceDosage}` : ""}
                      </li>
                    ))
                  ) : (
                    <li>Non renseigné dans la BDPM</li>
                  )}
                </ul>
              </div>

              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Génériques &amp; équivalents
                </h4>
                {selected.generiqueGroup?.equivalents?.length ? (
                  <div className="space-y-1.5">
                    <div className="text-xs text-slate-700">
                      {selected.generiqueGroup.libelle}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selected.generiqueGroup.equivalents.slice(0, 16).map((eq) => (
                        <button
                          key={eq.cis}
                          type="button"
                          onClick={() => void openCis(eq.cis)}
                          className="px-2.5 py-1 rounded-lg bg-sky-500/12 border border-sky-500/30 text-[11px] font-semibold text-sky-950 hover:bg-sky-500/20"
                        >
                          {eq.denomination || `CIS ${eq.cis}`}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-600">
                    Aucun groupe générique rattaché dans la BDPM.
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="text-[11px] text-slate-600 bg-white/55 border border-slate-200/80 rounded-xl px-3 py-2 leading-relaxed">
        {BDPM_LICENSE_INFO.attribution} ·{" "}
        <a
          href={BDPM_LICENSE_INFO.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-700 font-semibold underline"
        >
          {BDPM_LICENSE_INFO.name} ↗
        </a>{" "}
        — Données officielles non altérées.{" "}
        <strong className="text-slate-800">
          Outil logistique &amp; documentaire — Ne constitue ni un LAP (Logiciel d&apos;Aide à la Prescription), ni un LAD (Logiciel d&apos;Aide à la Dispensation), ni un dispositif médical.
        </strong>
      </div>
    </div>
  );
}
