"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Globe,
  Save,
  Shield,
  UserPlus,
  Users,
} from "lucide-react";
import type {
  EstablishmentMember,
  EstablishmentSettings,
  MemberRole,
} from "@/lib/types";

interface SettingsPanelProps {
  settings: EstablishmentSettings;
  members: EstablishmentMember[];
  currentUserRole: MemberRole;
  onSaveSettings: (
    patch: Partial<
      Pick<
        EstablishmentSettings,
        | "name"
        | "pharmacyName"
        | "defaultPharmacyLeadDays"
        | "defaultSafetyMarginDays"
        | "autoOrderLeadTriggerDays"
      >
    >
  ) => Promise<void>;
  onAddMember: (params: {
    memberUid: string;
    email: string;
    displayName: string;
    role: MemberRole;
  }) => Promise<void>;
  onResetRealExamples: () => Promise<void>;
  onClearAllTreatments: () => Promise<void>;
}

export function SettingsPanel({
  settings,
  members,
  currentUserRole,
  onSaveSettings,
  onAddMember,
  onResetRealExamples,
  onClearAllTreatments,
}: SettingsPanelProps) {
  const [name, setName] = useState(settings.name);
  const [pharmacyName, setPharmacyName] = useState(settings.pharmacyName);
  const [leadDays, setLeadDays] = useState(
    String(settings.defaultPharmacyLeadDays)
  );
  const [safetyDays, setSafetyDays] = useState(
    String(settings.defaultSafetyMarginDays)
  );
  const [autoOrderTrigger, setAutoOrderTrigger] = useState(
    String(settings.autoOrderLeadTriggerDays)
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [newUid, setNewUid] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newDisplay, setNewDisplay] = useState("");
  const [newRole, setNewRole] = useState<MemberRole>("soignant");
  const [memberMsg, setMemberMsg] = useState<string | null>(null);
  const [dataBusy, setDataBusy] = useState(false);
  const [dataMsg, setDataMsg] = useState<string | null>(null);

  const isAdmin = currentUserRole === "admin";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setSaved(false);
    try {
      await onSaveSettings({
        name,
        pharmacyName,
        defaultPharmacyLeadDays: Math.max(0, Math.round(Number(leadDays) || 3)),
        defaultSafetyMarginDays: Math.max(
          0,
          Math.round(Number(safetyDays) || 4)
        ),
        autoOrderLeadTriggerDays: Math.max(
          0,
          Math.round(Number(autoOrderTrigger) || 5)
        ),
      });
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setMemberMsg(null);
    try {
      await onAddMember({
        memberUid: newUid,
        email: newEmail,
        displayName: newDisplay,
        role: newRole,
      });
      setNewUid("");
      setNewEmail("");
      setNewDisplay("");
      setMemberMsg("Membre ajouté à l'établissement avec succès.");
    } catch (err) {
      setMemberMsg(
        err instanceof Error ? err.message : "Impossible d'ajouter ce membre."
      );
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 liquid-glass rounded-3xl p-6 space-y-5"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center text-sky-700">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Établissement, Pharmacie &amp; Anticipation
            </h2>
            <p className="text-xs text-slate-600">
              Seuls les administrateurs peuvent modifier ces règles globales
              (protégé par Firestore Rules).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5 sm:col-span-2">
            <span className="text-xs font-medium text-slate-700">
              Nom de l&apos;établissement médico-social
            </span>
            <input
              type="text"
              disabled={!isAdmin}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm liquid-glass-input disabled:opacity-60"
            />
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className="text-xs font-medium text-slate-700">
              Pharmacie destinataire des bons de commande
            </span>
            <input
              type="text"
              disabled={!isAdmin}
              value={pharmacyName}
              onChange={(e) => setPharmacyName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm liquid-glass-input disabled:opacity-60"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-slate-700">
              Délai livraison pharmacie (j)
            </span>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="60"
              disabled={!isAdmin}
              value={leadDays}
              onChange={(e) => setLeadDays(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm tabular-nums liquid-glass-input disabled:opacity-60"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-slate-700">
              Marge de sécurité (j)
            </span>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="60"
              disabled={!isAdmin}
              value={safetyDays}
              onChange={(e) => setSafetyDays(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm tabular-nums liquid-glass-input disabled:opacity-60"
            />
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className="text-xs font-medium text-slate-700">
              Anticipation bon de commande automatique (jours avant date limite)
            </span>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="60"
              disabled={!isAdmin}
              value={autoOrderTrigger}
              onChange={(e) => setAutoOrderTrigger(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm tabular-nums liquid-glass-input disabled:opacity-60"
            />
          </label>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="liquid-btn inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-md shadow-sky-600/20"
            >
              <Save className="w-4 h-4" />
              {saving ? "Enregistrement..." : "Sauvegarder dans Firestore"}
            </button>
            {saved && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800">
                <CheckCircle2 className="w-4 h-4" />
                Enregistré
              </span>
            )}
          </div>
        )}
      </form>

      {/* RBAC Team Panel */}
      <div className="lg:col-span-5 liquid-glass rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-teal-500/15 border border-teal-400/35 flex items-center justify-center text-teal-700">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Équipe autorisée ({members.length})
            </h3>
            <p className="text-xs text-slate-600">
              ID établissement :{" "}
              <code className="font-mono text-[11px] bg-white/60 px-1.5 py-0.5 rounded">
                {settings.id}
              </code>
            </p>
          </div>
        </div>

        <div className="space-y-2 max-h-48 overflow-y-auto scroll-contain">
          {members.map((m) => (
            <div
              key={m.uid}
              className="liquid-glass-subtle rounded-2xl p-3 flex items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="font-semibold text-slate-900">
                  {m.displayName || m.email}
                </div>
                <div className="text-slate-500">{m.email}</div>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                  m.role === "admin"
                    ? "bg-sky-500/15 text-sky-900 border border-sky-400/35"
                    : "bg-teal-500/15 text-teal-900 border border-teal-400/35"
                }`}
              >
                <Shield className="w-3 h-3" />
                {m.role}
              </span>
            </div>
          ))}
        </div>

        {isAdmin && (
          <form
            onSubmit={handleInvite}
            className="pt-3 border-t border-white/60 space-y-2.5"
          >
            <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-sky-700" />
              Autoriser un collègue (UID Firebase)
            </div>
            <input
              type="text"
              required
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              value={newUid}
              onChange={(e) => setNewUid(e.target.value)}
              placeholder="UID Firebase du soignant"
              className="w-full px-3 py-2 rounded-xl text-xs liquid-glass-input"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="email"
                required
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Email"
                className="w-full px-3 py-2 rounded-xl text-xs liquid-glass-input"
              />
              <input
                type="text"
                required
                enterKeyHint="done"
                value={newDisplay}
                onChange={(e) => setNewDisplay(e.target.value)}
                placeholder="Nom / Fonction"
                className="w-full px-3 py-2 rounded-xl text-xs liquid-glass-input"
              />
            </div>
            <div className="flex gap-2">
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as MemberRole)}
                className="px-3 py-2 rounded-xl text-xs font-medium liquid-glass-input"
              >
                <option value="soignant">soignant</option>
                <option value="admin">admin</option>
              </select>
              <button
                type="submit"
                className="liquid-btn flex-1 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                Ajouter à l&apos;équipe
              </button>
            </div>
            {memberMsg && (
              <div className="text-xs text-teal-800 font-medium">{memberMsg}</div>
            )}
          </form>
        )}

        <div className="pt-3 border-t border-white/60 space-y-2.5">
          <div className="text-xs font-semibold text-slate-800">
            Fiches résidents des 3 unités &amp; réinitialisation
          </div>
          <p className="text-[11px] text-slate-600">
            Charge les fiches officielles des 3 unités (Unités 1, 2 et 3 + Stock
            général MAS) et supprime toute donnée fictive, ou vide les
            traitements saisis.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={dataBusy}
              onClick={async () => {
                setDataBusy(true);
                setDataMsg(null);
                try {
                  await onResetRealExamples();
                  setDataMsg(
                    "Fiches résidents des 3 unités chargées (sans exemple fictif)."
                  );
                } finally {
                  setDataBusy(false);
                }
              }}
              className="liquid-btn glass-pill-button px-3 py-2 rounded-full text-xs font-semibold text-slate-900 disabled:opacity-50"
            >
              Charger les fiches résidents (3 unités)
            </button>
            <button
              type="button"
              disabled={dataBusy}
              onClick={async () => {
                setDataBusy(true);
                setDataMsg(null);
                try {
                  await onClearAllTreatments();
                  setDataMsg("Tous les traitements ont été supprimés.");
                } finally {
                  setDataBusy(false);
                }
              }}
              className="liquid-btn px-3 py-2 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-300/70 text-xs font-semibold text-rose-900 disabled:opacity-50"
            >
              Vider tous les traitements
            </button>
          </div>
          {dataMsg && (
            <div className="text-xs font-medium text-teal-800">{dataMsg}</div>
          )}
        </div>
      </div>
    </div>
  );
}
