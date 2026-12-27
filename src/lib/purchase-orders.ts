import { formatFrDate, todayIsoDate } from "./calculator";
import { formatContainerPlural, formatUnitShort, resolveCategory } from "./categories";
import type {
  PurchaseOrderItem,
  PurchaseOrderRecord,
  TreatmentView,
} from "./types";

export interface AutoOrderDraft {
  reference: string;
  pharmacyName: string;
  status: "auto_generated";
  urgency: "urgent" | "anticipation";
  triggerReason: string;
  items: PurchaseOrderItem[];
  totalBottles: number;
  generatedAt: string;
  sentAt: null;
  receivedAt: null;
  createdByUid: string;
}

/**
 * Inspects all treatments and automatically prepares a pharmacy Purchase Order
 * whenever one or more treatments fall within the anticipation trigger window
 * and are not already covered by an active open purchase order.
 */
export function buildAutoPurchaseOrderPlan(params: {
  treatments: TreatmentView[];
  existingOrders: PurchaseOrderRecord[];
  pharmacyName: string;
  autoOrderLeadTriggerDays: number;
  createdByUid: string;
  now?: Date;
}): AutoOrderDraft | null {
  const {
    treatments,
    existingOrders,
    pharmacyName,
    autoOrderLeadTriggerDays,
    createdByUid,
    now = new Date(),
  } = params;

  // Treatments already covered by a pending or sent order do not generate duplicate orders
  const coveredTreatmentIds = new Set<string>();
  for (const order of existingOrders) {
    if (order.status === "auto_generated" || order.status === "sent") {
      for (const item of order.items) {
        coveredTreatmentIds.add(item.treatmentId);
      }
    }
  }

  const candidates = treatments.filter((t) => {
    if (coveredTreatmentIds.has(t.id)) return false;
    if (t.forecast.alertLevel === "termine") return false;
    if (t.forecast.recommendedOrderBottles <= 0) return false;

    const isAlertStatus =
      t.forecast.alertLevel === "rupture" ||
      t.forecast.alertLevel === "critique" ||
      t.forecast.alertLevel === "a_commander";

    const withinAnticipation =
      t.stockMode !== "si_besoin" &&
      t.forecast.daysUntilReorder <= autoOrderLeadTriggerDays;

    return isAlertStatus || withinAnticipation;
  });

  if (candidates.length === 0) return null;

  const items: PurchaseOrderItem[] = candidates
    .sort((a, b) => a.forecast.totalRemainingDays - b.forecast.totalRemainingDays)
    .map((t) => {
      const catMeta = resolveCategory(t.category, t.bottleVolumeUnit);
      return {
        treatmentId: t.id,
        residentName: t.residentName,
        unitName: t.unitName,
        medicationName: t.medicationName,
        cipCode: t.cipCode,
        containerLabel: t.containerLabel || catMeta.containerLabel,
        bottleVolumeValue: t.bottleVolumeValue,
        bottleVolumeUnit: t.bottleVolumeUnit,
        bottlesToOrder: Math.max(1, t.forecast.recommendedOrderBottles),
        estimatedStockoutDate: t.forecast.stockoutDate,
        reorderDeadlineDate: t.forecast.reorderDate,
        currentRemainingDays: Number(t.forecast.totalRemainingDays.toFixed(1)),
      };
    });

  const hasUrgent = candidates.some(
    (t) =>
      t.forecast.alertLevel === "rupture" ||
      t.forecast.alertLevel === "critique"
  );

  const totalBottles = items.reduce((sum, i) => sum + i.bottlesToOrder, 0);
  const dateCompact = todayIsoDate(now).replace(/-/g, "");
  const seq = String(existingOrders.length + 1).padStart(3, "0");

  return {
    reference: `CMD-${dateCompact}-${seq}`,
    pharmacyName: pharmacyName || "Pharmacie d'officine partenaire",
    status: "auto_generated",
    urgency: hasUrgent ? "urgent" : "anticipation",
    triggerReason: hasUrgent
      ? `Anticipation rupture critique : ${items.length} traitement(s) sous le seuil de sécurité`
      : `Anticipation automatique à J-${autoOrderLeadTriggerDays} avant date limite de recommande`,
    items,
    totalBottles,
    generatedAt: now.toISOString(),
    sentAt: null,
    receivedAt: null,
    createdByUid,
  };
}

/**
 * Generates and downloads a formatted Pharmacy Purchase Order PDF directly in the browser.
 */
export async function downloadPurchaseOrderPdf(
  order: PurchaseOrderRecord,
  establishmentName: string
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("BON DE COMMANDE PHARMACIE", 18, 22);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(`Établissement : ${establishmentName}`, 18, 32);
  doc.text(`Destinataire : ${order.pharmacyName}`, 18, 38);
  doc.text(`Référence commande : ${order.reference}`, 18, 44);
  doc.text(
    `Généré automatiquement le : ${formatFrDate(order.generatedAt.slice(0, 10))}`,
    18,
    50
  );
  doc.text(
    `Priorité : ${order.urgency === "urgent" ? "URGENTE (rupture imminente)" : "ANTICIPATION"}`,
    18,
    56
  );

  doc.setDrawColor(148, 163, 184);
  doc.line(18, 62, 192, 62);

  let y = 70;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Résident / Unité", 18, y);
  doc.text("Produit / Traitement (CIP)", 68, y);
  doc.text("Condit.", 132, y);
  doc.text("Qté", 154, y);
  doc.text("Rupture prév.", 168, y);
  y += 4;
  doc.line(18, y, 192, y);
  y += 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);

  for (const item of order.items) {
    if (y > 268) {
      doc.addPage();
      y = 22;
    }
    const unitLabel = formatUnitShort(item.bottleVolumeValue, item.bottleVolumeUnit);
    const contWord = formatContainerPlural(
      item.bottlesToOrder,
      undefined,
      item.containerLabel
    );
    doc.text(`${item.residentName}`, 18, y, { maxWidth: 46 });
    doc.text(
      `${item.medicationName}${item.cipCode ? ` [${item.cipCode}]` : ""}`,
      68,
      y,
      { maxWidth: 60 }
    );
    doc.text(unitLabel, 132, y);
    doc.setFont("helvetica", "bold");
    doc.text(`${item.bottlesToOrder} ${contWord}`, 154, y);
    doc.setFont("helvetica", "normal");
    doc.text(formatFrDate(item.estimatedStockoutDate), 168, y);
    y += 12;
  }

  y += 4;
  doc.line(18, y, 192, y);
  y += 8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text(
    `Total à commander : ${order.totalBottles} unité(s) de conditionnement (${order.items.length} ligne(s))`,
    18,
    y
  );

  doc.save(`bon-de-commande-${order.reference}.pdf`);
}
