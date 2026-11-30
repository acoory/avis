"use client";

import { useEffect, useState } from "react";
import { VehicleCheckForm } from "@/components/business/vehicle-check-form";
import { LoadingScreen } from "@/components/dashboard/loading-screen";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { authService } from "@/services/auth.service";
import type { VehicleCheckMode } from "@/types/auth";

export default function NewVehicleCheckPage() {
  const [mode, setMode] = useState<VehicleCheckMode | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void authService.me().then((user) => {
      if (!cancelled) setMode(user.vehicleCheckMode ?? "FULL");
    }).catch(() => {
      if (!cancelled) setLoadFailed(true);
    });
    return () => { cancelled = true; };
  }, [attempt]);

  if (loadFailed) {
    return (
      <>
        <PageHeader title="Nouveau contrôle" description="Impossible de charger le mode de contrôle de ton compte." />
        <Button onClick={() => { setLoadFailed(false); setAttempt((value) => value + 1); }}>Réessayer</Button>
      </>
    );
  }

  return mode ? <VehicleCheckForm mode={mode} /> : <LoadingScreen />;
}
