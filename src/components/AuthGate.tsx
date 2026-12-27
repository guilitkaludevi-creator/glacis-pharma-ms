"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from "firebase/auth";
import { Droplets, Lock, Mail, ShieldCheck, UserPlus } from "lucide-react";
import { auth, googleProvider } from "@/lib/firebase-client";

export function AuthGate() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const shouldReduceMotion = useReducedMotion();

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === "login") {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        const cred = await createUserWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );
        if (displayName.trim()) {
          await updateProfile(cred.user, {
            displayName: displayName.trim(),
          });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("invalid-credential") || msg.includes("wrong-password")) {
        setError("Email ou mot de passe incorrect.");
      } else if (msg.includes("email-already-in-use")) {
        setError("Un compte existe déjà avec cet email.");
      } else if (msg.includes("weak-password")) {
        setError("Le mot de passe doit contenir au moins 6 caractères.");
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleLogin() {
    setBusy(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Connexion Google annulée ou refusée."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword() {
    if (!email.trim()) {
      setError("Saisissez votre email pour réinitialiser le mot de passe.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setInfo("Email de réinitialisation envoyé.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur d'envoi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="relative z-10 min-h-dvh w-full flex items-center justify-center p-4"
      style={{
        paddingTop: "max(1rem, env(safe-area-inset-top, 0px))",
        paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))",
      }}
    >
      <motion.div
        initial={
          shouldReduceMotion
            ? { opacity: 0 }
            : { opacity: 0, y: 12, scale: 0.96, filter: "blur(6px)" }
        }
        animate={
          shouldReduceMotion
            ? { opacity: 1 }
            : { opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }
        }
        transition={{
          duration: shouldReduceMotion ? 0.2 : 0.46,
          ease: [0.22, 1, 0.36, 1],
        }}
        className="w-full max-w-md glass-chrome rounded-[28px] p-6 sm:p-7 space-y-6"
      >
        <div className="flex items-center gap-3.5">
          <div className="size-12 rounded-2xl bg-gradient-to-br from-sky-400 via-cyan-400 to-teal-500 border border-white/85 shadow-lg shadow-sky-500/25 flex items-center justify-center text-white">
            <Droplets className="size-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-display text-slate-950">
              Glacis Pharma
            </h1>
            <p className="text-xs text-slate-700">
              Accès sécurisé médico-social · Firestore RBAC
            </p>
          </div>
        </div>

        <div className="liquid-glass-subtle rounded-2xl p-3 flex items-center gap-2.5 text-xs text-slate-700">
          <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
          <span>
            Données chiffrées en transit (TLS), isolées par établissement et
            protégées par règles Firestore strictes.
          </span>
        </div>

        <AnimatePresence initial={false}>
          {error && (
            <motion.div
              key="auth-err"
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: -6, scale: 0.98 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: shouldReduceMotion ? 0.2 : 0.32, ease: [0.22, 1, 0.36, 1] }}
              className="rounded-2xl bg-rose-500/15 border border-rose-400/40 px-3.5 py-2.5 text-xs font-medium text-rose-900"
            >
              {error}
            </motion.div>
          )}
          {info && (
            <motion.div
              key="auth-info"
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: -6, scale: 0.98 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: shouldReduceMotion ? 0.2 : 0.32, ease: [0.22, 1, 0.36, 1] }}
              className="rounded-2xl bg-teal-500/15 border border-teal-400/40 px-3.5 py-2.5 text-xs font-medium text-teal-900"
            >
              {info}
            </motion.div>
          )}
        </AnimatePresence>

        <form onSubmit={handleEmailSubmit} className="space-y-3.5">
          <AnimatePresence initial={false}>
            {mode === "register" && (
              <motion.label
                initial={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, height: 0 }
                }
                animate={{ opacity: 1, height: "auto" }}
                exit={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, height: 0 }
                }
                transition={{ duration: shouldReduceMotion ? 0.2 : 0.32, ease: [0.32, 0.72, 0, 1] }}
                className="block space-y-1 overflow-hidden"
              >
                <span className="text-xs font-medium text-slate-700">
                  Nom / Fonction (ex. IDE Coordinatrice)
                </span>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  enterKeyHint="next"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Mme Sophie Martin — IDE"
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm liquid-glass-input"
                />
              </motion.label>
            )}
          </AnimatePresence>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-slate-500" />
              Email professionnel
            </span>
            <input
              type="email"
              required
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="equipe.soins@etablissement.fr"
              className="w-full px-3.5 py-2.5 rounded-xl text-sm liquid-glass-input"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              Mot de passe
            </span>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              enterKeyHint="go"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 rounded-xl text-sm liquid-glass-input"
            />
          </label>

          <button
            type="submit"
            disabled={busy}
            className="liquid-btn glass-primary-button w-full py-2.5 rounded-full text-white text-sm font-semibold disabled:opacity-60 inline-flex items-center justify-center gap-2"
          >
            {mode === "register" ? (
              <>
                <UserPlus className="size-4" />
                Créer le compte établissement
              </>
            ) : (
              "Se connecter"
            )}
          </button>
        </form>

        <div className="relative flex items-center justify-center">
          <div className="border-t border-white/60 w-full" />
          <span className="px-3 text-[11px] uppercase tracking-wider text-slate-600 bg-transparent">
            ou
          </span>
          <div className="border-t border-white/60 w-full" />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleGoogleLogin}
          className="liquid-btn glass-pill-button w-full py-2.5 rounded-full text-slate-950 text-sm font-semibold disabled:opacity-60"
        >
          Continuer avec Google
        </button>

        <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
          <button
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setError(null);
            }}
            className="font-semibold text-sky-800 hover:underline"
          >
            {mode === "login"
              ? "Créer un compte établissement"
              : "Déjà un compte ? Se connecter"}
          </button>
          {mode === "login" && (
            <button
              type="button"
              onClick={handleResetPassword}
              className="hover:underline"
            >
              Mot de passe oublié ?
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
