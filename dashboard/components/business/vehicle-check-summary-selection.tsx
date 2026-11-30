"use client";

import { CarFront, CheckCircle2, CheckSquare2, ChevronDown, Clock, Maximize2, MoreHorizontal, Package, Pencil, RefreshCw, Wrench, X } from "lucide-react";
import { isAxiosError } from "axios";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DamagePhotoGallery } from "@/components/business/damage-photo-gallery";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cloudinaryThumbnailUrl } from "@/lib/damage-photo";
import { businessService } from "@/services/business.service";
import { PartOrderStatus, RepairExecutionMode, VehicleCheck, VehicleCheckItem } from "@/types/business";

type VehicleCheckSummarySelectionProps = {
  vehicleCheck: VehicleCheck;
  onUpdated: (vehicleCheck: VehicleCheck) => void;
};

export function VehicleCheckSummarySelection({ vehicleCheck, onUpdated }: VehicleCheckSummarySelectionProps) {
  const items = useMemo(() => vehicleCheck.items ?? [], [vehicleCheck.items]);
  const isClosedWithoutDamage = vehicleCheck.status === "CLOSED_NO_DAMAGE";
  const isCompleted = vehicleCheck.status === "COMPLETED";
  const isReadOnly = isClosedWithoutDamage || isCompleted;
  const isSummaryPending = vehicleCheck.status === "TO_ANALYZE" && !vehicleCheck.summaryFinalizedAt;
  const isSummaryReady = vehicleCheck.status === "SUMMARY_READY" || isClosedWithoutDamage || isCompleted || Boolean(vehicleCheck.summaryFinalizedAt);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(() => new Set(items.filter((item) => item.selectedForSummary && item.operationalStatus === "ACTIVE").map((item) => item.id)));
  const [executionModes, setExecutionModes] = useState<Record<string, RepairExecutionMode | null>>(() =>
    Object.fromEntries(items.map((item) => [item.id, item.executionMode ?? null])),
  );
  const [editingExecutionModeItemIds, setEditingExecutionModeItemIds] = useState<Set<string>>(() => new Set());
  const [isSaving, setIsSaving] = useState(false);
  const confirmationRef = useRef<HTMLDialogElement>(null);
  const [partOrderSavingId, setPartOrderSavingId] = useState<string | null>(null);
  const [executionSavingId, setExecutionSavingId] = useState<string | null>(null);
  const [photoGallery, setPhotoGallery] = useState<{
    photos: NonNullable<NonNullable<VehicleCheck["items"]>[number]["photos"]>;
    index: number;
    title: string;
  } | null>(null);

  const selectedItems = items.filter((item) => selectedItemIds.has(item.id) && item.operationalStatus === "ACTIVE");
  const blockers = [
    {
      items: selectedItems.filter((item) => item.decisionStatus === "FORBIDDEN"),
      label: (count: number) => `${count} réparation${count > 1 ? "s interdites" : " interdite"} à retirer`,
    },
    {
      items: selectedItems.filter((item) => item.decisionStatus !== "FORBIDDEN" && !executionModes[item.id]),
      label: (count: number) => `${count} lieu${count > 1 ? "x" : ""} à renseigner`,
    },
  ].filter((blocker) => blocker.items.length > 0);
  const savedItems = items.filter((item) => item.selectedForSummary && item.operationalStatus === "ACTIVE");
  const isSelectionChanged = savedItems.length !== selectedItems.length ||
    savedItems.some((item) => !selectedItemIds.has(item.id) || (item.executionMode ?? null) !== executionModes[item.id]);
  const canSave = !isReadOnly && (isSummaryPending || isSelectionChanged);
  const willCloseWithoutIntervention = !selectedItems.length && !vehicleCheck.publicShare?.takenInChargeAt;

  function toggleItem(itemId: string) {
    setSelectedItemIds((current) => {
      const next = new Set(current);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  }

  function selectExecutionMode(itemId: string, executionMode: RepairExecutionMode) {
    setExecutionModes((current) => ({ ...current, [itemId]: executionMode }));
    setEditingExecutionModeItemIds((current) => {
      const next = new Set(current);
      next.delete(itemId);
      return next;
    });
  }

  function editExecutionMode(itemId: string) {
    setEditingExecutionModeItemIds((current) => new Set(current).add(itemId));
  }

  async function updatePartOrder(item: VehicleCheckItem, partOrderStatus: Extract<PartOrderStatus, "TO_ORDER" | "ORDERED">) {
    setPartOrderSavingId(item.id);
    try {
      const updatedItem = await businessService.updatePartOrder(item.id, {
        partOrderRequired: true,
        partOrderStatus,
      });
      let updatedVehicleCheck: VehicleCheck;
      if (partOrderStatus === "ORDERED") {
        const refreshedVehicleCheck = await businessService.vehicleCheck(vehicleCheck.id);
        const refreshedItems = refreshedVehicleCheck.items ?? [];
        const refreshedItemsById = new Map(refreshedItems.map((refreshedItem) => [refreshedItem.id, refreshedItem]));
        const currentItemIds = new Set(items.map((currentItem) => currentItem.id));

        updatedVehicleCheck = {
          ...refreshedVehicleCheck,
          items: [
            ...items.map((currentItem) => refreshedItemsById.get(currentItem.id) ?? currentItem),
            ...refreshedItems.filter((refreshedItem) => !currentItemIds.has(refreshedItem.id)),
          ],
        };
      } else {
        updatedVehicleCheck = {
          ...vehicleCheck,
          items: items.map((currentItem) =>
            currentItem.id === updatedItem.id
              ? { ...currentItem, ...updatedItem }
              : currentItem,
          ),
        };
      }
      onUpdated(updatedVehicleCheck);
      toast.success(
        updatedVehicleCheck.status === "COMPLETED"
          ? "Pièce commandée. Toutes les interventions sont terminées."
          : partOrderStatus === "ORDERED"
            ? "Pièce marquée comme commandée."
            : "Pièce remise à commander.",
      );
    } catch {
      toast.error("Impossible de mettre à jour la commande pièce.");
    } finally {
      setPartOrderSavingId(null);
    }
  }

  async function updateExecutionStatus(item: VehicleCheckItem) {
    setExecutionSavingId(item.id);
    const completed = !item.executionCompletedAt;
    try {
      await businessService.updateVehicleCheckItemExecutionStatus(item.id, completed);
      const updatedVehicleCheck = await businessService.vehicleCheck(vehicleCheck.id);
      onUpdated(updatedVehicleCheck);
      toast.success(
        updatedVehicleCheck.status === "COMPLETED"
          ? "Toutes les interventions sont terminées. Le dossier est clôturé."
          : completed
            ? "Réparation sur place marquée comme terminée."
            : "Réparation sur place remise à faire.",
      );
    } catch {
      toast.error("Impossible de mettre à jour la réparation sur place.");
    } finally {
      setExecutionSavingId(null);
    }
  }

  function focusRepair(id: string) {
    const row = document.getElementById(`repair-item-${id}`);
    row?.scrollIntoView({ block: "start" });
    row?.focus({ preventScroll: true });
  }

  async function saveSelection() {
    setIsSaving(true);
    try {
      const updated = await businessService.finalizeVehicleCheckSummary(
        vehicleCheck.id,
        selectedItems.map((item) => ({
          executionMode: executionModes[item.id] as RepairExecutionMode,
          id: item.id,
        })),
      );
      onUpdated(updated);
      toast.success(updated.completedAt ? "Dossier clôturé." : "Synthèse enregistrée.");
    } catch (error) {
      const message = isAxiosError(error) && error.response?.status === 409
        ? error.response.data?.message
        : undefined;
      toast.error(typeof message === "string" ? message : "Impossible de finaliser la synthèse.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Card className="scroll-mt-20 border-gray-200 shadow-none md:scroll-mt-36" id="summary-selection">
      <CardHeader className="border-b border-gray-100 p-4 sm:px-5">
        <h2 className="text-lg font-semibold text-gray-950">
          {isSummaryPending ? "Synthèse à préparer" : isReadOnly ? "Dégâts relevés" : "Synthèse des réparations"}
        </h2>
        <p className="text-sm text-gray-600">
          {isSummaryPending
            ? items.length
              ? `Contrôle terrain terminé · ${items.length} dégât${items.length > 1 ? "s relevés" : " relevé"}`
              : "Contrôle terrain terminé · Aucun dégât relevé"
            : `${savedItems.length} réparation${savedItems.length > 1 ? "s retenues" : " retenue"} sur ${items.length}`}
        </p>
      </CardHeader>
      <CardContent className={canSave ? "p-0 pb-32 md:pb-0" : "p-0"}>
        {items.length ? (
          <div className="relative divide-y divide-gray-200">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-6 left-9 top-6 z-10 border-l border-dashed border-gray-300"
            />
            {items.map((item) => {
              const isActive = item.operationalStatus === "ACTIVE";
              const checked = isActive && selectedItemIds.has(item.id);
              const isAtProvider = Boolean(vehicleCheck.publicShare?.takenInChargeAt);
              const isProviderAssignment =
                item.selectedForSummary && item.executionMode === "EXTERNAL_PROVIDER";
              const canEditAssignment = !isReadOnly && isActive && !(isAtProvider && isProviderAssignment);
              const executionMode = executionModes[item.id];
              const isEditingExecutionMode = editingExecutionModeItemIds.has(item.id);
              const showsOnSiteStatus = checked && executionMode === "ON_SITE" && isSummaryReady;
              const showsPartOrderStatus = checked && isSummaryReady && item.partOrderRequired && isActive;
              const isPartOrderPending = showsPartOrderStatus && item.partOrderStatus !== "ORDERED";
              const isPartOrdered = showsPartOrderStatus && item.partOrderStatus === "ORDERED";
              const isOnSitePending = showsOnSiteStatus && !item.executionCompletedAt;
              const isOnSiteCompleted = showsOnSiteStatus && Boolean(item.executionCompletedAt);

              return (
                <div
                  className={[
                    "relative flex scroll-mt-20 items-start gap-2.5 px-4 py-3 transition-colors sm:px-5 md:scroll-mt-36 2xl:items-center",
                    checked
                      ? showsPartOrderStatus && item.partOrderStatus === "TO_ORDER"
                        ? "bg-orange-50/20"
                        : "bg-white"
                      : "bg-gray-50/40 hover:bg-gray-50",
                  ].join(" ")}
                  id={`repair-item-${item.id}`}
                  key={item.id}
                  tabIndex={-1}
                >
                  <span
                    className={[
                      "relative z-20 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                      checked
                        ? showsPartOrderStatus && item.partOrderStatus === "TO_ORDER"
                          ? "bg-orange-50 text-orange-700"
                          : "bg-avis-blue-surface text-avis-blue"
                        : "bg-gray-100 text-gray-500",
                    ].join(" ")}
                  >
                    <input
                      aria-label={`Retenir ${item.vehiclePart.name}`}
                      checked={checked}
                      className="h-5 w-5 shrink-0 accent-avis-blue"
                      disabled={!canEditAssignment}
                      type="checkbox"
                      onChange={() => toggleItem(item.id)}
                    />
                  </span>
                  {item.photos?.length ? (
                    <button
                      aria-label={`Voir les ${item.photos.length} photo${item.photos.length > 1 ? "s" : ""} de ${item.vehiclePart.name}`}
                      className="group relative h-12 w-16 shrink-0 overflow-hidden rounded-md border border-gray-200 bg-gray-100 shadow-sm"
                      type="button"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setPhotoGallery({
                          photos: item.photos ?? [],
                          index: 0,
                          title: item.vehiclePart.name,
                        });
                      }}
                    >
                      <img
                        alt={`Degat ${item.vehiclePart.name}`}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                        decoding="async"
                        loading="lazy"
                        src={cloudinaryThumbnailUrl(item.photos[0], 240)}
                      />
                      <span className="absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/20" />
                      <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/65 text-white opacity-0 transition-opacity group-hover:opacity-100">
                        <Maximize2 className="h-3 w-3" />
                      </span>
                      <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1.5 py-1 text-center text-[10px] font-semibold leading-none text-white">
                        {item.photos.length} photo{item.photos.length > 1 ? "s" : ""}
                      </span>
                    </button>
                  ) : null}
                  <div className="min-w-0 flex-1 2xl:grid 2xl:grid-cols-[minmax(0,.9fr)_minmax(0,1fr)_minmax(0,1fr)] 2xl:items-center 2xl:gap-4">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold leading-5 text-gray-950">{item.vehiclePart.name}</p>
                      <p className="text-xs leading-4 text-gray-500">
                        {item.repairType.name}
                      </p>
                      {item.comment?.trim() ? <p className="mt-1 text-xs text-gray-500">{item.comment}</p> : null}
                      {!isActive ? (
                        <p className="mt-1 text-xs font-medium text-gray-600">{item.operationalStatus === "IMPOSSIBLE" ? "Réparation impossible" : "Réparation annulée"}</p>
                      ) : null}
                      {isActive && item.decisionStatus === "FORBIDDEN" ? (
                        <p className="mt-1 text-xs font-medium text-red-700">Réparation interdite : elle doit être décochée pour finaliser.</p>
                      ) : null}
                    </div>

                    {checked ? (
                      <div className="mt-3 min-w-0 xl:mt-0">
                        <p className="mb-1 text-[11px] font-medium leading-4 text-gray-500">Intervention</p>
                        {!executionMode || isEditingExecutionMode ? (
                          <>
                            <div className="flex flex-wrap gap-2" role="group" aria-label={`Lieu de l'intervention pour ${item.vehiclePart.name}`}>
                              <Button
                                aria-pressed={executionMode === "ON_SITE"}
                                className={`min-h-10 px-2.5 text-xs ${executionMode === "ON_SITE" ? "border-avis-blue bg-avis-blue text-white hover:bg-avis-blue-dark" : ""}`}
                                disabled={!canEditAssignment}
                                size="sm"
                                type="button"
                                variant="outline"
                                onClick={() => selectExecutionMode(item.id, "ON_SITE")}
                              >
                                <Wrench className="h-3.5 w-3.5" />
                                Sur place
                              </Button>
                              <Button
                                aria-pressed={executionMode === "EXTERNAL_PROVIDER"}
                                className={`min-h-10 px-2.5 text-xs ${executionMode === "EXTERNAL_PROVIDER" ? "border-avis-blue bg-avis-blue text-white hover:bg-avis-blue-dark" : ""}`}
                                disabled={!canEditAssignment || isAtProvider}
                                size="sm"
                                type="button"
                                variant="outline"
                                onClick={() => selectExecutionMode(item.id, "EXTERNAL_PROVIDER")}
                              >
                                <CarFront className="h-3.5 w-3.5" />
                                Chez un prestataire
                              </Button>
                            </div>
                            {!executionMode ? (
                              <p className="mt-1.5 text-xs font-medium text-amber-700">Choisis un lieu avant de valider.</p>
                            ) : null}
                          </>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-avis-blue-surface px-2 py-1 text-xs font-medium text-avis-blue ring-1 ring-avis-blue/12">
                              {executionMode === "ON_SITE" ? <Wrench className="h-3.5 w-3.5" /> : <CarFront className="h-3.5 w-3.5" />}
                              {executionMode === "ON_SITE" ? "Sur place" : "Chez un prestataire"}
                            </span>
                            {canEditAssignment ? (
                              <Button
                                aria-label={`Modifier le lieu d'intervention de ${item.vehiclePart.name}`}
                                className="h-7 w-7 p-0 text-gray-500"
                                size="icon"
                                title="Modifier le lieu"
                                type="button"
                                variant="ghost"
                                onClick={() => editExecutionMode(item.id)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            ) : null}
                          </div>
                        )}
                      </div>
                    ) : <div />}

                    <div className="mt-3 min-w-0 xl:mt-0">
                      {showsOnSiteStatus || showsPartOrderStatus ? (
                        <>
                          <p className="mb-1 text-[11px] font-medium leading-4 text-gray-500">État</p>
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={[
                                "inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium",
                                isPartOrderPending
                                  ? "bg-orange-50 text-orange-700"
                                  : isOnSitePending
                                    ? "bg-amber-50 text-amber-900"
                                    : "bg-emerald-50 text-emerald-800",
                              ].join(" ")}
                            >
                              {isPartOrderPending ? (
                                <Package className="h-3.5 w-3.5" />
                              ) : isOnSitePending ? (
                                <Clock className="h-3.5 w-3.5" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                              {isPartOrderPending
                                ? "A commander"
                                : isOnSitePending
                                  ? "À terminer"
                                  : isOnSiteCompleted
                                    ? "Terminée"
                                    : "Pièce commandée"}
                            </span>

                            {!isReadOnly && isPartOrderPending ? (
                              <Button
                                className="h-8 px-2.5 text-xs"
                                disabled={partOrderSavingId === item.id}
                                size="sm"
                                type="button"
                                onClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  void updatePartOrder(item, "ORDERED");
                                }}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {partOrderSavingId === item.id ? "Mise à jour..." : "Marquer commandée"}
                              </Button>
                            ) : null}

                            {!isReadOnly && !isPartOrderPending && isOnSitePending ? (
                              <Button
                                className="h-8 px-2.5 text-xs"
                                disabled={executionSavingId === item.id || isSelectionChanged}
                                size="sm"
                                type="button"
                                onClick={() => void updateExecutionStatus(item)}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {executionSavingId === item.id ? "Mise à jour..." : "Marquer terminée"}
                              </Button>
                            ) : null}

                            {!isReadOnly && (isPartOrdered || isOnSiteCompleted) ? (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    aria-label={`Actions secondaires pour ${item.vehiclePart.name}`}
                                    className="h-8 w-8 p-0 text-gray-500"
                                    size="icon"
                                    title="Actions secondaires"
                                    type="button"
                                    variant="ghost"
                                  >
                                    <MoreHorizontal className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  {isPartOrdered ? (
                                    <DropdownMenuItem
                                      disabled={partOrderSavingId === item.id}
                                      onSelect={() => void updatePartOrder(item, "TO_ORDER")}
                                    >
                                      <Package className="h-4 w-4" />
                                      Remettre à commander
                                    </DropdownMenuItem>
                                  ) : null}
                                  {isOnSiteCompleted ? (
                                    <DropdownMenuItem
                                      disabled={executionSavingId === item.id || isSelectionChanged}
                                      onSelect={() => void updateExecutionStatus(item)}
                                    >
                                      <Clock className="h-4 w-4" />
                                      Remettre à faire
                                    </DropdownMenuItem>
                                  ) : null}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            ) : null}
                          </div>
                          {isOnSitePending && isSelectionChanged ? (
                            <p className="mt-1.5 text-xs text-amber-700">Enregistre la sélection avant de mettre à jour la réparation.</p>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="m-4 rounded-md border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
            {isClosedWithoutDamage
              ? "Aucun dégât relevé lors du contrôle."
              : "Aucun dégât relevé. Tu peux clôturer le dossier."}
          </p>
        )}

        {canSave ? (
          <div className="fixed inset-x-0 bottom-0 z-40 flex flex-col gap-2 border-t border-gray-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-3px_16px_rgba(0,0,0,0.06)] md:sticky md:bottom-0 md:z-10 md:flex-row md:items-center md:justify-between md:px-5">
            {blockers.length ? (
              <div aria-live="polite" className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-amber-900">
                {blockers.map((blocker) => (
                  <button className="text-left font-medium underline underline-offset-2" key={blocker.items[0].id} type="button" onClick={() => focusRepair(blocker.items[0].id)}>
                    {blocker.label(blocker.items.length)}
                  </button>
                ))}
              </div>
            ) : <span />}
            <Button className="min-h-11 w-full md:w-auto" disabled={isSaving || blockers.length > 0} type="button" onClick={() => {
              if (willCloseWithoutIntervention && items.length) {
                confirmationRef.current?.showModal();
              } else {
                void saveSelection();
              }
            }}>
              {isSaving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CheckSquare2 className="h-4 w-4" />}
              {isSaving ? "Enregistrement…" : willCloseWithoutIntervention
                ? items.length ? "Clôturer sans intervention" : "Clôturer sans dégât"
                : isSummaryPending ? "Valider la synthèse" : "Enregistrer la sélection"}
            </Button>
          </div>
        ) : null}
      </CardContent>
      {photoGallery?.photos.length ? (
        <DamagePhotoGallery
          index={photoGallery.index}
          photos={photoGallery.photos}
          title={photoGallery.title}
          onClose={() => setPhotoGallery(null)}
          onIndexChange={(index) => setPhotoGallery((current) => (current ? { ...current, index } : current))}
        />
      ) : null}
      <dialog aria-labelledby="close-without-intervention-title" className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-white p-5 text-gray-950 shadow-xl backdrop:bg-black/50" ref={confirmationRef}>
        <h2 className="text-lg font-semibold" id="close-without-intervention-title">Clôturer sans intervention ?</h2>
        <p className="mt-2 text-sm text-gray-600">Les dégâts et les photos resteront enregistrés. Aucune réparation ne sera retenue.</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => confirmationRef.current?.close()}>Revenir à la synthèse</Button>
          <Button type="button" onClick={() => {
            confirmationRef.current?.close();
            void saveSelection();
          }}>Confirmer la clôture</Button>
        </div>
      </dialog>
    </Card>
  );
}

export function VehicleCheckTimingSummary({ vehicleCheck }: { vehicleCheck: VehicleCheck }) {
  const controlCompletedAt = vehicleCheck.fieldCompletedAt;
  if (!controlCompletedAt) return null;

  const summaryFinalizedAt = vehicleCheck.summaryFinalizedAt;
  const completedAt = vehicleCheck.completedAt;
  const now = new Date();
  const selectedItems = (vehicleCheck.items ?? []).filter(
    (item) => item.selectedForSummary && item.operationalStatus === "ACTIVE",
  );
  const onSiteItems = selectedItems.filter((item) => item.executionMode === "ON_SITE");
  const completedOnSiteItems = onSiteItems.filter((item) => item.executionCompletedAt);
  const latestOnSiteCompletion = latestDate(
    completedOnSiteItems.map((item) => item.executionCompletedAt),
  );
  const externalItems = selectedItems.filter(
    (item) => item.executionMode === "EXTERNAL_PROVIDER",
  );
  const providerDepositAt = vehicleCheck.publicShare?.takenInChargeAt;
  const providerRecoveredAt = vehicleCheck.publicShare?.vehicleRecoveredAt;
  const totalDurationEnd = completedAt ?? now;
  const latestInterventionAt = latestDate([
    latestOnSiteCompletion,
    providerRecoveredAt,
  ]);
  const timingCardCount =
    3 + (onSiteItems.length ? 1 : 0) + (externalItems.length ? 1 : 0);
  const timingGridClass =
    timingCardCount === 5
      ? "xl:grid-cols-5"
      : timingCardCount === 4
        ? "xl:grid-cols-4"
        : "xl:grid-cols-3";
  const summaryDuration = summaryFinalizedAt
    ? formatElapsedDuration(controlCompletedAt, summaryFinalizedAt)
    : null;
  const totalDuration = formatElapsedDuration(controlCompletedAt, totalDurationEnd);

  return (
    <details className="group border-t border-gray-200 bg-white">
      <summary className="flex cursor-pointer list-none flex-col gap-2 px-5 py-3 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gray-500 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-white text-avis-blue shadow-sm ring-1 ring-gray-200">
            <Clock className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-950">Délais du dossier</p>
            <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-500">
              <span>
                Contrôle → Synthèse :{" "}
                <strong className="font-semibold text-gray-800">
                  {summaryDuration ?? "En attente"}
                </strong>
              </span>
              <span>
                {completedAt ? "Durée totale" : "Dossier ouvert"} :{" "}
                <strong className="font-semibold text-gray-800">{totalDuration}</strong>
              </span>
            </p>
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-2 self-end rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-semibold text-gray-700 shadow-sm transition group-hover:border-gray-400 sm:self-auto">
          <span className="group-open:hidden">Voir les délais</span>
          <span className="hidden group-open:inline">Masquer</span>
          <ChevronDown className="h-4 w-4 transition-transform duration-200 group-open:rotate-180" />
        </span>
      </summary>

      <div className="border-t border-gray-200 bg-gray-50/70 px-4 py-3">
        <div className={`grid gap-2 sm:grid-cols-2 ${timingGridClass}`}>
          <TimingCard
            date={controlCompletedAt}
            detail="Point de départ du suivi"
            label="Contrôle terminé"
            tone="success"
          />
          <TimingCard
            date={summaryFinalizedAt}
            detail={
              summaryFinalizedAt
                ? `${formatElapsedDuration(controlCompletedAt, summaryFinalizedAt)} après le contrôle`
                : `En attente depuis ${formatElapsedDuration(controlCompletedAt, now)}`
            }
            label="Synthèse"
            tone={summaryFinalizedAt ? "success" : "pending"}
          />

          {onSiteItems.length ? (
            <TimingCard
              date={latestOnSiteCompletion}
              detail={
                latestOnSiteCompletion && summaryFinalizedAt
                  ? `${formatElapsedDuration(summaryFinalizedAt, latestOnSiteCompletion)} après la synthèse`
                  : summaryFinalizedAt
                    ? `En cours depuis ${formatElapsedDuration(summaryFinalizedAt, now)}`
                    : "En attente de la synthèse"
              }
              label="Interventions sur place"
              status={`${completedOnSiteItems.length}/${onSiteItems.length} terminée${onSiteItems.length > 1 ? "s" : ""}`}
              tone={
                completedOnSiteItems.length === onSiteItems.length ? "success" : "pending"
              }
            />
          ) : null}

          {externalItems.length ? (
            <ProviderTimingCard
              depositAt={providerDepositAt}
              recoveredAt={providerRecoveredAt}
              repairCount={externalItems.length}
              summaryFinalizedAt={summaryFinalizedAt}
            />
          ) : null}

          <TimingCard
            date={completedAt}
            detail={
              completedAt
                ? [
                    `${formatElapsedDuration(controlCompletedAt, completedAt)} depuis le contrôle`,
                    latestInterventionAt
                      ? `${formatElapsedDuration(latestInterventionAt, completedAt)} après la dernière intervention`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : `Dossier ouvert depuis ${formatElapsedDuration(controlCompletedAt, now)}`
            }
            label="Dossier terminé"
            tone={completedAt ? "success" : "pending"}
          />
        </div>
      </div>
    </details>
  );
}

function ProviderTimingCard({
  depositAt,
  recoveredAt,
  repairCount,
  summaryFinalizedAt,
}: {
  depositAt?: string | null;
  recoveredAt?: string | null;
  repairCount: number;
  summaryFinalizedAt?: string | null;
}) {
  return (
    <div
      className={[
        "rounded-lg border bg-white p-3",
        recoveredAt
          ? "border-emerald-200"
          : depositAt
            ? "border-avis-blue/20"
            : "border-amber-200",
      ].join(" ")}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-gray-950">Chez le prestataire</p>
        <span
          className={[
            "mt-0.5 h-2 w-2 shrink-0 rounded-full",
            recoveredAt ? "bg-emerald-500" : depositAt ? "bg-avis-blue" : "bg-amber-400",
          ].join(" ")}
        />
      </div>
      <p className="mt-1 text-[11px] font-medium text-gray-500">
        {repairCount} réparation{repairCount > 1 ? "s" : ""}
      </p>
      {depositAt ? (
        <div className="mt-2 space-y-1.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <span className="text-gray-500">Déposé</span>
            <span className="text-right font-medium text-gray-800">
              {formatTimingDate(depositAt)}
            </span>
          </div>
          {summaryFinalizedAt ? (
            <p className="text-[11px] text-gray-500">
              {formatElapsedDuration(summaryFinalizedAt, depositAt)} après la synthèse
            </p>
          ) : null}
          <div className="flex items-start justify-between gap-2 border-t border-gray-100 pt-1.5">
            <span className="text-gray-500">{recoveredAt ? "Récupéré" : "Chez le prestataire"}</span>
            <span className="text-right font-medium text-gray-800">
              {recoveredAt ? formatTimingDate(recoveredAt) : "En cours"}
            </span>
          </div>
          <p className="text-[11px] text-gray-500">
            {recoveredAt
              ? `${formatElapsedDuration(depositAt, recoveredAt)} chez le prestataire`
              : `Depuis ${formatElapsedDuration(depositAt, new Date())}`}
          </p>
        </div>
      ) : (
        <p className="mt-2 text-xs text-amber-800">
          {summaryFinalizedAt
            ? `Dépôt à confirmer depuis ${formatElapsedDuration(summaryFinalizedAt, new Date())}`
            : "En attente de la synthèse"}
        </p>
      )}
    </div>
  );
}

function TimingCard({
  date,
  detail,
  label,
  status,
  tone,
}: {
  date?: string | null;
  detail: string;
  label: string;
  status?: string;
  tone: "pending" | "success";
}) {
  return (
    <div
      className={[
        "rounded-lg border bg-white p-3",
        tone === "success" ? "border-emerald-200" : "border-amber-200",
      ].join(" ")}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-gray-950">{label}</p>
        <span
          className={[
            "mt-0.5 h-2 w-2 shrink-0 rounded-full",
            tone === "success" ? "bg-emerald-500" : "bg-amber-400",
          ].join(" ")}
        />
      </div>
      <p className="mt-2 text-sm font-semibold text-gray-900">
        {date ? formatTimingDate(date) : status ?? "En attente"}
      </p>
      {status && date ? <p className="mt-0.5 text-xs text-gray-600">{status}</p> : null}
      <p className="mt-1 text-[11px] leading-4 text-gray-500">{detail}</p>
    </div>
  );
}

function latestDate(values: Array<string | null | undefined>) {
  const timestamps = values
    .filter((value): value is string => Boolean(value))
    .map((value) => new Date(value).getTime())
    .filter(Number.isFinite);

  if (!timestamps.length) return null;
  return new Date(Math.max(...timestamps)).toISOString();
}

function formatTimingDate(value: string | Date) {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatElapsedDuration(start: string | Date, end: string | Date) {
  const elapsedMinutes = Math.max(
    0,
    Math.floor((new Date(end).getTime() - new Date(start).getTime()) / 60_000),
  );

  if (elapsedMinutes < 1) return "moins d’une minute";

  const days = Math.floor(elapsedMinutes / 1_440);
  const hours = Math.floor((elapsedMinutes % 1_440) / 60);
  const minutes = elapsedMinutes % 60;
  const parts: string[] = [];

  if (days) parts.push(`${days} j`);
  if (hours) parts.push(`${hours} h`);
  if (minutes && parts.length < 2) parts.push(`${minutes} min`);

  return parts.slice(0, 2).join(" ");
}
