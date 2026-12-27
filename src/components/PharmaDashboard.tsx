"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { signOut } from "firebase/auth";
import { motion } from "motion/react";
import { Droplets } from "lucide-react";
import { auth } from "@/lib/firebase-client";
import {
  addEstablishmentMemberInFirestore,
  clearTreatmentsAndResidentsInFirestore,
  consumePrnDoseInFirestore,
  deleteTreatmentInFirestore,
  ensureAutoPurchaseOrderInFirestore,
  ingestDeliveryNoteInFirestore,
  reconcileTreatmentsInFirestore,
  saveResidentInFirestore,
  subscribeEstablishmentData,
  syncExistingEstablishmentRosterInFirestore,
  updateEstablishmentSettingsInFirestore,
  updatePurchaseOrderStatusInFirestore,
  upsertTreatmentsInFirestore,
} from "@/lib/firestore-service";
import type { ParsedDeliveryNote } from "@/lib/parsers";
import type {
  AutomationLog,
  DeliveryNoteRecord,
  EstablishmentMember,
  EstablishmentSettings,
  MemberRole,
  PurchaseOrderRecord,
  Resident,
  TreatmentView,
  UpsertTreatmentInput,
} from "@/lib/types";
import { PharmaDashboardView } from "./PharmaDashboardView";

export function PharmaDashboard({
  user,
  establishmentId,
}: {
  user: User;
  establishmentId: string;
}) {
  const [settings, setSettings] = useState<EstablishmentSettings | null>(null);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [treatments, setTreatments] = useState<TreatmentView[]>([]);
  const [deliveryNotes, setDeliveryNotes] = useState<DeliveryNoteRecord[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRecord[]>(
    []
  );
  const [logs, setLogs] = useState<AutomationLog[]>([]);
  const [members, setMembers] = useState<EstablishmentMember[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [residentsLoaded, setResidentsLoaded] = useState(false);
  const [membersLoaded, setMembersLoaded] = useState(false);

  const autoCheckSignature = useRef<string>("");
  const rosterSyncedRef = useRef<boolean>(false);

  useEffect(() => {
    const unsub = subscribeEstablishmentData(establishmentId, {
      onSettings: setSettings,
      onResidents: (r) => {
        setResidents(r);
        setResidentsLoaded(true);
      },
      onTreatments: setTreatments,
      onDeliveryNotes: setDeliveryNotes,
      onPurchaseOrders: setPurchaseOrders,
      onLogs: setLogs,
      onMembers: (m) => {
        setMembers(m);
        setMembersLoaded(true);
      },
      onError: setErrorMsg,
    });
    return () => unsub();
  }, [establishmentId]);

  const currentUserRole: MemberRole = useMemo(() => {
    const me = members.find((m) => m.uid === user.uid);
    return me?.role || "soignant";
  }, [members, user.uid]);

  // Auto-upgrade older Firestore accounts so Unité 1 / Unité 2 / Unité 3 and real Trombinoscope residents appear right away
  useEffect(() => {
    if (!settings || !residentsLoaded || !membersLoaded) return;
    if (rosterSyncedRef.current) return;
    rosterSyncedRef.current = true;

    void syncExistingEstablishmentRosterInFirestore({
      estId: establishmentId,
      uid: user.uid,
      residents,
      treatments,
      purchaseOrders,
      isAdmin: currentUserRole === "admin",
    }).catch((err) => {
      console.error("Roster sync error:", err);
    });
  }, [
    settings,
    residentsLoaded,
    membersLoaded,
    establishmentId,
    user.uid,
    residents,
    treatments,
    purchaseOrders,
    currentUserRole,
  ]);

  useEffect(() => {
    if (!settings || treatments.length === 0) return;

    const sig = `${treatments
      .map(
        (t) =>
          `${t.id}:${t.sealedBottles}:${t.openedBottleRemainingMl}:${t.lastReconciledAt}`
      )
      .join("|")}::${purchaseOrders
      .map((o) => `${o.id}:${o.status}`)
      .join("|")}::${settings.autoOrderLeadTriggerDays}`;
    if (autoCheckSignature.current === sig) return;
    autoCheckSignature.current = sig;

    void (async () => {
      const reconciled = await reconcileTreatmentsInFirestore(
        establishmentId,
        treatments,
        user.uid
      );
      if (reconciled > 0) return;

      const createdOrder = await ensureAutoPurchaseOrderInFirestore({
        estId: establishmentId,
        treatments,
        existingOrders: purchaseOrders,
        settings,
        uid: user.uid,
      });
      if (createdOrder) {
        setToast(
          `Bon de commande ${createdOrder.reference} généré automatiquement (${createdOrder.totalBottles} unités).`
        );
        setTimeout(() => setToast(null), 6000);
      }
    })();
  }, [establishmentId, purchaseOrders, settings, treatments, user.uid]);

  async function handleIngestDeliveryNote(
    parsed: ParsedDeliveryNote,
    fileName: string
  ): Promise<string> {
    const res = await ingestDeliveryNoteInFirestore({
      estId: establishmentId,
      parsed,
      fileName,
      currentTreatments: treatments,
      uid: user.uid,
    });
    return `Bon de livraison ${res.reference} enregistré (${res.matchedCount}/${res.totalItems} lignes rapprochées).`;
  }

  async function handleIngestNetvieInputs(
    inputs: UpsertTreatmentInput[],
    fileName: string
  ): Promise<string> {
    if (!settings) return "";
    const res = await upsertTreatmentsInFirestore({
      estId: establishmentId,
      inputs,
      currentResidents: residents,
      currentTreatments: treatments,
      settings,
      uid: user.uid,
      logTitle: `Import NETSoins ${fileName}`,
    });
    return `Fichier NETSoins importé : ${res.created} créé(s), ${res.updated} mis à jour.`;
  }

  async function handleTriggerAutoOrderCheck() {
    if (!settings) return;
    const created = await ensureAutoPurchaseOrderInFirestore({
      estId: establishmentId,
      treatments,
      existingOrders: purchaseOrders,
      settings,
      uid: user.uid,
    });
    setToast(
      created
        ? `Bon de commande ${created.reference} généré (${created.totalBottles} unités).`
        : "Tous les produits à risque sont déjà couverts par une commande ouverte."
    );
    setTimeout(() => setToast(null), 5000);
  }

  if (!settings) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6 relative z-10">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, filter: "blur(6px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          transition={{ duration: 0.44, ease: [0.22, 1, 0.36, 1] }}
          className="liquid-glass rounded-[26px] px-7 py-6 text-sm font-medium text-slate-800 flex items-center gap-3"
        >
          <Droplets className="size-5 text-sky-600 animate-pulse" />
          Connexion sécurisée à Cloud Firestore en cours...
        </motion.div>
      </div>
    );
  }

  return (
    <PharmaDashboardView
      userEmail={user.email || ""}
      userDisplayName={
        user.displayName || user.email?.split("@")[0] || "Équipe soins"
      }
      currentUserRole={currentUserRole}
      settings={settings}
      residents={residents}
      treatments={treatments}
      deliveryNotes={deliveryNotes}
      purchaseOrders={purchaseOrders}
      logs={logs}
      members={members}
      errorMsg={errorMsg}
      toast={toast}
      onSignOut={() => void signOut(auth)}
      onIngestDeliveryNote={handleIngestDeliveryNote}
      onIngestNetvieInputs={handleIngestNetvieInputs}
      onTriggerAutoOrderCheck={handleTriggerAutoOrderCheck}
      onUpdateOrderStatus={(order, nextStatus) =>
        updatePurchaseOrderStatusInFirestore(
          establishmentId,
          order,
          nextStatus,
          user.uid
        )
      }
      onDeleteTreatment={(id) => deleteTreatmentInFirestore(establishmentId, id)}
      onConsumePrnDose={(treatment) =>
        consumePrnDoseInFirestore(establishmentId, treatment)
      }
      onSaveTreatment={(input) =>
        upsertTreatmentsInFirestore({
          estId: establishmentId,
          inputs: [input],
          currentResidents: residents,
          currentTreatments: treatments,
          settings,
          uid: user.uid,
          logTitle: `Ajout manuel (${input.medicationName})`,
          overwriteStock: true,
        }).then(() => undefined)
      }
      onSaveInitialStock={(input) =>
        upsertTreatmentsInFirestore({
          estId: establishmentId,
          inputs: [input],
          currentResidents: residents,
          currentTreatments: treatments,
          settings,
          uid: user.uid,
          logTitle: `Stock initial (${input.medicationName} — ${input.residentName})`,
          overwriteStock: true,
        }).then(() => undefined)
      }
      onSaveResident={(params) =>
        saveResidentInFirestore({ estId: establishmentId, ...params }).then(
          () => undefined
        )
      }
      onSaveSettings={(patch) =>
        updateEstablishmentSettingsInFirestore(establishmentId, settings, patch)
      }
      onAddMember={(params) =>
        addEstablishmentMemberInFirestore({ estId: establishmentId, ...params })
      }
      onResetRealExamples={() =>
        clearTreatmentsAndResidentsInFirestore({
          estId: establishmentId,
          uid: user.uid,
          treatments,
          residents,
          purchaseOrders,
          isAdmin: currentUserRole === "admin",
          reseedRealResidents: true,
        })
      }
      onClearAllTreatments={() =>
        clearTreatmentsAndResidentsInFirestore({
          estId: establishmentId,
          uid: user.uid,
          treatments,
          residents,
          purchaseOrders,
          isAdmin: currentUserRole === "admin",
          reseedRealResidents: false,
        })
      }
    />
  );
}
