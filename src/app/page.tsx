"use client";

import { useEffect, useState } from "react";
import { MotionConfig, motion } from "motion/react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { AuthGate } from "@/components/AuthGate";
import { PharmaDashboard } from "@/components/PharmaDashboard";
import { auth } from "@/lib/firebase-client";
import { ensureUserAndEstablishment } from "@/lib/firestore-service";

const APPLE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export default function HomePage() {
  const [user, setUser] = useState<User | null>(null);
  const [establishmentId, setEstablishmentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setBootError(null);
      if (!nextUser) {
        setUser(null);
        setEstablishmentId(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const res = await ensureUserAndEstablishment(nextUser);
        setUser(nextUser);
        setEstablishmentId(res.establishmentId);
      } catch (err) {
        setBootError(
          err instanceof Error
            ? err.message
            : "Impossible d'initialiser le profil établissement Firestore."
        );
      } finally {
        setLoading(false);
      }
    });
    return () => unsub();
  }, []);

  if (loading) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="relative z-10 min-h-dvh flex items-center justify-center p-6">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, filter: "blur(6px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            transition={{ duration: 0.44, ease: APPLE_EASE }}
            className="liquid-glass rounded-[26px] px-7 py-5 text-sm font-medium text-slate-800"
          >
            Vérification de session sécurisée...
          </motion.div>
        </div>
      </MotionConfig>
    );
  }

  if (bootError) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="relative z-10 min-h-dvh flex items-center justify-center p-6">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, filter: "blur(6px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            transition={{ duration: 0.44, ease: APPLE_EASE }}
            className="liquid-glass rounded-[26px] p-6 max-w-md space-y-3 text-sm text-rose-950"
          >
            <div className="font-bold">Erreur d&apos;initialisation Firestore</div>
            <div>{bootError}</div>
          </motion.div>
        </div>
      </MotionConfig>
    );
  }

  if (!user || !establishmentId) {
    return (
      <MotionConfig reducedMotion="user">
        <AuthGate />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <PharmaDashboard user={user} establishmentId={establishmentId} />
    </MotionConfig>
  );
}
