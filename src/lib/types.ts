export type VolumeUnit = "ml" | "cl" | "unite";

export type ProductCategory =
  | "liquide"
  | "comprime"
  | "protection"
  | "pansement"
  | "consommable";

export type ContainerLabel = "flacon" | "boite" | "paquet" | "carton";

export type StockMode = "regulier" | "si_besoin";

export type AlertLevel =
  | "rupture"
  | "critique"
  | "a_commander"
  | "peremption_proche"
  | "ok"
  | "termine";

export type MemberRole = "admin" | "soignant";

export interface UserProfile {
  email: string;
  displayName: string;
  establishmentId: string | null;
  createdAt: string;
}

export interface EstablishmentMember {
  uid: string;
  email: string;
  displayName: string;
  role: MemberRole;
  addedAt: string;
}

export interface EstablishmentSettings {
  id: string;
  name: string;
  ownerUid: string;
  netvieUrl: string; // URL portail NETSoins
  pharmacyName: string;
  defaultPharmacyLeadDays: number;
  defaultSafetyMarginDays: number;
  autoOrderLeadTriggerDays: number;
  lastNetvieSyncAt: string | null;
  createdAt: string;
}

export interface Resident {
  id: string;
  fullName: string;
  unitName: string;
  netvieId: string | null;
  createdAt: string;
}

export interface TreatmentRecord {
  id: string;
  residentId: string;
  residentName: string;
  unitName: string;
  medicationName: string;
  cipCode: string | null;
  category?: ProductCategory;
  containerLabel?: ContainerLabel;
  stockMode?: StockMode;
  bottleVolumeValue: number;
  bottleVolumeUnit: VolumeUnit;
  bottleVolumeMl: number; // Base quantity: ml for liquids, count for discrete units
  dosePerAdminValue: number;
  dosePerAdminUnit: VolumeUnit;
  dosePerAdminMl: number; // Base dose: ml for liquids, count for discrete units
  adminsPerDay: number;
  dailyDoseMl: number; // Base daily consumption (ml/day or units/day)
  maxBottleDurationDays: number | null;
  prescriptionStartDate: string; // YYYY-MM-DD
  prescriptionEndDate: string | null; // YYYY-MM-DD
  pharmacyLeadDays: number;
  safetyMarginDays: number;
  sealedBottles: number;
  openedBottleRemainingMl: number;
  openedBottleStartedAt: string | null; // YYYY-MM-DD
  lastReconciledAt: string; // YYYY-MM-DD
  lotExpiryDate: string | null; // YYYY-MM-DD
  source: "netsoins" | "netvie" | "pdf_import" | "manual";
  netvieExternalId: string | null;
  notes: string | null;
  updatedAt: string;
}

export interface TreatmentForecast {
  consumptionDaysPerBottle: number;
  effectiveDaysPerBottle: number;
  usableMlPerBottle: number;
  discardedMlPerBottle: number;
  openedBottleDaysLeft: number;
  openedBottleExpiresOn: string | null;
  sealedBottlesDays: number;
  totalRemainingDays: number;
  totalRemainingMl: number;
  totalEffectiveBottles: number;
  remainingDoses: number;
  stockoutDate: string; // YYYY-MM-DD
  reorderDate: string; // YYYY-MM-DD
  daysUntilReorder: number;
  recommendedOrderBottles: number;
  alertLevel: AlertLevel;
  alertMessage: string;
  limitingFactor: "volume" | "ouverture" | "fin_prescription";
}

export interface TreatmentView extends TreatmentRecord {
  forecast: TreatmentForecast;
}

export interface UpsertTreatmentInput {
  residentName: string;
  unitName?: string;
  netvieResidentId?: string | null;
  netvieExternalId?: string | null;
  medicationName: string;
  cipCode?: string | null;
  category?: ProductCategory;
  containerLabel?: ContainerLabel;
  stockMode?: StockMode;
  bottleVolumeValue: number;
  bottleVolumeUnit: VolumeUnit;
  dosePerAdminValue: number;
  dosePerAdminUnit: VolumeUnit;
  adminsPerDay: number;
  maxBottleDurationDays?: number | null;
  prescriptionStartDate?: string;
  prescriptionEndDate?: string | null;
  pharmacyLeadDays?: number;
  safetyMarginDays?: number;
  sealedBottles?: number;
  openedBottleRemainingMl?: number;
  openedBottleStartedAt?: string | null;
  lotExpiryDate?: string | null;
  source?: TreatmentRecord["source"];
  notes?: string | null;
}

export interface DeliveryNoteItem {
  medicationName: string;
  cipCode: string | null;
  residentName: string | null;
  bottleVolumeValue: number;
  bottleVolumeUnit: VolumeUnit;
  bottleVolumeMl: number;
  bottlesDelivered: number;
  lotNumber: string | null;
  lotExpiryDate: string | null;
  matchedTreatmentId: string | null;
  matchStatus: "matched" | "created_draft" | "unmatched";
}

export interface DeliveryNoteRecord {
  id: string;
  reference: string;
  pharmacyName: string;
  deliveryDate: string;
  fileName: string | null;
  items: DeliveryNoteItem[];
  matchedCount: number;
  status: "processed" | "partial" | "error";
  createdAt: string;
  createdByUid: string;
}

export type PurchaseOrderStatus =
  | "auto_generated"
  | "sent"
  | "received"
  | "cancelled";

export interface PurchaseOrderItem {
  treatmentId: string;
  residentName: string;
  unitName: string;
  medicationName: string;
  cipCode: string | null;
  containerLabel?: ContainerLabel;
  bottleVolumeValue: number;
  bottleVolumeUnit: VolumeUnit;
  bottlesToOrder: number;
  estimatedStockoutDate: string;
  reorderDeadlineDate: string;
  currentRemainingDays: number;
}

export interface PurchaseOrderRecord {
  id: string;
  reference: string;
  pharmacyName: string;
  status: PurchaseOrderStatus;
  urgency: "urgent" | "anticipation";
  triggerReason: string;
  items: PurchaseOrderItem[];
  totalBottles: number;
  generatedAt: string;
  sentAt: string | null;
  receivedAt: string | null;
  createdByUid: string;
}

export interface AutomationLog {
  id: string;
  eventType:
    | "netvie_sync"
    | "delivery_note_ingest"
    | "prescription_ingest"
    | "auto_deduction"
    | "auto_order"
    | "alert_triggered";
  status: "success" | "warning" | "error";
  title: string;
  details: string;
  createdAt: string;
  createdByUid: string;
}
