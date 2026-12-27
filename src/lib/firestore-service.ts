"use client";

import type { User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  calculateTreatmentForecast,
  reconcileStockToDate,
  todayIsoDate,
  toMl,
} from "./calculator";
import { resolveCategory } from "./categories";
import { db } from "./firebase-client";
import type { ParsedDeliveryNote } from "./parsers";
import { buildAutoPurchaseOrderPlan } from "./purchase-orders";
import {
  buildRealMasResidentList,
  isPlaceholderRoster,
} from "./residents-seed";
import type {
  AutomationLog,
  DeliveryNoteItem,
  DeliveryNoteRecord,
  EstablishmentMember,
  EstablishmentSettings,
  MemberRole,
  PurchaseOrderRecord,
  PurchaseOrderStatus,
  Resident,
  TreatmentRecord,
  TreatmentView,
  UpsertTreatmentInput,
  UserProfile,
} from "./types";

function newId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

export async function ensureUserAndEstablishment(
  user: User
): Promise<{ profile: UserProfile; establishmentId: string }> {
  const nowIso = new Date().toISOString();
  const userRef = doc(db, "users", user.uid);
  const userSnap = await getDoc(userRef);

  const email = user.email || `${user.uid}@glacis-pharma.local`;
  const displayName = (user.displayName || email.split("@")[0] || "Utilisateur").slice(
    0,
    120
  );

  if (userSnap.exists()) {
    const data = userSnap.data() as UserProfile;
    if (data.establishmentId) {
      const estSnap = await getDoc(doc(db, "establishments", data.establishmentId));
      if (estSnap.exists()) {
        return { profile: data, establishmentId: data.establishmentId };
      }
    }
  }

  const estId = `est-${user.uid.slice(0, 10)}`;
  const batch = writeBatch(db);

  const userDoc: UserProfile = {
    email,
    displayName,
    establishmentId: estId,
    createdAt: userSnap.exists()
      ? String(userSnap.data().createdAt || nowIso)
      : nowIso,
  };
  batch.set(userRef, userDoc);

  const estRef = doc(db, "establishments", estId);
  batch.set(estRef, {
    name: "MAS — 3 Unités",
    ownerUid: user.uid,
    netvieUrl: "",
    pharmacyName: "Pharmacie de l'établissement",
    defaultPharmacyLeadDays: 3,
    defaultSafetyMarginDays: 4,
    autoOrderLeadTriggerDays: 5,
    lastNetvieSyncAt: null,
    createdAt: nowIso,
  });

  const memberRef = doc(db, "establishments", estId, "members", user.uid);
  batch.set(memberRef, {
    uid: user.uid,
    email,
    displayName,
    role: "admin",
    addedAt: nowIso,
  });

  await batch.commit();
  await seedInitialEstablishmentData(estId, user.uid);

  return { profile: userDoc, establishmentId: estId };
}

async function seedInitialEstablishmentData(
  estId: string,
  uid: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);

  const realResidents = buildRealMasResidentList(nowIso);
  for (const r of realResidents) {
    batch.set(doc(db, "establishments", estId, "residents", r.id), {
      fullName: r.fullName,
      unitName: r.unitName,
      netvieId: r.netvieId,
      createdAt: r.createdAt,
    });
  }

  batch.set(doc(db, "establishments", estId, "automationLogs", newId("log")), {
    eventType: "prescription_ingest",
    status: "success",
    title: "Fiches résidents des 3 unités initialisées",
    details: `${realResidents.length - 1} fiches résidents (Unités 1 à 3) et le Stock général MAS ont été créés sans données fictives.`,
    createdAt: nowIso,
    createdByUid: uid,
  });

  await batch.commit();
}

export function subscribeEstablishmentData(
  estId: string,
  callbacks: {
    onSettings: (s: EstablishmentSettings) => void;
    onResidents: (r: Resident[]) => void;
    onTreatments: (t: TreatmentView[]) => void;
    onDeliveryNotes: (d: DeliveryNoteRecord[]) => void;
    onPurchaseOrders: (p: PurchaseOrderRecord[]) => void;
    onLogs: (l: AutomationLog[]) => void;
    onMembers: (m: EstablishmentMember[]) => void;
    onError: (msg: string) => void;
  }
): () => void {
  const unsubs: Array<() => void> = [];

  unsubs.push(
    onSnapshot(
      doc(db, "establishments", estId),
      (snap) => {
        if (snap.exists()) {
          callbacks.onSettings({
            id: snap.id,
            ...(snap.data() as Omit<EstablishmentSettings, "id">),
          });
        }
      },
      (err) => callbacks.onError(err.message)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, "establishments", estId, "residents"),
        orderBy("fullName", "asc")
      ),
      (snap) => {
        callbacks.onResidents(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Resident, "id">),
          }))
        );
      },
      (err) => callbacks.onError(err.message)
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, "establishments", estId, "treatments"),
      (snap) => {
        const today = todayIsoDate();
        const views: TreatmentView[] = snap.docs.map((d) => {
          const rec: TreatmentRecord = {
            id: d.id,
            ...(d.data() as Omit<TreatmentRecord, "id">),
          };
          return {
            ...rec,
            forecast: calculateTreatmentForecast(rec, today),
          };
        });
        callbacks.onTreatments(views);
      },
      (err) => callbacks.onError(err.message)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, "establishments", estId, "deliveryNotes"),
        orderBy("createdAt", "desc")
      ),
      (snap) => {
        callbacks.onDeliveryNotes(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DeliveryNoteRecord, "id">),
          }))
        );
      },
      (err) => callbacks.onError(err.message)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, "establishments", estId, "purchaseOrders"),
        orderBy("generatedAt", "desc")
      ),
      (snap) => {
        callbacks.onPurchaseOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PurchaseOrderRecord, "id">),
          }))
        );
      },
      (err) => callbacks.onError(err.message)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, "establishments", estId, "automationLogs"),
        orderBy("createdAt", "desc")
      ),
      (snap) => {
        callbacks.onLogs(
          snap.docs.slice(0, 40).map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AutomationLog, "id">),
          }))
        );
      },
      (err) => callbacks.onError(err.message)
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, "establishments", estId, "members"),
      (snap) => {
        callbacks.onMembers(
          snap.docs.map((d) => d.data() as EstablishmentMember)
        );
      },
      (err) => callbacks.onError(err.message)
    )
  );

  return () => unsubs.forEach((u) => u());
}

/**
 * Reconciles elapsed daily doses in Firestore without human intervention.
 */
export async function reconcileTreatmentsInFirestore(
  estId: string,
  treatments: TreatmentView[],
  uid: string
): Promise<number> {
  const today = todayIsoDate();
  const stale = treatments.filter((t) => t.lastReconciledAt < today);
  if (stale.length === 0) return 0;

  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);

  for (const t of stale) {
    const rec = reconcileStockToDate(t, today);
    const { id, forecast, ...rest } = t;
    void forecast;
    batch.set(doc(db, "establishments", estId, "treatments", id), {
      ...rest,
      sealedBottles: rec.sealedBottles,
      openedBottleRemainingMl: rec.openedBottleRemainingMl,
      openedBottleStartedAt: rec.openedBottleStartedAt,
      lastReconciledAt: rec.lastReconciledAt,
      updatedAt: nowIso,
    });
  }

  batch.set(
    doc(db, "establishments", estId, "automationLogs", newId("log")),
    {
      eventType: "auto_deduction",
      status: "success",
      title: "Déduction journalière automatique",
      details: `${stale.length} traitement(s) mis à jour automatiquement jusqu'au ${today}.`,
      createdAt: nowIso,
      createdByUid: uid,
    }
  );

  await batch.commit();
  return stale.length;
}

/**
 * Automatically creates an anticipated pharmacy purchase order in Firestore whenever
 * treatments approach stockout and aren't covered by an open order.
 */
export async function ensureAutoPurchaseOrderInFirestore(params: {
  estId: string;
  treatments: TreatmentView[];
  existingOrders: PurchaseOrderRecord[];
  settings: EstablishmentSettings;
  uid: string;
}): Promise<PurchaseOrderRecord | null> {
  const { estId, treatments, existingOrders, settings, uid } = params;
  const draft = buildAutoPurchaseOrderPlan({
    treatments,
    existingOrders,
    pharmacyName: settings.pharmacyName,
    autoOrderLeadTriggerDays: settings.autoOrderLeadTriggerDays,
    createdByUid: uid,
  });
  if (!draft) return null;

  const orderId = newId("po");
  const batch = writeBatch(db);
  batch.set(
    doc(db, "establishments", estId, "purchaseOrders", orderId),
    draft
  );
  batch.set(
    doc(db, "establishments", estId, "automationLogs", newId("log")),
    {
      eventType: "auto_order",
      status: draft.urgency === "urgent" ? "warning" : "success",
      title: `Bon de commande ${draft.reference} généré automatiquement`,
      details: `${draft.items.length} traitement(s) à commander (${draft.totalBottles} flacon(s)) — ${draft.triggerReason}.`,
      createdAt: new Date().toISOString(),
      createdByUid: uid,
    }
  );
  await batch.commit();

  return { id: orderId, ...draft };
}

export async function updatePurchaseOrderStatusInFirestore(
  estId: string,
  order: PurchaseOrderRecord,
  nextStatus: PurchaseOrderStatus,
  uid: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  const payload: {
    status: PurchaseOrderStatus;
    sentAt: string | null;
    receivedAt: string | null;
  } = {
    status: nextStatus,
    sentAt:
      nextStatus === "sent" ? order.sentAt || nowIso : order.sentAt,
    receivedAt:
      nextStatus === "received" ? nowIso : order.receivedAt,
  };

  await updateDoc(
    doc(db, "establishments", estId, "purchaseOrders", order.id),
    payload
  );

  await setDoc(doc(db, "establishments", estId, "automationLogs", newId("log")), {
    eventType: "auto_order",
    status: "success",
    title: `Commande ${order.reference} → ${nextStatus}`,
    details:
      nextStatus === "sent"
        ? `Bon de commande marqué comme envoyé à ${order.pharmacyName}.`
        : nextStatus === "received"
        ? "Commande réceptionnée."
        : "Commande annulée.",
    createdAt: nowIso,
    createdByUid: uid,
  });
}

export async function ingestDeliveryNoteInFirestore(params: {
  estId: string;
  parsed: ParsedDeliveryNote;
  fileName: string | null;
  currentTreatments: TreatmentView[];
  uid: string;
}): Promise<{ reference: string; matchedCount: number; totalItems: number }> {
  const { estId, parsed, fileName, currentTreatments, uid } = params;
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);

  const localMap = new Map(currentTreatments.map((t) => [t.id, { ...t }]));
  const resolvedItems: DeliveryNoteItem[] = [];
  let matchedCount = 0;

  for (const item of parsed.items) {
    const medLower = item.medicationName.toLowerCase();
    const medToken = medLower.split(/\s+/)[0];
    const resLower = item.residentName?.toLowerCase().trim() || null;

    let matchedTrt: TreatmentView | undefined;
    for (const candidate of localMap.values()) {
      const rowResident = candidate.residentName.toLowerCase();
      const rowMed = candidate.medicationName.toLowerCase();
      const residentMatches =
        !resLower ||
        rowResident.includes(resLower) ||
        resLower.includes(rowResident) ||
        resLower
          .split(/\s+/)
          .some((part) => part.length > 2 && rowResident.includes(part));

      const cipMatches = Boolean(
        item.cipCode && candidate.cipCode && item.cipCode === candidate.cipCode
      );
      const medMatches =
        rowMed.includes(medToken) ||
        medLower.includes(rowMed.split(/\s+/)[0]);

      if (residentMatches && (cipMatches || medMatches)) {
        matchedTrt = candidate;
        break;
      }
    }

    if (matchedTrt) {
      matchedTrt.sealedBottles += Math.max(0, item.bottlesDelivered);
      matchedTrt.lotExpiryDate = item.lotExpiryDate || matchedTrt.lotExpiryDate;
      matchedCount++;

      const { id, forecast, ...clean } = matchedTrt;
      void forecast;
      batch.set(doc(db, "establishments", estId, "treatments", id), {
        ...clean,
        updatedAt: nowIso,
      });

      resolvedItems.push({
        ...item,
        matchedTreatmentId: id,
        matchStatus: "matched",
      });
    } else {
      resolvedItems.push({
        ...item,
        matchedTreatmentId: null,
        matchStatus: "unmatched",
      });
    }
  }

  const status: DeliveryNoteRecord["status"] =
    matchedCount === resolvedItems.length && resolvedItems.length > 0
      ? "processed"
      : matchedCount > 0
      ? "partial"
      : "error";

  const noteId = newId("bl");
  batch.set(doc(db, "establishments", estId, "deliveryNotes", noteId), {
    reference: parsed.reference,
    pharmacyName: parsed.pharmacyName,
    deliveryDate: parsed.deliveryDate,
    fileName,
    items: resolvedItems,
    matchedCount,
    status,
    createdAt: nowIso,
    createdByUid: uid,
  });

  batch.set(
    doc(db, "establishments", estId, "automationLogs", newId("log")),
    {
      eventType: "delivery_note_ingest",
      status: status === "error" ? "warning" : "success",
      title: `BL ${parsed.reference} intégré (${matchedCount}/${resolvedItems.length})`,
      details: `${parsed.pharmacyName} — ${resolvedItems.reduce(
        (s, i) => s + i.bottlesDelivered,
        0
      )} flacon(s) traité(s).`,
      createdAt: nowIso,
      createdByUid: uid,
    }
  );

  await batch.commit();
  return {
    reference: parsed.reference,
    matchedCount,
    totalItems: resolvedItems.length,
  };
}

export async function upsertTreatmentsInFirestore(params: {
  estId: string;
  inputs: UpsertTreatmentInput[];
  currentResidents: Resident[];
  currentTreatments: TreatmentView[];
  settings: EstablishmentSettings;
  uid: string;
  logTitle?: string;
  overwriteStock?: boolean;
}): Promise<{ created: number; updated: number }> {
  const {
    estId,
    inputs,
    currentResidents,
    currentTreatments,
    settings,
    uid,
    logTitle,
    overwriteStock = false,
  } = params;
  const today = todayIsoDate();
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);

  const residentsCopy = [...currentResidents];
  const treatmentsCopy = [...currentTreatments];

  let created = 0;
  let updated = 0;

  for (const input of inputs) {
    const resNameLower = input.residentName.trim().toLowerCase();
    let resident =
      residentsCopy.find((r) => r.fullName.toLowerCase() === resNameLower) ||
      residentsCopy.find(
        (r) => input.netvieResidentId && r.netvieId === input.netvieResidentId
      ) ||
      residentsCopy.find(
        (r) =>
          resNameLower.length >= 4 &&
          r.fullName.toLowerCase().includes(resNameLower)
      );

    if (!resident) {
      const resId = newId("res");
      resident = {
        id: resId,
        fullName: input.residentName.trim(),
        unitName: input.unitName || "Unité 1",
        netvieId: input.netvieResidentId || null,
        createdAt: nowIso,
      };
      residentsCopy.push(resident);
      const { id, ...resDoc } = resident;
      batch.set(doc(db, "establishments", estId, "residents", id), resDoc);
    }

    const bottleVolumeMl = toMl(input.bottleVolumeValue, input.bottleVolumeUnit);
    const dosePerAdminMl = toMl(input.dosePerAdminValue, input.dosePerAdminUnit);
    const dailyDoseMl = Number((dosePerAdminMl * input.adminsPerDay).toFixed(4));
    const catMeta = resolveCategory(input.category, input.bottleVolumeUnit);

    const medLower = input.medicationName.trim().toLowerCase();
    const targetMode = input.stockMode ?? "regulier";

    const existing = treatmentsCopy.find((t) => {
      if ((t.stockMode ?? "regulier") !== targetMode) return false;
      if (input.netvieExternalId && t.netvieExternalId === input.netvieExternalId) {
        return true;
      }
      if (t.residentId !== resident!.id) return false;
      if (input.cipCode && t.cipCode === input.cipCode) return true;
      return t.medicationName.trim().toLowerCase() === medLower;
    });

    if (existing) {
      updated++;
      const { id, forecast, ...rest } = existing;
      void forecast;
      const nextDoc: Omit<TreatmentRecord, "id"> = {
        ...rest,
        residentName: resident.fullName,
        unitName: resident.unitName,
        medicationName: input.medicationName.trim(),
        cipCode: input.cipCode ?? rest.cipCode,
        category: input.category ?? rest.category ?? catMeta.id,
        containerLabel:
          input.containerLabel ?? rest.containerLabel ?? catMeta.containerLabel,
        stockMode: input.stockMode ?? rest.stockMode ?? "regulier",
        bottleVolumeValue: input.bottleVolumeValue,
        bottleVolumeUnit: input.bottleVolumeUnit,
        bottleVolumeMl,
        dosePerAdminValue: input.dosePerAdminValue,
        dosePerAdminUnit: input.dosePerAdminUnit,
        dosePerAdminMl,
        adminsPerDay: input.adminsPerDay,
        dailyDoseMl,
        maxBottleDurationDays: input.maxBottleDurationDays ?? null,
        prescriptionStartDate:
          input.prescriptionStartDate || rest.prescriptionStartDate,
        prescriptionEndDate: input.prescriptionEndDate ?? null,
        pharmacyLeadDays:
          overwriteStock && input.pharmacyLeadDays !== undefined
            ? input.pharmacyLeadDays
            : rest.pharmacyLeadDays,
        safetyMarginDays:
          overwriteStock && input.safetyMarginDays !== undefined
            ? input.safetyMarginDays
            : rest.safetyMarginDays,
        sealedBottles:
          overwriteStock && input.sealedBottles !== undefined
            ? input.sealedBottles
            : rest.sealedBottles,
        openedBottleRemainingMl:
          overwriteStock && input.openedBottleRemainingMl !== undefined
            ? input.openedBottleRemainingMl
            : rest.openedBottleRemainingMl,
        openedBottleStartedAt:
          overwriteStock && input.openedBottleStartedAt !== undefined
            ? input.openedBottleStartedAt
            : rest.openedBottleStartedAt,
        lastReconciledAt: overwriteStock ? today : rest.lastReconciledAt,
        lotExpiryDate:
          overwriteStock && input.lotExpiryDate !== undefined
            ? input.lotExpiryDate
            : rest.lotExpiryDate,
        source: input.source || rest.source,
        netvieExternalId: input.netvieExternalId ?? rest.netvieExternalId,
        notes: input.notes ?? rest.notes,
        updatedAt: nowIso,
      };
      batch.set(doc(db, "establishments", estId, "treatments", id), nextDoc);
    } else {
      created++;
      const trtId = newId("trt");
      const newDoc: Omit<TreatmentRecord, "id"> = {
        residentId: resident.id,
        residentName: resident.fullName,
        unitName: resident.unitName,
        medicationName: input.medicationName,
        cipCode: input.cipCode ?? null,
        category: input.category ?? catMeta.id,
        containerLabel: input.containerLabel ?? catMeta.containerLabel,
        stockMode: input.stockMode ?? "regulier",
        bottleVolumeValue: input.bottleVolumeValue,
        bottleVolumeUnit: input.bottleVolumeUnit,
        bottleVolumeMl,
        dosePerAdminValue: input.dosePerAdminValue,
        dosePerAdminUnit: input.dosePerAdminUnit,
        dosePerAdminMl,
        adminsPerDay: input.adminsPerDay,
        dailyDoseMl,
        maxBottleDurationDays: input.maxBottleDurationDays ?? null,
        prescriptionStartDate: input.prescriptionStartDate || today,
        prescriptionEndDate: input.prescriptionEndDate ?? null,
        pharmacyLeadDays:
          input.pharmacyLeadDays ?? settings.defaultPharmacyLeadDays,
        safetyMarginDays:
          input.safetyMarginDays ?? settings.defaultSafetyMarginDays,
        sealedBottles: input.sealedBottles ?? 0,
        openedBottleRemainingMl: input.openedBottleRemainingMl ?? 0,
        openedBottleStartedAt: input.openedBottleStartedAt ?? null,
        lastReconciledAt: today,
        lotExpiryDate: input.lotExpiryDate ?? null,
        source: input.source || "netsoins",
        netvieExternalId: input.netvieExternalId ?? null,
        notes: input.notes ?? null,
        updatedAt: nowIso,
      };
      batch.set(doc(db, "establishments", estId, "treatments", trtId), newDoc);
    }
  }

  batch.set(
    doc(db, "establishments", estId, "automationLogs", newId("log")),
    {
      eventType: "prescription_ingest",
      status: "success",
      title: logTitle || `Synchronisation traitements (${created} créé(s), ${updated} MAJ)`,
      details: `${inputs.length} prescription(s) intégrée(s) dans Firestore.`,
      createdAt: nowIso,
      createdByUid: uid,
    }
  );

  await batch.commit();
  return { created, updated };
}

export async function deleteTreatmentInFirestore(
  estId: string,
  treatmentId: string
): Promise<void> {
  await deleteDoc(doc(db, "establishments", estId, "treatments", treatmentId));
}

export async function consumePrnDoseInFirestore(
  estId: string,
  treatment: TreatmentView
): Promise<void> {
  const today = todayIsoDate();
  const nowIso = new Date().toISOString();
  const { id, forecast, ...rest } = treatment;
  void forecast;

  const doseNeeded = Math.max(
    0.001,
    treatment.dosePerAdminMl || treatment.dailyDoseMl || 1
  );
  let sealed = Math.max(0, Math.floor(treatment.sealedBottles));
  let opened = Math.max(0, treatment.openedBottleRemainingMl);
  let startedAt = treatment.openedBottleStartedAt;

  if (opened <= 1e-6 && sealed > 0) {
    sealed -= 1;
    opened = treatment.bottleVolumeMl;
    startedAt = today;
  }

  if (opened >= doseNeeded) {
    opened = Number(Math.max(0, opened - doseNeeded).toFixed(2));
  } else if (sealed > 0) {
    sealed -= 1;
    opened = Number(
      Math.max(0, opened + treatment.bottleVolumeMl - doseNeeded).toFixed(2)
    );
    startedAt = today;
  } else {
    opened = 0;
  }

  if (opened <= 1e-6) {
    opened = 0;
    startedAt = null;
  }

  await setDoc(doc(db, "establishments", estId, "treatments", id), {
    ...rest,
    stockMode: rest.stockMode ?? "si_besoin",
    sealedBottles: sealed,
    openedBottleRemainingMl: opened,
    openedBottleStartedAt: startedAt,
    lastReconciledAt: today,
    updatedAt: nowIso,
  });
}

export async function updateEstablishmentSettingsInFirestore(
  estId: string,
  settings: EstablishmentSettings,
  patch: Partial<
    Pick<
      EstablishmentSettings,
      | "name"
      | "netvieUrl"
      | "pharmacyName"
      | "defaultPharmacyLeadDays"
      | "defaultSafetyMarginDays"
      | "autoOrderLeadTriggerDays"
      | "lastNetvieSyncAt"
    >
  >
): Promise<void> {
  await updateDoc(doc(db, "establishments", estId), {
    name: patch.name ?? settings.name,
    netvieUrl: patch.netvieUrl ?? settings.netvieUrl,
    pharmacyName: patch.pharmacyName ?? settings.pharmacyName,
    defaultPharmacyLeadDays: Math.round(
      patch.defaultPharmacyLeadDays ?? settings.defaultPharmacyLeadDays
    ),
    defaultSafetyMarginDays: Math.round(
      patch.defaultSafetyMarginDays ?? settings.defaultSafetyMarginDays
    ),
    autoOrderLeadTriggerDays: Math.round(
      patch.autoOrderLeadTriggerDays ?? settings.autoOrderLeadTriggerDays
    ),
    lastNetvieSyncAt:
      patch.lastNetvieSyncAt !== undefined
        ? patch.lastNetvieSyncAt
        : settings.lastNetvieSyncAt,
  });
}

export async function addEstablishmentMemberInFirestore(params: {
  estId: string;
  memberUid: string;
  email: string;
  displayName: string;
  role: MemberRole;
}): Promise<void> {
  const { estId, memberUid, email, displayName, role } = params;
  await setDoc(doc(db, "establishments", estId, "members", memberUid.trim()), {
    uid: memberUid.trim(),
    email: email.trim(),
    displayName: displayName.trim(),
    role,
    addedAt: new Date().toISOString(),
  });
}

export async function saveResidentInFirestore(params: {
  estId: string;
  residentId?: string;
  existingCreatedAt?: string;
  fullName: string;
  unitName: string;
  roomNumber?: string | null;
}): Promise<string> {
  const {
    estId,
    residentId,
    existingCreatedAt,
    fullName,
    unitName,
    roomNumber,
  } = params;
  const id = residentId || newId("res");
  const nowIso = new Date().toISOString();
  await setDoc(doc(db, "establishments", estId, "residents", id), {
    fullName: fullName.trim(),
    unitName: unitName.trim(),
    netvieId: roomNumber?.trim() ? roomNumber.trim() : null,
    createdAt: existingCreatedAt || nowIso,
  });
  return id;
}

export async function clearTreatmentsAndResidentsInFirestore(params: {
  estId: string;
  uid: string;
  treatments: TreatmentView[];
  residents: Resident[];
  purchaseOrders?: PurchaseOrderRecord[];
  isAdmin: boolean;
  reseedRealResidents?: boolean;
}): Promise<void> {
  const {
    estId,
    uid,
    treatments,
    residents,
    purchaseOrders = [],
    isAdmin,
    reseedRealResidents,
  } = params;
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);

  for (const t of treatments) {
    batch.delete(doc(db, "establishments", estId, "treatments", t.id));
  }

  for (const po of purchaseOrders) {
    if (po.status === "auto_generated" || po.status === "sent") {
      batch.update(doc(db, "establishments", estId, "purchaseOrders", po.id), {
        status: "cancelled",
      });
    }
  }

  if (isAdmin && reseedRealResidents) {
    for (const r of residents) {
      batch.delete(doc(db, "establishments", estId, "residents", r.id));
    }
  }

  batch.set(
    doc(db, "establishments", estId, "automationLogs", newId("log")),
    {
      eventType: "prescription_ingest",
      status: "success",
      title: reseedRealResidents
        ? "Fiches résidents des 3 unités chargées (sans exemple fictif)"
        : "Base traitements vidée (démarrage vierge)",
      details: reseedRealResidents
        ? "Les fiches résidents réelles (Unités 1 à 3) et le Stock général MAS ont été créés sans données fictives."
        : "Tous les traitements existants ont été supprimés.",
      createdAt: nowIso,
      createdByUid: uid,
    }
  );

  await batch.commit();

  if (reseedRealResidents) {
    await seedInitialEstablishmentData(estId, uid);
  }
}

const DEMO_TREATMENT_IDS = new Set([
  "trt-1",
  "trt-2",
  "trt-3",
  "trt-4",
  "trt-depakine",
  "trt-risperdal",
  "trt-comprime",
  "trt-protection",
]);

/**
 * Automatically upgrades an existing Firestore establishment when it lacks the real
 * 3-unit Trombinoscope residents or still holds v1/v2 demo/placeholder records.
 */
export async function syncExistingEstablishmentRosterInFirestore(params: {
  estId: string;
  uid: string;
  residents: Resident[];
  treatments: TreatmentView[];
  purchaseOrders: PurchaseOrderRecord[];
  isAdmin: boolean;
}): Promise<boolean> {
  const {
    estId,
    uid,
    residents,
    treatments,
    purchaseOrders,
    isAdmin,
  } = params;

  const existingIds = new Set(residents.map((r) => r.id));
  const needsCanonicalSeed =
    !existingIds.has("res-u1-101") ||
    !existingIds.has("res-u2-201") ||
    !existingIds.has("res-u3-301") ||
    !existingIds.has("res-general");

  const placeholderResidents = residents.filter((r) =>
    isPlaceholderRoster([r])
  );
  const demoTreatments = treatments.filter(
    (t) =>
      DEMO_TREATMENT_IDS.has(t.id) ||
      placeholderResidents.some((p) => p.id === t.residentId)
  );

  if (
    !needsCanonicalSeed &&
    placeholderResidents.length === 0 &&
    demoTreatments.length === 0
  ) {
    return false;
  }

  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);

  // Upsert all official real resident sheets cleanly (preserving any existing createdAt)
  const existingMap = new Map(residents.map((r) => [r.id, r]));
  const canonical = buildRealMasResidentList(nowIso);
  for (const r of canonical) {
    const prev = existingMap.get(r.id);
    if (
      !prev ||
      prev.fullName !== r.fullName ||
      prev.unitName !== r.unitName ||
      prev.netvieId !== r.netvieId
    ) {
      batch.set(doc(db, "establishments", estId, "residents", r.id), {
        fullName: r.fullName,
        unitName: r.unitName,
        netvieId: r.netvieId,
        createdAt: prev?.createdAt || r.createdAt,
      });
    }
  }

  // Delete old demo treatments
  const deletedTreatmentIds = new Set<string>();
  for (const t of demoTreatments) {
    deletedTreatmentIds.add(t.id);
    batch.delete(doc(db, "establishments", estId, "treatments", t.id));
  }

  // Delete old placeholder residents if current user has admin permission
  if (isAdmin) {
    for (const r of placeholderResidents) {
      batch.delete(doc(db, "establishments", estId, "residents", r.id));
    }
  }

  // Cancel open demo purchase orders linked only to removed demo treatments
  for (const po of purchaseOrders) {
    if (
      (po.status === "auto_generated" || po.status === "sent") &&
      po.items.some((it) => deletedTreatmentIds.has(it.treatmentId))
    ) {
      batch.update(doc(db, "establishments", estId, "purchaseOrders", po.id), {
        status: "cancelled",
      });
    }
  }

  batch.set(doc(db, "establishments", estId, "automationLogs", newId("log")), {
    eventType: "prescription_ingest",
    status: "success",
    title: "Fiches résidents des 3 unités synchronisées",
    details: `${canonical.length - 1} fiches résidents officielles (Unité 1, Unité 2, Unité 3) et Stock général MAS mis à jour.`,
    createdAt: nowIso,
    createdByUid: uid,
  });

  await batch.commit();
  return true;
}
