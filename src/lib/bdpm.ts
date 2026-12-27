/**
 * Client BDPM (Base de Données Publique des Médicaments) résilient.
 * Consomme le hub quotidien : https://guilitkaludevi-creator.github.io/bdpm-open-api/
 * Licence Ouverte / Open Licence version 2.0 (Etalab) — réutilisation libre, attribution obligatoire, sans altération.
 */
import { withRetryBackoff } from "./resilience";

export const BDPM_BASE_URL =
  "https://guilitkaludevi-creator.github.io/bdpm-open-api";

export const BDPM_LICENSE_INFO = {
  name: "Licence Ouverte / Open Licence version 2.0 (Etalab)",
  url: "https://www.etalab.gouv.fr/licence-ouverte-open-licence/",
  attribution:
    "Source : Base de Données Publique des Médicaments (BDPM) — ANSM / HAS / UNCAM — data.gouv.fr",
  datasetUrl:
    "https://www.data.gouv.fr/fr/datasets/base-de-donnees-publique-des-medicaments-base-officielle/",
  portalUrl: "https://base-donnees-publique.medicaments.gouv.fr/",
  unaltered: true,
};

export interface BdpmHealth {
  status: "ok" | "degraded" | string;
  lastSyncAt: string;
  totalSpecialites: number;
  totalPresentations?: number;
  totalGenericsGroups?: number;
  totalImportantInfos?: number;
}

export interface BdpmSearchHit {
  cis: string;
  denomination: string;
  forme: string;
  commercialisee: boolean;
  substances: string;
  cip13List: string;
  generiqueGroupId: string;
  hasImportantInfo: boolean;
}

export interface BdpmPresentation {
  cip7: string;
  cip13: string;
  libelle: string;
  statutAdmin: string;
  etatCommercialisation: string;
  dateDeclaration: string;
  agrementCollectivites: string;
  tauxRemboursement: string;
  prixHorsHonoraires: string;
  prixHonoraires: string;
  honorairesDispensation: string;
  indicationsRemboursement: string;
}

export interface BdpmComposition {
  designation: string;
  codeSubstance: string;
  substance: string;
  dosage: string;
  referenceDosage: string;
  nature: string;
}

export interface BdpmInfoImportante {
  codeStatut?: string;
  dateDebut: string;
  dateFin: string;
  message: string;
  url?: string;
}

export interface BdpmGenericMember {
  cis: string;
  typeCode: string;
  denomination: string;
}

export interface BdpmMedication {
  cis: string;
  denomination: string;
  forme: string;
  voies: string;
  statutAmm: string;
  procedureAmm: string;
  commercialisation: string;
  dateAmm: string;
  statutBdm: string;
  numeroAutorisationEuro: string;
  titulaire: string;
  surveillanceRenforcee: string;
  mitm?: boolean;
  rcpUrl: string;
  noticeUrl: string;
  ficheUrl: string;
  presentations: BdpmPresentation[];
  compositions: BdpmComposition[];
  cpd: string[];
  generiqueGroup: {
    id: string;
    libelle: string;
    typeCode: string;
    totalMembers?: number;
    equivalents?: BdpmGenericMember[];
  } | null;
  infosImportantes: BdpmInfoImportante[];
}

type RawIndexRow = [string, string, string, number, string, string, string, number];

let indexCache: Array<BdpmSearchHit & { _norm: string }> | null = null;
let indexPromise: Promise<Array<BdpmSearchHit & { _norm: string }>> | null = null;
let healthPromise: Promise<BdpmHealth> | null = null;
const cisShardCache = new Map<string, Promise<Record<string, BdpmMedication>>>();
const cipShardCache = new Map<string, Promise<Record<string, string>>>();

function normalize(input: string): string {
  return String(input || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

async function fetchJson<T>(url: string, label: string): Promise<T> {
  return withRetryBackoff(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) throw new Error(`HTTP ${resp.status} sur ${label}`);
      return (await resp.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }, label);
}

export async function getBdpmHealth(): Promise<BdpmHealth> {
  if (!healthPromise) {
    healthPromise = fetchJson<BdpmHealth>(
      `${BDPM_BASE_URL}/health.json?t=${Math.floor(Date.now() / 60000)}`,
      "bdpm_health"
    ).catch((err) => {
      healthPromise = null;
      throw err;
    });
  }
  return healthPromise;
}

async function loadSearchIndex(): Promise<Array<BdpmSearchHit & { _norm: string }>> {
  if (indexCache) return indexCache;
  if (!indexPromise) {
    indexPromise = fetchJson<RawIndexRow[]>(
      `${BDPM_BASE_URL}/search-index.json`,
      "bdpm_search_index"
    )
      .then((rows) => {
        const mapped = rows.map((row) => ({
          cis: row[0],
          denomination: row[1],
          forme: row[2],
          commercialisee: row[3] === 1,
          substances: row[4] || "",
          cip13List: row[5] || "",
          generiqueGroupId: row[6] || "",
          hasImportantInfo: row[7] === 1,
          _norm: normalize(`${row[0]} ${row[1]} ${row[4]} ${row[5]}`),
        }));
        indexCache = mapped;
        return mapped;
      })
      .catch((err) => {
        indexPromise = null;
        throw err;
      });
  }
  return indexPromise;
}

export async function getBdpmByCis(cis: string): Promise<BdpmMedication | null> {
  const clean = String(cis || "").replace(/\D/g, "");
  if (clean.length < 7) return null;
  const shardKey = clean.slice(-2);
  if (!cisShardCache.has(shardKey)) {
    cisShardCache.set(
      shardKey,
      fetchJson<Record<string, BdpmMedication>>(
        `${BDPM_BASE_URL}/by-cis/${shardKey}.json`,
        `bdpm_cis_${shardKey}`
      ).catch((err) => {
        cisShardCache.delete(shardKey);
        throw err;
      })
    );
  }
  const shard = await cisShardCache.get(shardKey)!;
  return shard[clean] ?? null;
}

export async function getBdpmByCip(cip: string): Promise<BdpmMedication | null> {
  const clean = String(cip || "").replace(/\D/g, "");
  if (clean.length !== 7 && clean.length !== 13) return null;
  const shardKey = clean.slice(-2);
  if (!cipShardCache.has(shardKey)) {
    cipShardCache.set(
      shardKey,
      fetchJson<Record<string, string>>(
        `${BDPM_BASE_URL}/by-cip/${shardKey}.json`,
        `bdpm_cip_${shardKey}`
      ).catch((err) => {
        cipShardCache.delete(shardKey);
        throw err;
      })
    );
  }
  const shard = await cipShardCache.get(shardKey)!;
  const cis = shard[clean];
  return cis ? getBdpmByCis(cis) : null;
}

export async function searchBdpm(
  query: string,
  options?: { limit?: number; onlyCommercialized?: boolean; onlyGenerics?: boolean }
): Promise<BdpmSearchHit[]> {
  const limit = options?.limit ?? 30;
  const q = normalize(query);
  if (q.length < 2) return [];

  const digits = String(query || "").replace(/\s+/g, "");
  if (/^\d{13}$/.test(digits) || /^\d{7}$/.test(digits)) {
    const byCip = await getBdpmByCip(digits).catch(() => null);
    if (byCip) {
      return [
        {
          cis: byCip.cis,
          denomination: byCip.denomination,
          forme: byCip.forme,
          commercialisee: byCip.commercialisation === "Commercialisée",
          substances: byCip.compositions
            .filter((c) => c.nature === "SA")
            .map((c) => c.substance)
            .slice(0, 4)
            .join(", "),
          cip13List: byCip.presentations.map((p) => p.cip13).join(" "),
          generiqueGroupId: byCip.generiqueGroup?.id ?? "",
          hasImportantInfo: byCip.infosImportantes.length > 0,
        },
      ];
    }
  }

  const idx = await loadSearchIndex();
  const tokens = q.split(/\s+/).filter(Boolean);
  const hits: BdpmSearchHit[] = [];

  for (let i = 0; i < idx.length; i++) {
    const entry = idx[i];
    if (options?.onlyCommercialized && !entry.commercialisee) continue;
    if (options?.onlyGenerics && !entry.generiqueGroupId) continue;
    let match = true;
    for (let t = 0; t < tokens.length; t++) {
      if (!entry._norm.includes(tokens[t])) {
        match = false;
        break;
      }
    }
    if (match) {
      hits.push({
        cis: entry.cis,
        denomination: entry.denomination,
        forme: entry.forme,
        commercialisee: entry.commercialisee,
        substances: entry.substances,
        cip13List: entry.cip13List,
        generiqueGroupId: entry.generiqueGroupId,
        hasImportantInfo: entry.hasImportantInfo,
      });
      if (hits.length >= limit * 4) break;
    }
  }

  hits.sort((a, b) => {
    const aStarts = normalize(a.denomination).startsWith(q) ? 0 : 1;
    const bStarts = normalize(b.denomination).startsWith(q) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    if (a.commercialisee !== b.commercialisee) return a.commercialisee ? -1 : 1;
    return a.denomination.localeCompare(b.denomination, "fr");
  });

  return hits.slice(0, limit);
}

export function getBdpmDirectLinksFromCis(cis: string) {
  const clean = String(cis || "").replace(/\D/g, "");
  return {
    rcpUrl: `https://base-donnees-publique.medicaments.gouv.fr/affichageDoc.php?specid=${clean}&typedoc=R`,
    noticeUrl: `https://base-donnees-publique.medicaments.gouv.fr/affichageDoc.php?specid=${clean}&typedoc=N`,
    ficheUrl: `https://base-donnees-publique.medicaments.gouv.fr/extrait.php?specid=${clean}`,
  };
}
