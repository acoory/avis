import type { VehicleCheck } from "@/types/business";

export function vehicleCheckClosureLabel({ status, items, publicShare }: Pick<VehicleCheck, "status" | "items" | "publicShare">) {
  if (status === "CLOSED_NO_DAMAGE") {
    if (!items) return "Dossier clôturé";
    return items?.length ? "Dossier clôturé sans intervention" : "Dossier clôturé sans dégât";
  }

  if (status === "COMPLETED") {
    if (publicShare?.vehicleRecoveredAt) return "Dossier terminé";
    const completedOnSite = items?.some((item) =>
      item.selectedForSummary && item.executionMode === "ON_SITE" && item.executionCompletedAt,
    );
    return completedOnSite ? "Réparations sur place terminées" : "Dossier terminé";
  }

  return null;
}
