import type { Resident } from "./types";

export interface ResidentSeedSpec {
  id: string;
  fullName: string;
  unitName: "Unité 1" | "Unité 2" | "Unité 3" | "Stock général";
  roomNumber: string | null;
}

/**
 * Liste anonymisée des 3 unités MAS (Chambres 101 à 316), plus la dotation Stock général MAS.
 * Aucun nom réel de résident n'est stocké dans le dépôt public (conformité RGPD / données de santé).
 * Les noms réels éventuels sont saisis uniquement dans la base Firestore privée authentifiée.
 */
export const REAL_MAS_RESIDENTS: ResidentSeedSpec[] = [
  // Unité 1
  { id: "res-u1-101", fullName: "Résident Ch. 101", unitName: "Unité 1", roomNumber: "Ch 101" },
  { id: "res-u1-102", fullName: "Résident Ch. 102", unitName: "Unité 1", roomNumber: "Ch 102" },
  { id: "res-u1-103", fullName: "Résident Ch. 103", unitName: "Unité 1", roomNumber: "Ch 103" },
  { id: "res-u1-104", fullName: "Accueil temporaire", unitName: "Unité 1", roomNumber: "Ch 104" },
  { id: "res-u1-105", fullName: "Résident Ch. 105", unitName: "Unité 1", roomNumber: "Ch 105" },
  { id: "res-u1-106", fullName: "Résident Ch. 106", unitName: "Unité 1", roomNumber: "Ch 106" },
  { id: "res-u1-107", fullName: "Résident Ch. 107", unitName: "Unité 1", roomNumber: "Ch 107" },
  { id: "res-u1-109", fullName: "Résident Ch. 109", unitName: "Unité 1", roomNumber: "Ch 109" },
  { id: "res-u1-110", fullName: "Résident Ch. 110", unitName: "Unité 1", roomNumber: "Ch 110" },
  { id: "res-u1-111", fullName: "Résident Ch. 111", unitName: "Unité 1", roomNumber: "Ch 111" },
  { id: "res-u1-112", fullName: "Résident Ch. 112", unitName: "Unité 1", roomNumber: "Ch 112" },
  { id: "res-u1-113", fullName: "Résident Ch. 113", unitName: "Unité 1", roomNumber: "Ch 113" },
  { id: "res-u1-114", fullName: "Résident Ch. 114", unitName: "Unité 1", roomNumber: "Ch 114" },
  { id: "res-u1-115", fullName: "Résident Ch. 115", unitName: "Unité 1", roomNumber: "Ch 115" },
  { id: "res-u1-116", fullName: "Résident Ch. 116", unitName: "Unité 1", roomNumber: "Ch 116" },

  // Unité 2
  { id: "res-u2-201", fullName: "Résident Ch. 201", unitName: "Unité 2", roomNumber: "Ch 201" },
  { id: "res-u2-202", fullName: "Résident Ch. 202", unitName: "Unité 2", roomNumber: "Ch 202" },
  { id: "res-u2-203", fullName: "Résident Ch. 203", unitName: "Unité 2", roomNumber: "Ch 203" },
  { id: "res-u2-204", fullName: "Résident Ch. 204", unitName: "Unité 2", roomNumber: "Ch 204" },
  { id: "res-u2-205", fullName: "Résident Ch. 205", unitName: "Unité 2", roomNumber: "Ch 205" },
  { id: "res-u2-206", fullName: "Résident Ch. 206", unitName: "Unité 2", roomNumber: "Ch 206" },
  { id: "res-u2-207", fullName: "Résident Ch. 207", unitName: "Unité 2", roomNumber: "Ch 207" },
  { id: "res-u2-208", fullName: "Résident Ch. 208", unitName: "Unité 2", roomNumber: "Ch 208" },
  { id: "res-u2-209", fullName: "Résident Ch. 209", unitName: "Unité 2", roomNumber: "Ch 209" },
  { id: "res-u2-210", fullName: "Résident Ch. 210", unitName: "Unité 2", roomNumber: "Ch 210" },
  { id: "res-u2-212", fullName: "Résident Ch. 212", unitName: "Unité 2", roomNumber: "Ch 212" },
  { id: "res-u2-213", fullName: "Résident Ch. 213", unitName: "Unité 2", roomNumber: "Ch 213" },
  { id: "res-u2-214", fullName: "Résident Ch. 214", unitName: "Unité 2", roomNumber: "Ch 214" },
  { id: "res-u2-216", fullName: "Résident Ch. 216", unitName: "Unité 2", roomNumber: "Ch 216" },

  // Unité 3
  { id: "res-u3-301", fullName: "Résident Ch. 301", unitName: "Unité 3", roomNumber: "Ch 301" },
  { id: "res-u3-302", fullName: "Résident Ch. 302", unitName: "Unité 3", roomNumber: "Ch 302" },
  { id: "res-u3-303", fullName: "Résident Ch. 303", unitName: "Unité 3", roomNumber: "Ch 303" },
  { id: "res-u3-304", fullName: "Résident Ch. 304", unitName: "Unité 3", roomNumber: "Ch 304" },
  { id: "res-u3-305", fullName: "Résident Ch. 305", unitName: "Unité 3", roomNumber: "Ch 305" },
  { id: "res-u3-306", fullName: "Résident Ch. 306", unitName: "Unité 3", roomNumber: "Ch 306" },
  { id: "res-u3-307", fullName: "Résident Ch. 307", unitName: "Unité 3", roomNumber: "Ch 307" },
  { id: "res-u3-308", fullName: "Résident Ch. 308", unitName: "Unité 3", roomNumber: "Ch 308" },
  { id: "res-u3-309", fullName: "Résident Ch. 309", unitName: "Unité 3", roomNumber: "Ch 309" },
  { id: "res-u3-310", fullName: "Résident Ch. 310", unitName: "Unité 3", roomNumber: "Ch 310" },
  { id: "res-u3-311", fullName: "Résident Ch. 311", unitName: "Unité 3", roomNumber: "Ch 311" },
  { id: "res-u3-312", fullName: "Résident Ch. 312", unitName: "Unité 3", roomNumber: "Ch 312" },
  { id: "res-u3-313", fullName: "Résident Ch. 313", unitName: "Unité 3", roomNumber: "Ch 313" },
  { id: "res-u3-314", fullName: "Résident Ch. 314", unitName: "Unité 3", roomNumber: "Ch 314" },
  { id: "res-u3-315", fullName: "Résident Ch. 315", unitName: "Unité 3", roomNumber: "Ch 315" },
  { id: "res-u3-316", fullName: "Résident Ch. 316", unitName: "Unité 3", roomNumber: "Ch 316" },

  // Stock général MAS
  { id: "res-general", fullName: "Stock général MAS", unitName: "Stock général", roomNumber: null },
];

export function buildRealMasResidentList(createdAt: string): Resident[] {
  return REAL_MAS_RESIDENTS.map((r) => ({
    id: r.id,
    fullName: r.fullName,
    unitName: r.unitName,
    netvieId: r.roomNumber,
    createdAt,
  }));
}

export function isPlaceholderRoster(residents: Resident[]): boolean {
  const hasRealUnitRoster = residents.some((r) =>
    /^res-u[123]-[123]\d{2}$/.test(r.id)
  );
  if (residents.length > 0 && !hasRealUnitRoster) {
    return true;
  }
  return residents.some(
    (r) =>
      /^Résident\s+\d+\.\d+$/i.test(r.fullName.trim()) ||
      /^res-u[123]-\d{2}$/.test(r.id) ||
      /Unité Alzheimer|Unité Sud|Unité Principale|Unité A|Unité B/i.test(
        r.unitName
      ) ||
      /Jean Martin|Marie Dupont|Paul Keller|Lucie Bernard|Claire Moreau|Jeanne Moreau|Claire Dubois|\bRésident C\b/i.test(
        r.fullName
      )
  );
}

/**
 * Merges Firestore residents with the canonical 3-unit MAS roster
 * so dropdowns in Stock initial & Calculateur never appear empty while loading.
 */
export function mergeWithRealMasResidents(
  residents: Resident[],
  fallbackCreatedAt = "2026-12-03T00:00:00.000Z"
): Resident[] {
  const base = buildRealMasResidentList(fallbackCreatedAt);
  const byId = new Map<string, Resident>();
  const seenKey = new Set<string>();

  for (const r of residents) {
    if (isPlaceholderRoster([r])) continue;
    byId.set(r.id, r);
    seenKey.add(`${r.fullName.trim().toLowerCase()}::${r.unitName.trim().toLowerCase()}`);
  }

  for (const r of base) {
    const k = `${r.fullName.trim().toLowerCase()}::${r.unitName.trim().toLowerCase()}`;
    if (!byId.has(r.id) && !seenKey.has(k)) {
      byId.set(r.id, r);
    }
  }

  return Array.from(byId.values());
}
