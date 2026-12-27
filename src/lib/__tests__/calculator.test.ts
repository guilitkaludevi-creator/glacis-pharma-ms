import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  calculateTreatmentForecast,
  reconcileStockToDate,
  toMl,
} from "../calculator";
import { parseDeliveryNoteText, parseNetvieExportText } from "../parsers";
import { buildAutoPurchaseOrderPlan } from "../purchase-orders";
import {
  buildRealMasResidentList,
  isPlaceholderRoster,
  mergeWithRealMasResidents,
  REAL_MAS_RESIDENTS,
} from "../residents-seed";
import type { TreatmentRecord, TreatmentView } from "../types";
import { extractTextFromXlsxBuffer } from "../xlsx-reader";

function makeTreatment(overrides: Partial<TreatmentRecord> = {}): TreatmentRecord {
  return {
    id: "t-1",
    residentId: "r-1",
    residentName: "Mme Test",
    unitName: "Unité A",
    medicationName: "Solution Test",
    cipCode: "3400930000001",
    bottleVolumeValue: 15,
    bottleVolumeUnit: "cl",
    bottleVolumeMl: 150,
    dosePerAdminValue: 5,
    dosePerAdminUnit: "ml",
    dosePerAdminMl: 5,
    adminsPerDay: 3,
    dailyDoseMl: 15,
    maxBottleDurationDays: null,
    prescriptionStartDate: "2026-11-01",
    prescriptionEndDate: null,
    pharmacyLeadDays: 3,
    safetyMarginDays: 4,
    sealedBottles: 1,
    openedBottleRemainingMl: 150,
    openedBottleStartedAt: "2026-12-01",
    lastReconciledAt: "2026-12-01",
    lotExpiryDate: null,
    source: "netvie",
    netvieExternalId: null,
    notes: null,
    updatedAt: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

describe("Volume conversions (ml / cl)", () => {
  it("converts cl to ml accurately", () => {
    expect(toMl(15, "cl")).toBe(150);
    expect(toMl(1.5, "cl")).toBe(15);
    expect(toMl(40, "ml")).toBe(40);
  });
});

describe("Treatment duration and reorder forecast", () => {
  it("computes exact bottle duration and reorder date without opening limit", () => {
    const trt = makeTreatment();
    const forecast = calculateTreatmentForecast(trt, "2026-12-01");

    expect(forecast.consumptionDaysPerBottle).toBe(10);
    expect(forecast.effectiveDaysPerBottle).toBe(10);
    // 150ml open (10d) + 1 sealed bottle (10d) = 20 days
    expect(forecast.totalRemainingDays).toBe(20);
    expect(forecast.stockoutDate).toBe("2026-12-21");
    // Buffer = 3 + 4 = 7 days => reorder date 2026-12-14
    expect(forecast.reorderDate).toBe("2026-12-14");
    expect(forecast.alertLevel).toBe("ok");
  });

  it("caps bottle duration by maxBottleDurationDays and tracks discarded ml", () => {
    // 25 cl = 250 ml bottle, 15 ml/day => 16.7 days by volume, capped at 14 days
    const trt = makeTreatment({
      bottleVolumeValue: 25,
      bottleVolumeUnit: "cl",
      bottleVolumeMl: 250,
      dailyDoseMl: 15,
      maxBottleDurationDays: 14,
      sealedBottles: 1,
      openedBottleRemainingMl: 250,
      openedBottleStartedAt: "2026-12-01",
    });

    const forecast = calculateTreatmentForecast(trt, "2026-12-01");
    expect(forecast.effectiveDaysPerBottle).toBe(14);
    expect(forecast.discardedMlPerBottle).toBe(40);
    expect(forecast.limitingFactor).toBe("ouverture");
    expect(forecast.totalRemainingDays).toBe(28);
  });

  it("flags critical alert when within pharmacy lead + safety buffer", () => {
    const trt = makeTreatment({
      sealedBottles: 0,
      openedBottleRemainingMl: 60, // 4 days left
      dailyDoseMl: 15,
      pharmacyLeadDays: 3,
      safetyMarginDays: 4,
    });
    const forecast = calculateTreatmentForecast(trt, "2026-12-01");
    expect(forecast.totalRemainingDays).toBe(4);
    expect(forecast.daysUntilReorder).toBe(-3);
    expect(forecast.alertLevel).toBe("critique");
  });
});

describe("Zero-touch daily stock reconciliation", () => {
  it("automatically deducts daily doses and opens next sealed bottle", () => {
    const trt = makeTreatment({
      bottleVolumeMl: 100,
      dailyDoseMl: 15,
      sealedBottles: 2,
      openedBottleRemainingMl: 100,
      openedBottleStartedAt: "2026-12-01",
      lastReconciledAt: "2026-12-01",
    });

    // Advance 7 days (105 ml consumed -> finishes bottle 1 and uses 5 ml of bottle 2)
    const state = reconcileStockToDate(trt, "2026-12-08");
    expect(state.sealedBottles).toBe(1);
    expect(state.openedBottleRemainingMl).toBe(95);
    expect(state.openedBottleStartedAt).toBe("2026-12-08");
    expect(state.bottlesOpenedDuringPeriod).toBe(1);
  });

  it("discards expired opened bottle when maxBottleDurationDays is reached", () => {
    const trt = makeTreatment({
      bottleVolumeMl: 200,
      dailyDoseMl: 10,
      maxBottleDurationDays: 10,
      sealedBottles: 1,
      openedBottleRemainingMl: 200,
      openedBottleStartedAt: "2026-12-01",
      lastReconciledAt: "2026-12-01",
    });

    // Bottle opened on Dec 1 (200 ml left at end of Dec 1).
    // Over Dec 2..Dec 10 (9 days), 90 ml are consumed leaving 110 ml.
    // On Dec 11 (age = 10 days >= 10), the remaining 110 ml are discarded and bottle 2 opens.
    const state = reconcileStockToDate(trt, "2026-12-11");
    expect(state.discardedMlDuringPeriod).toBe(110);
    expect(state.sealedBottles).toBe(0);
    expect(state.openedBottleRemainingMl).toBe(190);
    expect(state.openedBottleStartedAt).toBe("2026-12-11");
  });
});

describe("Pharmacy BL & NETVie parsers", () => {
  it("parses French pharmacy delivery note text with ml and cl bottles", () => {
    const text = `
      BON DE LIVRAISON PHARMACIE CENTRALE
      Référence : BL-2026-991
      Date de livraison : 02/12/2026
      Mme Jeanne Moreau | Dépakine 200 mg/ml | 3400930294512 | 40 ml | Qté: 3 flacons | LOT-A12 | EXP 31/12/2027
      M. Lucas Petit | Risperdal 1 mg/ml | 3400934912345 | 10 cl | Qté: 2 flacons | LOT-B07 | EXP 2027-08-15
    `;

    const parsed = parseDeliveryNoteText(text, "bl-test.pdf");
    expect(parsed.reference).toBe("BL-2026-991");
    expect(parsed.deliveryDate).toBe("2026-12-02");
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0].bottlesDelivered).toBe(3);
    expect(parsed.items[0].bottleVolumeMl).toBe(40);
    expect(parsed.items[1].bottleVolumeUnit).toBe("cl");
    expect(parsed.items[1].bottleVolumeMl).toBe(100);
  });

  it("parses NETVie prescription export lines even with wrapped PDF lines", () => {
    const text = `
      EXPORT PRESCRIPTIONS NETVIE
      Mme Claire Dubois | Tercian 40 mg/ml Solution buvable | 3400931048219 | Flacon: 30 ml | Posologie: 1.5 ml x 2/
      jour | Durée flacon: 30 jours
      M. Théo Bernard | Forlax 10g Solution | Flacon: 25 cl | Posologie: 1.5 cl x 1/
      jour | Durée flacon: 14 jours
    `;

    const treatments = parseNetvieExportText(text);
    expect(treatments).toHaveLength(2);
    expect(treatments[0].residentName).toBe("Mme Claire Dubois");
    expect(treatments[0].dosePerAdminValue).toBe(1.5);
    expect(treatments[0].adminsPerDay).toBe(2);
    expect(treatments[0].maxBottleDurationDays).toBe(30);
    expect(treatments[1].bottleVolumeUnit).toBe("cl");
    expect(treatments[1].bottleVolumeValue).toBe(25);
  });

  it("ignores section headers containing flacons when parsing delivery notes", () => {
    const text = `
      BON DE LIVRAISON PHARMACIE
      Référence : BL-2026-500
      Détail des flacons livrés :
      Mme Jeanne Moreau | Dépakine 200 mg/ml | 3400930294512 | 40 ml | Qté: 3 flacons |
      LOT-26D44 | EXP 2027-12-02
    `;
    const parsed = parseDeliveryNoteText(text, "bl.pdf");
    expect(parsed.reference).toBe("BL-2026-500");
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].lotNumber).toBe("26D44");
    expect(parsed.items[0].lotExpiryDate).toBe("2027-12-02");
  });

  it("parses NETSoins tablets, protections, and compresses exports", () => {
    const text = `
      EXPORT NETSOINS
      Résident C — Pavillon B | Lévothyrox 75 ug comprimés | Boîte: 30 comprimés | Posologie: 1 comprimé x 1/jour
      Dotation Unité | Changes complets adultes | Paquet: 24 protections | Besoin: 1 protection x 4/jour
      Dotation Unité | Compresses stériles 10x10 | Boîte: 50 compresses | Besoin: 2 compresses x 1/jour
    `;
    const parsed = parseNetvieExportText(text);
    expect(parsed).toHaveLength(3);
    expect(parsed[0].category).toBe("comprime");
    expect(parsed[0].bottleVolumeUnit).toBe("unite");
    expect(parsed[0].bottleVolumeValue).toBe(30);
    expect(parsed[1].category).toBe("protection");
    expect(parsed[1].containerLabel).toBe("paquet");
    expect(parsed[1].adminsPerDay).toBe(4);
    expect(parsed[2].category).toBe("pansement");
    expect(parsed[2].bottleVolumeValue).toBe(50);
  });
});

describe("MAS solid medicines & consumables duration calculations", () => {
  it("calculates protection pack duration and reorder forecast", () => {
    // Pack of 24 protections, 4 per day => 6 days per pack
    const trt = makeTreatment({
      category: "protection",
      containerLabel: "paquet",
      bottleVolumeValue: 24,
      bottleVolumeUnit: "unite",
      bottleVolumeMl: 24,
      dosePerAdminValue: 1,
      dosePerAdminUnit: "unite",
      dosePerAdminMl: 1,
      adminsPerDay: 4,
      dailyDoseMl: 4,
      maxBottleDurationDays: null,
      sealedBottles: 1,
      openedBottleRemainingMl: 16, // 4 days left
      pharmacyLeadDays: 3,
      safetyMarginDays: 4,
    });

    const forecast = calculateTreatmentForecast(trt, "2026-12-01");
    expect(forecast.effectiveDaysPerBottle).toBe(6);
    expect(forecast.totalRemainingDays).toBe(10); // 4d open + 6d sealed
    expect(forecast.stockoutDate).toBe("2026-12-11");
    expect(forecast.reorderDate).toBe("2026-12-04");
    expect(forecast.recommendedOrderBottles).toBe(5); // 30d / 6d per pack = 5 packs
  });
});

describe("Automatic purchase order anticipation", () => {
  it("generates an anticipated purchase order and avoids duplicate orders", () => {
    const rec = makeTreatment({
      id: "t-urgent",
      sealedBottles: 0,
      openedBottleRemainingMl: 45, // 3 days left
      dailyDoseMl: 15,
      pharmacyLeadDays: 3,
      safetyMarginDays: 4,
    });
    const view: TreatmentView = {
      ...rec,
      forecast: calculateTreatmentForecast(rec, "2026-12-01"),
    };

    const order = buildAutoPurchaseOrderPlan({
      treatments: [view],
      existingOrders: [],
      pharmacyName: "Pharmacie Test",
      autoOrderLeadTriggerDays: 5,
      createdByUid: "uid-1",
      now: new Date("2026-12-01T10:00:00Z"),
    });

    expect(order).not.toBeNull();
    expect(order!.reference).toBe("CMD-20261201-001");
    expect(order!.urgency).toBe("urgent");
    expect(order!.items).toHaveLength(1);
    expect(order!.totalBottles).toBe(3);

    // Calling again while order is still open must NOT create a duplicate
    const duplicate = buildAutoPurchaseOrderPlan({
      treatments: [view],
      existingOrders: [{ id: "po-1", ...order! }],
      pharmacyName: "Pharmacie Test",
      autoOrderLeadTriggerDays: 5,
      createdByUid: "uid-1",
    });
    expect(duplicate).toBeNull();
  });
});

describe("MAS 3-unit real resident roster", () => {
  it("contains real residents for Unité 1, Unité 2, Unité 3 plus Stock général MAS", () => {
    const u1 = REAL_MAS_RESIDENTS.filter((r) => r.unitName === "Unité 1");
    const u2 = REAL_MAS_RESIDENTS.filter((r) => r.unitName === "Unité 2");
    const u3 = REAL_MAS_RESIDENTS.filter((r) => r.unitName === "Unité 3");
    const gen = REAL_MAS_RESIDENTS.filter((r) => r.unitName === "Stock général");

    expect(u1).toHaveLength(15);
    expect(u2).toHaveLength(14);
    expect(u3).toHaveLength(16);
    expect(gen).toHaveLength(1);

    const built = buildRealMasResidentList("2026-12-03T10:00:00.000Z");
    expect(isPlaceholderRoster(built)).toBe(false);
    expect(
      isPlaceholderRoster([
        {
          id: "res-u1-01",
          fullName: "Résident 1.01",
          unitName: "Unité 1",
          netvieId: "NS-1.01",
          createdAt: "2026-12-03T10:00:00.000Z",
        },
      ])
    ).toBe(true);

    // Fallback roster always populates all 3 units even with empty/placeholder input
    const mergedFromEmpty = mergeWithRealMasResidents([]);
    expect(
      mergedFromEmpty.filter((r) => r.unitName === "Unité 1")
    ).toHaveLength(15);
    expect(
      mergedFromEmpty.filter((r) => r.unitName === "Unité 2")
    ).toHaveLength(14);
    expect(
      mergedFromEmpty.filter((r) => r.unitName === "Unité 3")
    ).toHaveLength(16);
  });
});

describe("PRN / Si besoin separate stock", () => {
  it("does not deduct daily doses automatically for si_besoin stock and computes remaining doses", () => {
    const prn = makeTreatment({
      stockMode: "si_besoin",
      category: "comprime",
      containerLabel: "boite",
      bottleVolumeValue: 16,
      bottleVolumeUnit: "unite",
      bottleVolumeMl: 16,
      dosePerAdminValue: 1,
      dosePerAdminUnit: "unite",
      dosePerAdminMl: 1,
      adminsPerDay: 1,
      dailyDoseMl: 1,
      sealedBottles: 0,
      openedBottleRemainingMl: 10,
      openedBottleStartedAt: "2026-12-01",
      lastReconciledAt: "2026-12-01",
    });

    const reconciled = reconcileStockToDate(prn, "2026-12-10");
    expect(reconciled.openedBottleRemainingMl).toBe(10);
    expect(reconciled.sealedBottles).toBe(0);

    const forecast = calculateTreatmentForecast(prn, "2026-12-10");
    expect(forecast.remainingDoses).toBe(10);
    expect(forecast.alertLevel).toBe("ok");

    // Low PRN (<= 25% left with 0 sealed) flags a_commander
    const lowPrn = { ...prn, openedBottleRemainingMl: 3 };
    const lowForecast = calculateTreatmentForecast(lowPrn, "2026-12-10");
    expect(lowForecast.alertLevel).toBe("a_commander");
    expect(lowForecast.recommendedOrderBottles).toBe(1);
  });
});

describe("Excel (.xlsx) workbook reader & per-resident prescription import", () => {
  it("extracts sparse .xlsx cells with sharedStrings and parses per-resident prescriptions incl. Si besoin", async () => {
    const shared = [
      "Médicament",
      "Contenance",
      "Matin",
      "Soir",
      "Mode",
      "Stock",
      "Dépakine 200 mg/ml",
      "40 ml",
      "si besoin",
      "Doliprane 1000 mg",
      "8 comprimés",
    ];
    const sharedXml = `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${shared
      .map((s) => `<si><t>${s}</t></si>`)
      .join("")}</sst>`;
    const sheetXml = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
      <row r="1">
        <c r="A1" t="s"><v>0</v></c>
        <c r="B1" t="s"><v>1</v></c>
        <c r="C1" t="s"><v>2</v></c>
        <c r="D1" t="s"><v>3</v></c>
        <c r="E1" t="s"><v>4</v></c>
        <c r="F1" t="s"><v>5</v></c>
      </row>
      <row r="2">
        <c r="A2" t="s"><v>6</v></c>
        <c r="B2" t="s"><v>7</v></c>
        <c r="C2"><v>2.5</v></c>
        <c r="D2"><v>2.5</v></c>
        <c r="F2"><v>2</v></c>
      </row>
      <row r="3">
        <c r="A3" t="s"><v>9</v></c>
        <c r="B3" t="s"><v>10</v></c>
        <c r="C3"><v>1</v></c>
        <c r="E3" t="s"><v>8</v></c>
        <c r="F3"><v>1</v></c>
      </row>
    </sheetData></worksheet>`;

    const zip = new JSZip();
    zip.file("xl/sharedStrings.xml", sharedXml);
    zip.file("xl/worksheets/sheet1.xml", sheetXml);
    const buf = await zip.generateAsync({ type: "uint8array" });

    const text = await extractTextFromXlsxBuffer(buf);
    const parsed = parseNetvieExportText(text, {
      targetResident: {
        fullName: "Résident Ch. 101",
        unitName: "Unité 1",
        netvieId: "Ch 101",
      },
      fileName: "prescription_ch101.xlsx",
    });

    expect(parsed).toHaveLength(2);
    expect(parsed[0].residentName).toBe("Résident Ch. 101");
    expect(parsed[0].unitName).toBe("Unité 1");
    expect(parsed[0].medicationName).toBe("Dépakine 200 mg/ml");
    expect(parsed[0].adminsPerDay).toBe(5);
    expect(parsed[0].sealedBottles).toBe(2);
    expect(parsed[0].stockMode).toBe("regulier");

    expect(parsed[1].residentName).toBe("Résident Ch. 101");
    expect(parsed[1].medicationName).toBe("Doliprane 1000 mg");
    expect(parsed[1].stockMode).toBe("si_besoin");
    expect(parsed[1].bottleVolumeValue).toBe(8);
  });

  it("infers anonymized resident from filename when importing single-resident text/PDF", () => {
    const raw = `
      ORDONNANCE NETSOINS
      Risperdal 1 mg/ml | Flacon: 6 cl | Posologie: 1 ml x 2/jour | Durée: 90j
      Kardégic 75 mg | Boîte: 30 comprimés | Posologie: 1 comprimé x 1/jour
    `;
    const parsed = parseNetvieExportText(raw, {
      fileName: "ordonnance_Resident_Ch_101.pdf",
    });
    expect(parsed).toHaveLength(2);
    expect(parsed[0].residentName).toBe("Résident Ch. 101");
    expect(parsed[0].unitName).toBe("Unité 1");
    expect(parsed[1].residentName).toBe("Résident Ch. 101");
  });

  it("parses header-mapped .xlsx pharmacy delivery notes", () => {
    const raw = [
      "Résident;Produit;CIP;Contenance;Quantité;Lot;Péremption",
      "Résident Ch. 101;Dépakine 200 mg/ml;3400930293003;40 ml;3;LOT99;2027-06-30",
    ].join("\n");
    const parsed = parseDeliveryNoteText(raw, "bl_pharmacie.xlsx");
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].residentName).toBe("Résident Ch. 101");
    expect(parsed.items[0].bottlesDelivered).toBe(3);
    expect(parsed.items[0].lotNumber).toBe("LOT99");
    expect(parsed.items[0].lotExpiryDate).toBe("2027-06-30");
  });
});
