import { toMl, todayIsoDate } from "./calculator";
import { REAL_MAS_RESIDENTS } from "./residents-seed";
import type {
  ContainerLabel,
  DeliveryNoteItem,
  ProductCategory,
  StockMode,
  UpsertTreatmentInput,
  VolumeUnit,
} from "./types";

function parseFrenchNumber(raw: string): number {
  return Number(raw.replace(",", ".").replace(/\s+/g, ""));
}

function normalizeFrDateToIso(raw: string): string | null {
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) return trimmed;

  const frMatch = trimmed.match(/^(\d{2})[\/.-](\d{2})[\/.-](\d{2,4})$/);
  if (frMatch) {
    const day = frMatch[1];
    const month = frMatch[2];
    const year = frMatch[3].length === 2 ? `20${frMatch[3]}` : frMatch[3];
    return `${year}-${month}-${day}`;
  }

  const mmYyyy = trimmed.match(/^(\d{2})[\/.-](\d{4})$/);
  if (mmYyyy) {
    return `${mmYyyy[2]}-${mmYyyy[1]}-28`;
  }

  // Excel serial date number (e.g. 46387 -> 2026-12-31)
  if (/^\d{5}(?:\.\d+)?$/.test(trimmed)) {
    const serial = Math.floor(Number(trimmed));
    if (serial >= 35000 && serial <= 75000) {
      const dt = new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000);
      return dt.toISOString().slice(0, 10);
    }
  }

  return null;
}

function inferCategoryAndContainer(text: string, unit: VolumeUnit): {
  category: ProductCategory;
  containerLabel: ContainerLabel;
} {
  const lower = text.toLowerCase();
  if (/protection|change|couche|al[eè]se/i.test(lower)) {
    return { category: "protection", containerLabel: "paquet" };
  }
  if (/compresse|pansement|bande|st[ée]rile/i.test(lower)) {
    return { category: "pansement", containerLabel: "boite" };
  }
  if (/gants|seringue|poche|tubulure|sonde|consommable/i.test(lower)) {
    return { category: "consommable", containerLabel: "boite" };
  }
  if (
    unit === "unite" ||
    /comprim[ée]|g[ée]lule|pilule|sachet|cp\b|g[ée]l\b/i.test(lower)
  ) {
    return { category: "comprime", containerLabel: "boite" };
  }
  return { category: "liquide", containerLabel: "flacon" };
}

function parseVolumeToken(text: string): {
  value: number;
  unit: VolumeUnit;
  ml: number;
} | null {
  const match = text.match(
    /(\d+(?:[.,]\d+)?)\s*(ml|cl|comprim[ée]s?|g[ée]lules?|pilules?|sachets?|protections?|changes?|compresses?|pansements?|unit[ée]s?|cp\b)/i
  );
  if (!match) return null;
  const value = parseFrenchNumber(match[1]);
  const rawUnit = match[2].toLowerCase();
  const unit: VolumeUnit =
    rawUnit === "ml" || rawUnit === "cl" ? rawUnit : "unite";
  return {
    value,
    unit,
    ml: toMl(value, unit),
  };
}

function splitTabularLine(line: string): string[] | null {
  if (line.includes(";")) {
    const cols = line.split(";").map((c) => c.trim());
    if (cols.length >= 2) return cols;
  }
  if (line.includes("\t")) {
    const cols = line.split("\t").map((c) => c.trim());
    if (cols.length >= 2) return cols;
  }
  return null;
}

function mergeWrappedLines(rawText: string): string[] {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const merged: string[] = [];
  const startsNewRecord = (line: string, prev?: string) => {
    const isExplicitHeader =
      /^(?:r[ée]sident|patient|usager)\s*[:\-]/i.test(line) ||
      /^(?:Mme|M\.|Mr)\s+/i.test(line) ||
      /^(?:R[ée]sident|Dotation|Service|Unit[ée])\s+[A-ZÀ-ÖØ-Ý0-9]/i.test(line) ||
      /^(?:bon de livraison|export|ordonnance|pharmacie|date|r[ée]f[ée]rence|[ée]tablissement|d[ée]tail|total|adresse|siret|page)/i.test(
        line
      ) ||
      (line.includes(";") && line.split(";").length >= 3) ||
      (line.includes("\t") && line.split("\t").length >= 3);

    if (isExplicitHeader) return true;
    if (
      prev &&
      (prev.endsWith("/") ||
        prev.endsWith("|") ||
        prev.endsWith("-") ||
        /^(?:jour\b|lot\b|exp\b|p[ée]remption\b|dur[ée]e\b)/i.test(line))
    ) {
      return false;
    }
    return line.includes("|") && line.split("|").length >= 3;
  };

  for (const line of rawLines) {
    const prev = merged[merged.length - 1];
    if (merged.length === 0 || startsNewRecord(line, prev)) {
      merged.push(line);
    } else {
      const isPrevHeader =
        /^(?:bon de livraison|export|ordonnance|pharmacie|date|r[ée]f[ée]rence|[ée]tablissement|d[ée]tail|total|r[ée]sident\s*[:\-]|patient\s*[:\-])/i.test(
          prev
        );
      if (isPrevHeader) {
        merged.push(line);
      } else {
        const joiner = prev.endsWith("/") || prev.endsWith("-") ? "" : " ";
        merged[merged.length - 1] = `${prev}${joiner}${line}`;
      }
    }
  }
  return merged;
}

function normalizeSearchToken(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export interface ResidentRef {
  fullName: string;
  unitName: string;
  netvieId?: string | null;
}

export interface ParsePrescriptionOptions {
  targetResident?: ResidentRef | null;
  knownResidents?: ResidentRef[];
  fileName?: string;
}

function findMatchingResident(
  candidateText: string,
  known: ResidentRef[]
): ResidentRef | null {
  const norm = normalizeSearchToken(candidateText);
  if (!norm) return null;

  for (const r of known) {
    if (r.unitName === "Stock général") continue;
    const fullNorm = normalizeSearchToken(r.fullName);
    if (!fullNorm || fullNorm.length < 4) continue;
    if (norm.includes(fullNorm)) return r;

    // Also match "NOM Prénom" reversed order (common in NETSoins exports)
    const parts = fullNorm.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      const reversed = [...parts.slice(1), parts[0]].join(" ");
      if (norm.includes(reversed)) return r;
    }

    // Match room number (e.g., "Ch 101") for anonymized rosters
    if (r.netvieId) {
      const roomNorm = normalizeSearchToken(r.netvieId);
      if (roomNorm.length >= 4 && norm.includes(roomNorm)) {
        return r;
      }
    }

    // Match last name + first initial or unique surname >= 5 chars
    const surname = parts[parts.length - 1];
    if (surname && surname.length >= 5 && norm.includes(surname)) {
      return r;
    }
  }
  return null;
}

export interface ParsedDeliveryNote {
  reference: string;
  pharmacyName: string;
  deliveryDate: string;
  items: Omit<DeliveryNoteItem, "matchedTreatmentId" | "matchStatus">[];
}

/**
 * Parses French pharmacy delivery notes (.xlsx table rows, PDF text, CSV, JSON, or plain text).
 */
export function parseDeliveryNoteText(
  rawText: string,
  fileName = "bon-livraison.pdf"
): ParsedDeliveryNote {
  const trimmed = rawText.trim();

  // JSON format support
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      const rows = Array.isArray(parsed) ? parsed : parsed.items || [];
      return {
        reference:
          parsed.reference || `BL-${todayIsoDate().replace(/-/g, "")}`,
        pharmacyName: parsed.pharmacyName || "Pharmacie partenaire",
        deliveryDate: parsed.deliveryDate || todayIsoDate(),
        items: rows.map((r: Record<string, unknown>) => {
          const unit = (String(r.bottleVolumeUnit || "ml").toLowerCase() === "cl"
            ? "cl"
            : String(r.bottleVolumeUnit || "").toLowerCase() === "unite"
            ? "unite"
            : "ml") as VolumeUnit;
          const val = Number(r.bottleVolumeValue || 100);
          return {
            medicationName: String(
              r.medicationName || r.medication || "Médicament"
            ),
            cipCode: r.cipCode ? String(r.cipCode) : null,
            residentName: r.residentName ? String(r.residentName) : null,
            bottleVolumeValue: val,
            bottleVolumeUnit: unit,
            bottleVolumeMl: toMl(val, unit),
            bottlesDelivered: Math.max(
              1,
              Number(r.bottlesDelivered || r.quantity || 1)
            ),
            lotNumber: r.lotNumber ? String(r.lotNumber) : null,
            lotExpiryDate: r.lotExpiryDate ? String(r.lotExpiryDate) : null,
          };
        }),
      };
    } catch {
      // Fallback to text parsing
    }
  }

  const lines = mergeWrappedLines(rawText);

  const refMatch =
    rawText.match(
      /(?:r[ée]f(?:[ée]rence)?|n°|num[ée]ro)\s*[:#-]?\s*([A-Z0-9-]*\d[A-Z0-9-]{2,30})/i
    ) || rawText.match(/\b(BL[-_][A-Z0-9-]{3,30})\b/i);
  const reference =
    refMatch?.[1]?.trim() ||
    fileName.replace(/\.[^.]+$/, "").toUpperCase() ||
    `BL-${todayIsoDate().replace(/-/g, "")}`;

  const pharmaMatch = rawText.match(/(Pharmacie[^\n,;]{3,60})/i);
  const pharmacyName = pharmaMatch
    ? pharmaMatch[1].trim()
    : "Pharmacie d'officine partenaire";

  const dateMatch = rawText.match(
    /(?:date(?:\s+de\s+livraison)?|livr[ée]\s+le)\s*[:\-]?\s*(\d{2}[\/.-]\d{2}[\/.-]\d{2,4}|\d{4}-\d{2}-\d{2})/i
  );
  const deliveryDate =
    (dateMatch && normalizeFrDateToIso(dateMatch[1])) || todayIsoDate();

  const items: Omit<DeliveryNoteItem, "matchedTreatmentId" | "matchStatus">[] =
    [];

  // Track dynamic header mapping if Excel/CSV has headers
  let headerMap: Record<string, number> | null = null;

  for (const line of lines) {
    const cols = splitTabularLine(line);
    if (cols) {
      const joinedNorm = cols.map((c) => normalizeSearchToken(c));
      const looksLikeHeader =
        joinedNorm.some((c) =>
          /medicament|produit|designation|libelle|specialite/.test(c)
        ) &&
        joinedNorm.some((c) =>
          /qte|quantite|volume|contenance|flacon|boite|lot|cip/.test(c)
        );

      if (looksLikeHeader) {
        headerMap = {};
        joinedNorm.forEach((col, idx) => {
          if (/resident|patient|usager/.test(col)) headerMap!.resident = idx;
          else if (/medicament|produit|designation|specialite|libelle/.test(col))
            headerMap!.med = idx;
          else if (/cip|acl|code/.test(col)) headerMap!.cip = idx;
          else if (/volume|contenance|cond|taille/.test(col))
            headerMap!.vol = idx;
          else if (/qte|quantite|nb|nombre|livree/.test(col))
            headerMap!.qty = idx;
          else if (/\blot\b/.test(col)) headerMap!.lot = idx;
          else if (/exp|perempt/.test(col)) headerMap!.exp = idx;
        });
        continue;
      }

      if (headerMap && headerMap.med !== undefined) {
        const med = cols[headerMap.med]?.trim();
        if (!med) continue;
        const volText =
          (headerMap.vol !== undefined ? cols[headerMap.vol] : "") || med;
        const vol = parseVolumeToken(volText) || {
          value: 100,
          unit: "ml" as VolumeUnit,
          ml: 100,
        };
        const qtyRaw = headerMap.qty !== undefined ? cols[headerMap.qty] : "1";
        const qty = Math.max(
          1,
          parseInt((qtyRaw || "1").replace(/[^\d]/g, ""), 10) || 1
        );
        items.push({
          residentName:
            headerMap.resident !== undefined
              ? cols[headerMap.resident] || null
              : null,
          medicationName: med,
          cipCode:
            headerMap.cip !== undefined
              ? cols[headerMap.cip]?.match(/\d{7,13}/)?.[0] || null
              : null,
          bottleVolumeValue: vol.value,
          bottleVolumeUnit: vol.unit,
          bottleVolumeMl: vol.ml,
          bottlesDelivered: qty,
          lotNumber:
            headerMap.lot !== undefined ? cols[headerMap.lot] || null : null,
          lotExpiryDate:
            headerMap.exp !== undefined && cols[headerMap.exp]
              ? normalizeFrDateToIso(cols[headerMap.exp])
              : null,
        });
        continue;
      }

      if (cols.length >= 4 && !/médicament|medicament/i.test(cols[1] || "")) {
        const vol = parseVolumeToken(cols[3] || cols[1] || "") || {
          value: 100,
          unit: "ml" as VolumeUnit,
          ml: 100,
        };
        const qty = Math.max(
          1,
          parseInt((cols[4] || "1").replace(/[^\d]/g, ""), 10) || 1
        );
        items.push({
          residentName: cols[0] || null,
          medicationName: cols[1] || "Traitement / Consommable",
          cipCode: cols[2]?.match(/\d{7,13}/)?.[0] || null,
          bottleVolumeValue: vol.value,
          bottleVolumeUnit: vol.unit,
          bottleVolumeMl: vol.ml,
          bottlesDelivered: qty,
          lotNumber: cols[5] || null,
          lotExpiryDate: cols[6] ? normalizeFrDateToIso(cols[6]) : null,
        });
        continue;
      }
    }

    if (
      /^(bon de livraison|pharmacie|date|réf|client|établissement|détail|total|adresse|siret|page)/i.test(
        line
      ) &&
      !/(\d+(?:[.,]\d+)?)\s*(ml|cl|comprim[ée]s?|g[ée]lules?|protections?|compresses?|unit[ée]s?)\b/i.test(
        line
      )
    ) {
      continue;
    }

    const hasVolume =
      /(\d+(?:[.,]\d+)?)\s*(ml|cl|comprim[ée]s?|g[ée]lules?|pilules?|sachets?|protections?|changes?|compresses?|pansements?|unit[ée]s?|cp\b)/i.test(
        line
      );
    const hasFlacon = /\b(flacons?|bo[îi]tes?|paquets?|cartons?)\b/i.test(line);
    const cipMatch = line.match(/\b(3400\d{9}|\d{13})\b/);

    if (!hasVolume && !hasFlacon && !cipMatch) continue;

    const vol = parseVolumeToken(line) || {
      value: 100,
      unit: "ml" as VolumeUnit,
      ml: 100,
    };

    const qtyMatch =
      line.match(/(?:qt[ée]|quantit[ée])\s*[:=]?\s*(\d+)/i) ||
      line.match(/(\d+)\s*(?:flacons?|bo[îi]tes?|paquets?|cartons?)\b/i) ||
      line.match(/\bx\s*(\d+)\b/i);
    const bottlesDelivered = qtyMatch
      ? Math.max(1, parseInt(qtyMatch[1], 10))
      : 1;

    const residentMatch =
      line.match(
        /(?:r[ée]sident\s*[:\-]?\s*)?((?:Mme|M\.|Mr)\s+[A-ZÀ-ÖØ-Ý][a-zà-öø-ÿ'-]+\s+[A-ZÀ-ÖØ-Ý][a-zà-öø-ÿ'-]+)/
      ) ||
      line.match(
        /((?:R[ée]sident|Dotation)\s+[A-ZÀ-ÖØ-Ý0-9]+(?:\s*[—-]\s*[^|]+)?)/i
      );
    const lotMatch = line.match(/\bLOT\s*[:#-]?\s*([A-Z0-9-]{3,20})/i);
    const expMatch = line.match(
      /(?:EXP|P[ÉE]R(?:EMPTION)?)\s*[:\-]?\s*(\d{2}[\/.-]\d{2}[\/.-]\d{2,4}|\d{2}[\/.-]\d{4}|\d{4}-\d{2}-\d{2})/i
    );

    let medName = line
      .replace(/\|/g, " ")
      .replace(
        /(?:r[ée]sident\s*[:\-]?\s*)?(?:Mme|M\.|Mr)\s+[A-ZÀ-ÖØ-Ý][a-zà-öø-ÿ'-]+\s+[A-ZÀ-ÖØ-Ý][a-zà-öø-ÿ'-]+/g,
        ""
      )
      .replace(
        /(?:R[ée]sident|Dotation)\s+[A-ZÀ-ÖØ-Ý0-9]+(?:\s*[—-]\s*[^|]+)?/gi,
        ""
      )
      .replace(/\b(3400\d{9}|\d{13})\b/g, "")
      .replace(/(?:qt[ée]|quantit[ée])\s*[:=]?\s*\d+/gi, "")
      .replace(/\b\d+\s*(?:flacons?|bo[îi]tes?|paquets?|cartons?|unités?)\b/gi, "")
      .replace(/\bx\s*\d+\b/gi, "")
      .replace(/\bLOT\s*[:#-]?\s*[A-Z0-9-]{3,20}/gi, "")
      .replace(/(?:EXP|P[ÉE]R(?:EMPTION)?)\s*[:\-]?\s*[\d\/.-]+/gi, "")
      .replace(/\s{2,}/g, " ")
      .replace(/^[\s\-–:,]+|[\s\-–:,]+$/g, "")
      .trim();

    if (!medName || medName.length < 3) {
      medName = `Traitement ${vol.value} ${vol.unit}`;
    }

    items.push({
      residentName: residentMatch ? residentMatch[1].trim() : null,
      medicationName: medName,
      cipCode: cipMatch ? cipMatch[1] : null,
      bottleVolumeValue: vol.value,
      bottleVolumeUnit: vol.unit,
      bottleVolumeMl: vol.ml,
      bottlesDelivered,
      lotNumber: lotMatch ? lotMatch[1] : null,
      lotExpiryDate: expMatch ? normalizeFrDateToIso(expMatch[1]) : null,
    });
  }

  return {
    reference,
    pharmacyName,
    deliveryDate,
    items,
  };
}

function parseDosageScheduleFromText(
  text: string,
  fallbackUnit: VolumeUnit
): {
  doseVal: number;
  doseUnit: VolumeUnit;
  adminsPerDay: number;
} | null {
  const posoExplicit = text.match(
    /(?:posologie|dose|besoin|admin(?:istration)?)?\s*[:\-]?\s*(\d+(?:[.,]\d+)?)\s*(ml|cl|comprim[ée]s?|g[ée]lules?|pilules?|sachets?|protections?|changes?|compresses?|pansements?|unit[ée]s?|cp\b)\s*(?:x|\*|×)\s*(\d+(?:[.,]\d+)?)\s*(?:\/j|fois\/j|par\s*jour|\/jour)/i
  );
  if (posoExplicit) {
    const rawU = posoExplicit[2].toLowerCase();
    return {
      doseVal: parseFrenchNumber(posoExplicit[1]),
      doseUnit: rawU === "ml" || rawU === "cl" ? rawU : "unite",
      adminsPerDay: Math.max(0.25, parseFrenchNumber(posoExplicit[3])),
    };
  }

  // Schedule pattern like "1-0-1" or "1/1/1" (matin-midi-soir)
  const tripleMatch = text.match(/\b(\d+(?:[.,]\d+)?)\s*[-\/]\s*(\d+(?:[.,]\d+)?)\s*[-\/]\s*(\d+(?:[.,]\d+)?)(?:\s*[-\/]\s*(\d+(?:[.,]\d+)?))?\b/);
  if (tripleMatch && !/\d{2}\/\d{2}\/\d{4}/.test(tripleMatch[0])) {
    const sum =
      parseFrenchNumber(tripleMatch[1]) +
      parseFrenchNumber(tripleMatch[2]) +
      parseFrenchNumber(tripleMatch[3]) +
      (tripleMatch[4] ? parseFrenchNumber(tripleMatch[4]) : 0);
    if (sum > 0 && sum <= 24) {
      return {
        doseVal: 1,
        doseUnit: fallbackUnit === "ml" || fallbackUnit === "cl" ? fallbackUnit : "unite",
        adminsPerDay: sum,
      };
    }
  }

  // Simple single dose ("1 comprimé si besoin", "2,5 ml par jour")
  const simpleDose = text.match(
    /(\d+(?:[.,]\d+)?)\s*(ml|cl|comprim[ée]s?|g[ée]lules?|pilules?|sachets?|protections?|changes?|compresses?|pansements?|unit[ée]s?|cp\b)/i
  );
  if (simpleDose) {
    const rawU = simpleDose[2].toLowerCase();
    let freq = 1;
    if (/matin\s+et\s+soir|2\s*(?:x|fois)/i.test(text)) freq = 2;
    else if (/matin.*midi.*soir|3\s*(?:x|fois)/i.test(text)) freq = 3;
    return {
      doseVal: parseFrenchNumber(simpleDose[1]),
      doseUnit: rawU === "ml" || rawU === "cl" ? rawU : "unite",
      adminsPerDay: freq,
    };
  }

  return null;
}

/**
 * Parses NETSoins/NETVie prescription & stock exports (.xlsx rows, CSV, JSON, PDF, or per-resident text).
 */
export function parseNetvieExportText(
  rawText: string,
  options: ParsePrescriptionOptions = {}
): UpsertTreatmentInput[] {
  const knownRoster =
    options.knownResidents && options.knownResidents.length > 0
      ? options.knownResidents
      : REAL_MAS_RESIDENTS.map((r) => ({
          fullName: r.fullName,
          unitName: r.unitName,
          netvieId: r.roomNumber,
        }));

  // Resolve file-level default resident from explicit targetResident -> document header -> filename
  let fileDefaultResident: ResidentRef | null = options.targetResident ?? null;
  if (!fileDefaultResident) {
    const headerResMatch = rawText.match(
      /(?:r[ée]sident|patient|usager)\s*[:\-]\s*([^\n;|]{3,80})/i
    );
    if (headerResMatch) {
      const matchedKnown = findMatchingResident(headerResMatch[1], knownRoster);
      fileDefaultResident = matchedKnown || {
        fullName: headerResMatch[1].trim(),
        unitName: "Unité 1",
      };
    }
  }
  if (!fileDefaultResident && options.fileName) {
    fileDefaultResident = findMatchingResident(
      options.fileName.replace(/[_-]+/g, " "),
      knownRoster
    );
  }

  const trimmed = rawText.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : parsed.treatments || [];
      return list.map((item: Record<string, unknown>) => {
        const rawBUnit = String(item.bottleVolumeUnit || "ml").toLowerCase();
        const rawDUnit = String(item.dosePerAdminUnit || rawBUnit).toLowerCase();
        const bUnit: VolumeUnit =
          rawBUnit === "cl" || rawBUnit === "unite" ? rawBUnit : "ml";
        const dUnit: VolumeUnit =
          rawDUnit === "cl" || rawDUnit === "unite" ? rawDUnit : "ml";
        const med = String(item.medicationName || "Traitement");
        const inferred = inferCategoryAndContainer(med, bUnit);
        const rawMode = String(item.stockMode || "").toLowerCase();
        const stockMode: StockMode =
          rawMode === "si_besoin" || rawMode === "prn" ? "si_besoin" : "regulier";

        return {
          residentName: String(
            item.residentName ||
              fileDefaultResident?.fullName ||
              "Résident inconnu"
          ),
          unitName: item.unitName
            ? String(item.unitName)
            : fileDefaultResident?.unitName || "Unité 1",
          netvieResidentId: item.netvieResidentId
            ? String(item.netvieResidentId)
            : fileDefaultResident?.netvieId ?? null,
          netvieExternalId: item.netvieExternalId
            ? String(item.netvieExternalId)
            : null,
          medicationName: med,
          cipCode: item.cipCode ? String(item.cipCode) : null,
          category:
            (item.category as ProductCategory | undefined) || inferred.category,
          containerLabel:
            (item.containerLabel as ContainerLabel | undefined) ||
            inferred.containerLabel,
          stockMode,
          bottleVolumeValue: Number(item.bottleVolumeValue || 100),
          bottleVolumeUnit: bUnit,
          dosePerAdminValue: Number(item.dosePerAdminValue || 5),
          dosePerAdminUnit: dUnit,
          adminsPerDay: Number(item.adminsPerDay || 1),
          sealedBottles:
            item.sealedBottles !== undefined
              ? Number(item.sealedBottles)
              : undefined,
          openedBottleRemainingMl:
            item.openedBottleRemainingMl !== undefined
              ? Number(item.openedBottleRemainingMl)
              : undefined,
          maxBottleDurationDays: item.maxBottleDurationDays
            ? Number(item.maxBottleDurationDays)
            : null,
          prescriptionStartDate: item.prescriptionStartDate
            ? String(item.prescriptionStartDate)
            : todayIsoDate(),
          prescriptionEndDate: item.prescriptionEndDate
            ? String(item.prescriptionEndDate)
            : null,
          lotExpiryDate: item.lotExpiryDate
            ? String(item.lotExpiryDate)
            : null,
          source: "netsoins" as const,
        };
      });
    } catch {
      // Fallback to line parsing
    }
  }

  const lines = mergeWrappedLines(rawText);
  const results: UpsertTreatmentInput[] = [];
  let headerMap: Record<string, number> | null = null;
  let currentSectionResident: ResidentRef | null = fileDefaultResident;

  for (const line of lines) {
    // Check standalone resident header lines inside a multi-page PDF / sheet
    const standaloneRes = line.match(
      /^(?:r[ée]sident|patient|usager)\s*[:\-]\s*(.+)$/i
    );
    if (standaloneRes) {
      const matched = findMatchingResident(standaloneRes[1], knownRoster);
      currentSectionResident = matched || {
        fullName: standaloneRes[1].trim(),
        unitName: fileDefaultResident?.unitName || "Unité 1",
      };
      continue;
    }

    const cols = splitTabularLine(line);
    if (cols) {
      const joinedNorm = cols.map((c) => normalizeSearchToken(c));
      const looksLikeHeader =
        joinedNorm.some((c) =>
          /medicament|produit|designation|specialite|traitement/.test(c)
        ) ||
        (joinedNorm.some((c) => /resident|patient|nom/.test(c)) &&
          joinedNorm.some((c) =>
            /posologie|dose|flacon|boite|contenance|matin|soir|stock/.test(c)
          ));

      if (looksLikeHeader) {
        headerMap = {};
        joinedNorm.forEach((col, idx) => {
          if (/^(resident|patient|usager|nom)$/.test(col) || /resident|patient/.test(col))
            headerMap!.resident = idx;
          else if (/unite|service|secteur/.test(col)) headerMap!.unit = idx;
          else if (
            /medicament|produit|designation|specialite|traitement|libelle/.test(
              col
            )
          )
            headerMap!.med = idx;
          else if (/cip|acl/.test(col)) headerMap!.cip = idx;
          else if (/contenance|conditionnement|flacon|boite|paquet|volume/.test(col))
            headerMap!.vol = idx;
          else if (/posologie/.test(col)) headerMap!.poso = idx;
          else if (/\bdose\b/.test(col)) headerMap!.dose = idx;
          else if (/freq|prise|fois/.test(col)) headerMap!.freq = idx;
          else if (/\bmatin\b/.test(col)) headerMap!.matin = idx;
          else if (/\bmidi\b/.test(col)) headerMap!.midi = idx;
          else if (/\bsoir\b/.test(col)) headerMap!.soir = idx;
          else if (/\bcoucher\b/.test(col)) headerMap!.coucher = idx;
          else if (/si.?besoin|prn|mode/.test(col)) headerMap!.mode = idx;
          else if (/stabilite|duree/.test(col)) headerMap!.maxDays = idx;
          else if (/stock|neuf|quantite|qte/.test(col)) headerMap!.stock = idx;
          else if (/entame|ouvert/.test(col)) headerMap!.opened = idx;
          else if (/debut/.test(col)) headerMap!.start = idx;
          else if (/fin/.test(col)) headerMap!.end = idx;
          else if (/perempt|exp/.test(col)) headerMap!.exp = idx;
        });
        continue;
      }

      // Header-mapped Excel / CSV row
      if (headerMap && headerMap.med !== undefined) {
        const med = cols[headerMap.med]?.trim();
        if (!med || /^(total|sous-total)$/i.test(med)) continue;

        const rowResRaw =
          headerMap.resident !== undefined ? cols[headerMap.resident]?.trim() : "";
        const matchedRowRes = rowResRaw
          ? findMatchingResident(rowResRaw, knownRoster) || {
              fullName: rowResRaw,
              unitName:
                (headerMap.unit !== undefined ? cols[headerMap.unit] : "") ||
                currentSectionResident?.unitName ||
                "Unité 1",
            }
          : currentSectionResident || fileDefaultResident;

        if (!matchedRowRes) continue;

        const rawVol = headerMap.vol !== undefined ? cols[headerMap.vol] : "";
        const vol =
          parseVolumeToken(rawVol || "") ||
          parseVolumeToken(med) || {
            value: /comp|g[ée]l|pil|cp\b/i.test(med) ? 30 : 100,
            unit: (/comp|g[ée]l|pil|cp\b/i.test(med)
              ? "unite"
              : "ml") as VolumeUnit,
            ml: /comp|g[ée]l|pil|cp\b/i.test(med) ? 30 : 100,
          };

        let doseVal = 1;
        let doseUnit: VolumeUnit = vol.unit === "cl" ? "ml" : vol.unit;
        let adminsPerDay = 1;

        const mmsc = [
          headerMap.matin !== undefined ? parseFrenchNumber(cols[headerMap.matin] || "0") : 0,
          headerMap.midi !== undefined ? parseFrenchNumber(cols[headerMap.midi] || "0") : 0,
          headerMap.soir !== undefined ? parseFrenchNumber(cols[headerMap.soir] || "0") : 0,
          headerMap.coucher !== undefined ? parseFrenchNumber(cols[headerMap.coucher] || "0") : 0,
        ].filter((n) => Number.isFinite(n) && n > 0);

        if (headerMap.poso !== undefined && cols[headerMap.poso]) {
          const parsedPoso = parseDosageScheduleFromText(
            cols[headerMap.poso],
            vol.unit
          );
          if (parsedPoso) {
            doseVal = parsedPoso.doseVal;
            doseUnit = parsedPoso.doseUnit;
            adminsPerDay = parsedPoso.adminsPerDay;
          }
        } else if (mmsc.length > 0) {
          adminsPerDay = Math.max(
            0.25,
            mmsc.reduce((a, b) => a + b, 0)
          );
          doseVal = 1;
        } else {
          if (headerMap.dose !== undefined && cols[headerMap.dose]) {
            const parsedD = parseVolumeToken(cols[headerMap.dose]);
            if (parsedD) {
              doseVal = parsedD.value;
              doseUnit = parsedD.unit;
            } else {
              const num = parseFrenchNumber(cols[headerMap.dose]);
              if (Number.isFinite(num) && num > 0) doseVal = num;
            }
          }
          if (headerMap.freq !== undefined && cols[headerMap.freq]) {
            const f = parseFrenchNumber(cols[headerMap.freq]);
            if (Number.isFinite(f) && f > 0) adminsPerDay = f;
          }
        }

        const modeText = [
          headerMap.mode !== undefined ? cols[headerMap.mode] : "",
          headerMap.poso !== undefined ? cols[headerMap.poso] : "",
          med,
        ]
          .join(" ")
          .toLowerCase();
        const isPrn =
          /si\s*besoin|prn|\boui\b|en\s*cas\s*de|si\s*douleur|si\s*fi[èe]vre/i.test(
            modeText
          );

        const inferred = inferCategoryAndContainer(`${med} ${rawVol}`, vol.unit);
        const stockRaw =
          headerMap.stock !== undefined ? cols[headerMap.stock] : "";
        const openedRaw =
          headerMap.opened !== undefined ? cols[headerMap.opened] : "";
        const sealedCount = stockRaw
          ? Math.max(0, Math.floor(parseFrenchNumber(stockRaw) || 0))
          : undefined;
        const openedCount = openedRaw
          ? Math.max(0, parseFrenchNumber(openedRaw) || 0)
          : undefined;

        results.push({
          residentName: matchedRowRes.fullName,
          unitName:
            (headerMap.unit !== undefined ? cols[headerMap.unit] : "") ||
            matchedRowRes.unitName ||
            "Unité 1",
          netvieResidentId: matchedRowRes.netvieId ?? null,
          medicationName: med,
          cipCode:
            headerMap.cip !== undefined
              ? cols[headerMap.cip]?.match(/\d{7,13}/)?.[0] || null
              : null,
          category: inferred.category,
          containerLabel: inferred.containerLabel,
          stockMode: isPrn ? "si_besoin" : "regulier",
          bottleVolumeValue: vol.value,
          bottleVolumeUnit: vol.unit,
          dosePerAdminValue: doseVal,
          dosePerAdminUnit: doseUnit,
          adminsPerDay,
          sealedBottles: sealedCount,
          openedBottleRemainingMl:
            openedCount !== undefined ? toMl(openedCount, vol.unit) : undefined,
          maxBottleDurationDays:
            headerMap.maxDays !== undefined && cols[headerMap.maxDays]
              ? parseInt(cols[headerMap.maxDays], 10) || null
              : null,
          prescriptionStartDate:
            (headerMap.start !== undefined &&
              cols[headerMap.start] &&
              normalizeFrDateToIso(cols[headerMap.start])) ||
            todayIsoDate(),
          prescriptionEndDate:
            (headerMap.end !== undefined &&
              cols[headerMap.end] &&
              normalizeFrDateToIso(cols[headerMap.end])) ||
            null,
          lotExpiryDate:
            (headerMap.exp !== undefined &&
              cols[headerMap.exp] &&
              normalizeFrDateToIso(cols[headerMap.exp])) ||
            null,
          source: "netsoins",
        });
        continue;
      }

      // Positional semicolon CSV fallback: Resident;Unite;Medicament;FlaconVol;Dose;FreqParJour;DureeFlaconJours;DateDebut;DateFin
      if (cols.length >= 6 && !/r[ée]sident|m[ée]dicament/i.test(cols[0])) {
        const bottleVol = parseVolumeToken(cols[3]) || {
          value: 100,
          unit: "ml" as VolumeUnit,
          ml: 100,
        };
        const doseVol = parseVolumeToken(cols[4]) || {
          value: 5,
          unit: "ml" as VolumeUnit,
          ml: 5,
        };
        const adminsPerDay = Math.max(0.1, parseFrenchNumber(cols[5]) || 1);
        const maxDays = cols[6] ? parseInt(cols[6], 10) || null : null;
        const inferred = inferCategoryAndContainer(
          `${cols[2]} ${cols[3]}`,
          bottleVol.unit
        );
        const isPrn = /si\s*besoin|prn/i.test(cols.join(" "));
        results.push({
          residentName:
            cols[0] || currentSectionResident?.fullName || "Résident inconnu",
          unitName:
            cols[1] || currentSectionResident?.unitName || "Unité 1",
          medicationName: cols[2],
          category: inferred.category,
          containerLabel: inferred.containerLabel,
          stockMode: isPrn ? "si_besoin" : "regulier",
          bottleVolumeValue: bottleVol.value,
          bottleVolumeUnit: bottleVol.unit,
          dosePerAdminValue: doseVol.value,
          dosePerAdminUnit: doseVol.unit,
          adminsPerDay,
          maxBottleDurationDays: maxDays,
          prescriptionStartDate:
            (cols[7] && normalizeFrDateToIso(cols[7])) || todayIsoDate(),
          prescriptionEndDate:
            (cols[8] && normalizeFrDateToIso(cols[8])) || null,
          source: "netvie",
        });
        continue;
      }
    }

    // Natural text / PDF prescription format (global OR single-resident)
    const explicitResMatch =
      line.match(
        /((?:Mme|M\.|Mr)\s+[A-ZÀ-ÖØ-Ý][a-zà-öø-ÿ'-]+\s+[A-ZÀ-ÖØ-Ý][a-zà-öø-ÿ'-]+)/
      ) ||
      line.match(
        /((?:R[ée]sident|Dotation)\s+[A-ZÀ-ÖØ-Ýa-zà-öø-ÿ0-9]+(?:\s*[—-]\s*[^|]+)?)/i
      );
    const knownResInLine = findMatchingResident(line, knownRoster);
    const lineResident: ResidentRef | null = explicitResMatch
      ? {
          fullName: explicitResMatch[1].trim(),
          unitName: knownResInLine?.unitName || currentSectionResident?.unitName || "Unité 1",
          netvieId: knownResInLine?.netvieId ?? null,
        }
      : knownResInLine || currentSectionResident;

    const flaconMatch = line.match(
      /(?:flacon|bo[îi]te|paquet|carton|cond(?:itionnement)?)\s*[:\-]?\s*(\d+(?:[.,]\d+)?)\s*(ml|cl|comprim[ée]s?|g[ée]lules?|pilules?|sachets?|protections?|changes?|compresses?|pansements?|unit[ée]s?|cp\b)/i
    );
    const posoMatch = line.match(
      /(?:posologie|dose|besoin|admin(?:istration)?)\s*[:\-]?\s*(\d+(?:[.,]\d+)?)\s*(ml|cl|comprim[ée]s?|g[ée]lules?|pilules?|sachets?|protections?|changes?|compresses?|pansements?|unit[ée]s?|cp\b)\s*(?:x|\*)\s*(\d+(?:[.,]\d+)?)\s*(?:\/j|fois\/j|par\s*jour|\/jour)/i
    );

    const parsedSchedule = !posoMatch
      ? parseDosageScheduleFromText(
          line.replace(flaconMatch?.[0] || "", ""),
          flaconMatch?.[2]?.toLowerCase() === "cl" ? "cl" : "unite"
        )
      : null;

    if (!lineResident || !flaconMatch || (!posoMatch && !parsedSchedule)) {
      continue;
    }

    const maxDaysMatch = line.match(
      /(?:dur[ée]e\s*(?:flacon|ouverture|max)?|stabilité)\s*[:\-]?\s*(\d+)\s*(?:j|jours?)/i
    );
    const cipMatch = line.match(/\b(3400\d{9}|\d{13})\b/);

    const parts = line.split("|").map((p) => p.trim());
    const medPart =
      parts.find(
        (p) =>
          (!explicitResMatch || !p.includes(explicitResMatch[1])) &&
          (!knownResInLine || !normalizeSearchToken(p).includes(normalizeSearchToken(knownResInLine.fullName))) &&
          !/(?:flacon|bo[îi]te|paquet|carton)\s*[:\-]?\s*\d/i.test(p) &&
          !/(?:posologie|besoin|dose)\s*[:\-]/i.test(p) &&
          !/dur[ée]e/i.test(p)
      ) ||
      line
        .replace(explicitResMatch?.[1] || "", "")
        .replace(flaconMatch[0], "")
        .replace(posoMatch?.[0] || "", "")
        .replace(/\|/g, " ")
        .trim() ||
      "Traitement NETSoins";

    const bottleRawUnit = flaconMatch[2].toLowerCase();
    const bottleUnit: VolumeUnit =
      bottleRawUnit === "ml" || bottleRawUnit === "cl" ? bottleRawUnit : "unite";

    let doseVal = 1;
    let doseUnit: VolumeUnit = bottleUnit;
    let adminsPerDay = 1;

    if (posoMatch) {
      const doseRawUnit = posoMatch[2].toLowerCase();
      doseVal = parseFrenchNumber(posoMatch[1]);
      doseUnit =
        doseRawUnit === "ml" || doseRawUnit === "cl" ? doseRawUnit : "unite";
      adminsPerDay = parseFrenchNumber(posoMatch[3]);
    } else if (parsedSchedule) {
      doseVal = parsedSchedule.doseVal;
      doseUnit = parsedSchedule.doseUnit;
      adminsPerDay = parsedSchedule.adminsPerDay;
    }

    const inferred = inferCategoryAndContainer(
      `${medPart} ${flaconMatch[0]}`,
      bottleUnit
    );
    const isPrn = /si\s*besoin|en\s*cas\s*de|si\s*douleur|si\s*fi[èe]vre|\bprn\b/i.test(
      line
    );

    results.push({
      residentName: lineResident.fullName,
      unitName: lineResident.unitName || "Unité 1",
      netvieResidentId: lineResident.netvieId ?? null,
      medicationName: medPart.replace(/\b(3400\d{9}|\d{13})\b/g, "").trim(),
      cipCode: cipMatch ? cipMatch[1] : null,
      category: inferred.category,
      containerLabel: inferred.containerLabel,
      stockMode: isPrn ? "si_besoin" : "regulier",
      bottleVolumeValue: parseFrenchNumber(flaconMatch[1]),
      bottleVolumeUnit: bottleUnit,
      dosePerAdminValue: doseVal,
      dosePerAdminUnit: doseUnit,
      adminsPerDay,
      maxBottleDurationDays: maxDaysMatch ? parseInt(maxDaysMatch[1], 10) : null,
      prescriptionStartDate: todayIsoDate(),
      source: "netsoins",
    });
  }

  return results;
}
