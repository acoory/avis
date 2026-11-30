"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import { VehicleCheckForm } from "@/components/business/vehicle-check-form";
import { LoadingScreen } from "@/components/dashboard/loading-screen";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { formatLicensePlate } from "@/lib/format";
import { businessService } from "@/services/business.service";
import { VehicleCheckEditData } from "@/types/business";

export default function EditVehicleCheckPage() {
  const params = useParams<{ id: string }>();
  const [vehicleCheck, setVehicleCheck] = useState<VehicleCheckEditData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    void businessService
      .vehicleCheckEditData(params.id)
      .then(setVehicleCheck)
      .finally(() => setIsLoading(false));
  }, [params.id]);

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!vehicleCheck) {
    return <PageHeader title="Controle introuvable" description="Impossible de charger ce controle." />;
  }

  if (vehicleCheck.mode === "SIMPLE" && vehicleCheck.status !== "DRAFT") {
    return (
      <>
        <PageHeader title="Contrôle clôturé" description="Le relevé est disponible sur la fiche du véhicule." />
        <Button asChild><Link href={`/dashboard/vehicle-checks/${vehicleCheck.id}`}>Consulter le contrôle</Link></Button>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Modifier le controle"
        description={`${vehicleCheck.checkNumber} | ${formatLicensePlate(
          vehicleCheck.licensePlate,
          vehicleCheck.licensePlateCountry,
          vehicleCheck.licensePlateRaw,
        )}`}
      />
      <VehicleCheckForm initialVehicleCheck={vehicleCheck} />
    </>
  );
}
