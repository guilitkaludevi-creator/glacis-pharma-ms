import type {
  AlertLevel,
  TreatmentForecast,
  TreatmentRecord,
  VolumeUnit,
} from "./types";

const MS_PER_DAY = 86_400_000;

export function toMl(value: number, unit: VolumeUnit): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (unit === "cl") return Number((value * 10).toFixed(4));
  return Number(value.toFixed(4));
}

export function formatVolume(ml: number, preferredUnit: VolumeUnit = "ml"): string {
  if (!Number.isFinite(ml)) return "0 ml";
  if (preferredUnit === "unite") {
    return `${Number(ml.toFixed(1))} u.`;
  }
  if (preferredUnit === "cl") {
    const cl = ml / 10;
    return `${Number(cl.toFixed(2))} cl (${Math.round(ml)} ml)`;
  }
  const rounded = Number(ml.toFixed(1));
  return `${rounded} ml`;
}

export function todayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseIsoDateUtc(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function addDaysIso(iso: string, days: number): string {
  const dt = parseIsoDateUtc(iso);
  dt.setUTCDate(dt.getUTCDate() + Math.round(days));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = parseIsoDateUtc(fromIso).getTime();
  const b = parseIsoDateUtc(toIso).getTime();
  return Math.round((b - a) / MS_PER_DAY);
}

export interface ReconciledStockState {
  sealedBottles: number;
  openedBottleRemainingMl: number;
  openedBottleStartedAt: string | null;
  lastReconciledAt: string;
  daysAdvanced: number;
  bottlesOpenedDuringPeriod: number;
  discardedMlDuringPeriod: number;
}

/**
 * Simulates daily administration from `lastReconciledAt + 1 day` up to `targetDate`
 * without any manual intervention. Handles bottle opening, shelf-life expiry after
 * opening (`maxBottleDurationDays`), and prescription end dates.
 */
export function reconcileStockToDate(
  treatment: Pick<
    TreatmentRecord,
    | "bottleVolumeMl"
    | "dailyDoseMl"
    | "maxBottleDurationDays"
    | "prescriptionStartDate"
    | "prescriptionEndDate"
    | "sealedBottles"
    | "openedBottleRemainingMl"
    | "openedBottleStartedAt"
    | "lastReconciledAt"
    | "stockMode"
  >,
  targetDate: string = todayIsoDate()
): ReconciledStockState {
  let sealedBottles = Math.max(0, Math.floor(treatment.sealedBottles));
  let openedRemaining = Math.max(0, treatment.openedBottleRemainingMl);
  let openedStartedAt = treatment.openedBottleStartedAt;
  const dailyDose = Math.max(0, treatment.dailyDoseMl);
  const bottleVol = Math.max(0, treatment.bottleVolumeMl);
  const maxOpenDays =
    treatment.maxBottleDurationDays && treatment.maxBottleDurationDays > 0
      ? treatment.maxBottleDurationDays
      : null;

  const totalGap = diffDaysIso(treatment.lastReconciledAt, targetDate);

  // Stock "si besoin" : ne déduit pas automatiquement de doses quotidiennes ;
  // vérifie uniquement l'éventuelle péremption après ouverture d'un flacon entamé.
  if (treatment.stockMode === "si_besoin") {
    let discardedPrn = 0;
    if (
      openedRemaining > 0 &&
      openedStartedAt &&
      maxOpenDays !== null &&
      diffDaysIso(openedStartedAt, targetDate) >= maxOpenDays
    ) {
      discardedPrn = openedRemaining;
      openedRemaining = 0;
      openedStartedAt = null;
    }
    return {
      sealedBottles,
      openedBottleRemainingMl: Number(openedRemaining.toFixed(2)),
      openedBottleStartedAt: openedStartedAt,
      lastReconciledAt:
        totalGap > 0 ? targetDate : treatment.lastReconciledAt,
      daysAdvanced: 0,
      bottlesOpenedDuringPeriod: 0,
      discardedMlDuringPeriod: Number(discardedPrn.toFixed(2)),
    };
  }

  if (totalGap <= 0 || dailyDose <= 0 || bottleVol <= 0) {
    return {
      sealedBottles,
      openedBottleRemainingMl: Number(openedRemaining.toFixed(2)),
      openedBottleStartedAt: openedStartedAt,
      lastReconciledAt:
        totalGap > 0 ? targetDate : treatment.lastReconciledAt,
      daysAdvanced: Math.max(0, totalGap),
      bottlesOpenedDuringPeriod: 0,
      discardedMlDuringPeriod: 0,
    };
  }

  let bottlesOpened = 0;
  let discardedMl = 0;

  // Cap simulation to reasonable window (10 years max) to prevent runaway loops on bad dates
  const daysToSimulate = Math.min(totalGap, 3650);

  for (let step = 1; step <= daysToSimulate; step++) {
    const currentDay = addDaysIso(treatment.lastReconciledAt, step);

    if (currentDay < treatment.prescriptionStartDate) {
      continue;
    }
    if (
      treatment.prescriptionEndDate &&
      currentDay > treatment.prescriptionEndDate
    ) {
      break;
    }

    // Check if currently opened bottle has expired due to maxBottleDurationDays
    if (openedRemaining > 0 && openedStartedAt && maxOpenDays !== null) {
      const ageDays = diffDaysIso(openedStartedAt, currentDay);
      if (ageDays >= maxOpenDays) {
        discardedMl += openedRemaining;
        openedRemaining = 0;
        openedStartedAt = null;
      }
    }

    let doseNeededToday = dailyDose;

    while (doseNeededToday > 1e-6) {
      if (openedRemaining <= 1e-6) {
        if (sealedBottles > 0) {
          sealedBottles -= 1;
          openedRemaining = bottleVol;
          openedStartedAt = currentDay;
          bottlesOpened += 1;
        } else {
          openedRemaining = 0;
          break;
        }
      }

      const taken = Math.min(openedRemaining, doseNeededToday);
      openedRemaining -= taken;
      doseNeededToday -= taken;

      if (openedRemaining <= 1e-6) {
        openedRemaining = 0;
        openedStartedAt = null;
      }
    }
  }

  return {
    sealedBottles,
    openedBottleRemainingMl: Number(openedRemaining.toFixed(2)),
    openedBottleStartedAt: openedStartedAt,
    lastReconciledAt: targetDate,
    daysAdvanced: daysToSimulate,
    bottlesOpenedDuringPeriod: bottlesOpened,
    discardedMlDuringPeriod: Number(discardedMl.toFixed(2)),
  };
}

/**
 * Computes exact per-bottle treatment duration, remaining days, stockout date,
 * reorder recommendation date, and medical alert level.
 */
export function calculateTreatmentForecast(
  treatment: TreatmentRecord,
  referenceDate: string = todayIsoDate()
): TreatmentForecast {
  const bottleVol = Math.max(0.001, treatment.bottleVolumeMl);
  const dailyDose = Math.max(0, treatment.dailyDoseMl);
  const maxOpenDays =
    treatment.maxBottleDurationDays && treatment.maxBottleDurationDays > 0
      ? treatment.maxBottleDurationDays
      : null;

  const consumptionDaysPerBottle =
    dailyDose > 0 ? bottleVol / dailyDose : 0;

  const effectiveDaysPerBottle =
    dailyDose > 0
      ? maxOpenDays !== null
        ? Math.min(consumptionDaysPerBottle, maxOpenDays)
        : consumptionDaysPerBottle
      : maxOpenDays ?? 0;

  const usableMlPerBottle =
    dailyDose > 0
      ? Math.min(bottleVol, effectiveDaysPerBottle * dailyDose)
      : bottleVol;
  const discardedMlPerBottle = Math.max(
    0,
    Number((bottleVol - usableMlPerBottle).toFixed(2))
  );

  // Check if prescription has ended
  if (
    treatment.prescriptionEndDate &&
    diffDaysIso(referenceDate, treatment.prescriptionEndDate) < 0
  ) {
    return {
      consumptionDaysPerBottle: Number(consumptionDaysPerBottle.toFixed(1)),
      effectiveDaysPerBottle: Number(effectiveDaysPerBottle.toFixed(1)),
      usableMlPerBottle: Number(usableMlPerBottle.toFixed(1)),
      discardedMlPerBottle,
      openedBottleDaysLeft: 0,
      openedBottleExpiresOn: null,
      sealedBottlesDays: Number(
        (treatment.sealedBottles * effectiveDaysPerBottle).toFixed(1)
      ),
      totalRemainingDays: 0,
      totalRemainingMl: Number(
        (
          treatment.openedBottleRemainingMl +
          treatment.sealedBottles * bottleVol
        ).toFixed(1)
      ),
      totalEffectiveBottles: Number(
        (
          treatment.sealedBottles +
          treatment.openedBottleRemainingMl / bottleVol
        ).toFixed(2)
      ),
      remainingDoses: Math.floor(
        (treatment.openedBottleRemainingMl +
          treatment.sealedBottles * bottleVol) /
          Math.max(0.001, treatment.dosePerAdminMl || 1)
      ),
      stockoutDate: treatment.prescriptionEndDate,
      reorderDate: treatment.prescriptionEndDate,
      daysUntilReorder: 0,
      recommendedOrderBottles: 0,
      alertLevel: "termine",
      alertMessage: `Traitement terminé le ${formatFrDate(treatment.prescriptionEndDate)}`,
      limitingFactor: "fin_prescription",
    };
  }

  // Opened bottle remaining duration
  let openedBottleDaysLeft = 0;
  let openedBottleExpiresOn: string | null = null;
  let openedUsableMl = Math.max(0, treatment.openedBottleRemainingMl);

  if (openedUsableMl > 0 && dailyDose > 0) {
    const byVolumeDays = openedUsableMl / dailyDose;
    if (maxOpenDays !== null && treatment.openedBottleStartedAt) {
      openedBottleExpiresOn = addDaysIso(
        treatment.openedBottleStartedAt,
        maxOpenDays
      );
      const daysUntilOpenExpiry = Math.max(
        0,
        diffDaysIso(referenceDate, openedBottleExpiresOn)
      );
      openedBottleDaysLeft = Math.min(byVolumeDays, daysUntilOpenExpiry);
      openedUsableMl = Math.min(openedUsableMl, openedBottleDaysLeft * dailyDose);
    } else {
      openedBottleDaysLeft = byVolumeDays;
    }
  }

  const sealedBottlesDays =
    Math.max(0, treatment.sealedBottles) * effectiveDaysPerBottle;
  const rawTotalDays = openedBottleDaysLeft + sealedBottlesDays;

  // Check if prescription ends before stock runs out
  let totalRemainingDays = rawTotalDays;
  let limitingFactor: TreatmentForecast["limitingFactor"] =
    maxOpenDays !== null && maxOpenDays < consumptionDaysPerBottle
      ? "ouverture"
      : "volume";

  if (treatment.prescriptionEndDate) {
    const daysUntilRxEnd = Math.max(
      0,
      diffDaysIso(referenceDate, treatment.prescriptionEndDate)
    );
    if (daysUntilRxEnd < rawTotalDays) {
      totalRemainingDays = daysUntilRxEnd;
      limitingFactor = "fin_prescription";
    }
  }

  const stockoutDate = addDaysIso(referenceDate, Math.floor(rawTotalDays));
  const bufferDays =
    Math.max(0, treatment.pharmacyLeadDays) +
    Math.max(0, treatment.safetyMarginDays);
  const reorderDate = addDaysIso(stockoutDate, -bufferDays);
  const daysUntilReorder = diffDaysIso(referenceDate, reorderDate);

  // Recommend enough bottles for 30 days of treatment (standard monthly pharmacy cycle)
  const targetCoverageDays = 30;
  const recommendedOrderBottles =
    effectiveDaysPerBottle > 0
      ? Math.max(1, Math.ceil(targetCoverageDays / effectiveDaysPerBottle))
      : 1;

  const totalRemainingMl = Number(
    (
      Math.max(0, treatment.openedBottleRemainingMl) +
      Math.max(0, treatment.sealedBottles) * bottleVol
    ).toFixed(1)
  );
  const totalEffectiveBottles = Number(
    (
      Math.max(0, treatment.sealedBottles) +
      Math.max(0, treatment.openedBottleRemainingMl) / bottleVol
    ).toFixed(2)
  );
  const remainingDoses = Math.floor(
    totalRemainingMl / Math.max(0.001, treatment.dosePerAdminMl || dailyDose || 1)
  );

  // Determine alert level & French clinical message
  let alertLevel: AlertLevel = "ok";
  let alertMessage = `Stock suffisant (${Math.floor(rawTotalDays)} j restants)`;

  const lotDaysLeft = treatment.lotExpiryDate
    ? diffDaysIso(referenceDate, treatment.lotExpiryDate)
    : null;
  const openedExpiryDaysLeft = openedBottleExpiresOn
    ? diffDaysIso(referenceDate, openedBottleExpiresOn)
    : null;

  if (treatment.stockMode === "si_besoin") {
    if (totalRemainingMl <= 0.001) {
      alertLevel = "rupture";
      alertMessage = "Stock « si besoin » épuisé";
    } else if (
      (lotDaysLeft !== null && lotDaysLeft <= 14) ||
      (openedExpiryDaysLeft !== null &&
        openedExpiryDaysLeft <= 3 &&
        treatment.openedBottleRemainingMl > 0)
    ) {
      alertLevel = "peremption_proche";
      alertMessage =
        openedExpiryDaysLeft !== null && openedExpiryDaysLeft <= 3
          ? `Entamé « si besoin » expire dans ${Math.max(0, openedExpiryDaysLeft)} j`
          : `Péremption lot proche (${formatFrDate(treatment.lotExpiryDate!)})`;
    } else if (
      treatment.sealedBottles === 0 &&
      treatment.openedBottleRemainingMl <= bottleVol * 0.25
    ) {
      alertLevel = "a_commander";
      alertMessage = `Réserve « si besoin » basse (${remainingDoses} prise${remainingDoses > 1 ? "s" : ""})`;
    } else {
      alertLevel = "ok";
      alertMessage = `En réserve « si besoin » (${remainingDoses} prise${remainingDoses > 1 ? "s" : ""})`;
    }

    return {
      consumptionDaysPerBottle: Number(consumptionDaysPerBottle.toFixed(1)),
      effectiveDaysPerBottle: Number(effectiveDaysPerBottle.toFixed(1)),
      usableMlPerBottle: Number(usableMlPerBottle.toFixed(1)),
      discardedMlPerBottle,
      openedBottleDaysLeft: Number(openedBottleDaysLeft.toFixed(1)),
      openedBottleExpiresOn,
      sealedBottlesDays: Number(sealedBottlesDays.toFixed(1)),
      totalRemainingDays: Number(totalRemainingDays.toFixed(1)),
      totalRemainingMl,
      totalEffectiveBottles,
      remainingDoses,
      stockoutDate,
      reorderDate,
      daysUntilReorder,
      recommendedOrderBottles: alertLevel === "ok" ? 0 : 1,
      alertLevel,
      alertMessage,
      limitingFactor,
    };
  }

  if (rawTotalDays <= 0.1) {
    alertLevel = "rupture";
    alertMessage = "Rupture de stock — commande urgente requise";
  } else if (
    daysUntilReorder <= 0 ||
    rawTotalDays <= treatment.pharmacyLeadDays
  ) {
    alertLevel = "critique";
    alertMessage = `Commander aujourd'hui (rupture prévue dans ${Math.max(
      1,
      Math.floor(rawTotalDays)
    )} j)`;
  } else if (daysUntilReorder <= 5) {
    alertLevel = "a_commander";
    alertMessage = `À commander dans ${daysUntilReorder} j (avant le ${formatFrDate(
      reorderDate
    )})`;
  } else if (
    (lotDaysLeft !== null && lotDaysLeft <= 14) ||
    (openedExpiryDaysLeft !== null &&
      openedExpiryDaysLeft <= 3 &&
      treatment.openedBottleRemainingMl > 0)
  ) {
    alertLevel = "peremption_proche";
    if (openedExpiryDaysLeft !== null && openedExpiryDaysLeft <= 3) {
      alertMessage = `Flacon ouvert expire dans ${Math.max(
        0,
        openedExpiryDaysLeft
      )} j (stabilité après ouverture)`;
    } else {
      alertMessage = `Péremption lot proche (${formatFrDate(
        treatment.lotExpiryDate!
      )})`;
    }
  }

  // If prescription ends BEFORE reorder date, no new order is actually needed
  if (
    treatment.prescriptionEndDate &&
    diffDaysIso(reorderDate, treatment.prescriptionEndDate) <= 0 &&
    rawTotalDays > 0
  ) {
    alertLevel = "ok";
    alertMessage = `Couvert jusqu'à la fin de prescription (${formatFrDate(
      treatment.prescriptionEndDate
    )})`;
  }

  return {
    consumptionDaysPerBottle: Number(consumptionDaysPerBottle.toFixed(1)),
    effectiveDaysPerBottle: Number(effectiveDaysPerBottle.toFixed(1)),
    usableMlPerBottle: Number(usableMlPerBottle.toFixed(1)),
    discardedMlPerBottle,
    openedBottleDaysLeft: Number(openedBottleDaysLeft.toFixed(1)),
    openedBottleExpiresOn,
    sealedBottlesDays: Number(sealedBottlesDays.toFixed(1)),
    totalRemainingDays: Number(totalRemainingDays.toFixed(1)),
    totalRemainingMl,
    totalEffectiveBottles,
    remainingDoses,
    stockoutDate,
    reorderDate,
    daysUntilReorder,
    recommendedOrderBottles:
      limitingFactor === "fin_prescription" &&
      treatment.prescriptionEndDate &&
      diffDaysIso(stockoutDate, treatment.prescriptionEndDate) <= 0
        ? 0
        : recommendedOrderBottles,
    alertLevel,
    alertMessage,
    limitingFactor,
  };
}

export function formatFrDate(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}
