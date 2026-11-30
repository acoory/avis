import Link from "next/link";
import { CheckCircle2, Eye, Pencil, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DecisionBadge, VehicleCheckStatusBadge } from "@/components/business/decision-badge";
import { VehicleCheckDeleteDialog } from "@/components/business/vehicle-check-delete-dialog";
import { VehicleRecoveredDialog } from "@/components/business/vehicle-recovered-dialog";
import { DataTable } from "@/components/dashboard/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cloudinaryOriginalUrl, cloudinaryThumbnailUrl } from "@/lib/damage-photo";
import { formatDate, formatLicensePlate, formatMoney } from "@/lib/format";
import { businessService } from "@/services/business.service";
import { VehicleCheck, VehicleCheckItem, VehicleCheckItemOperationalStatus } from "@/types/business";

type VehicleCheckTableProps = {
  dateRange?: { dateFrom?: string; dateTo?: string };
  isLoading?: boolean;
  vehicleChecks: VehicleCheck[];
  onDateFilterChange?: (range: { dateFrom?: string; dateTo?: string }) => void;
  onDeleted?: (vehicleCheck: VehicleCheck) => void;
  onUpdated?: (vehicleCheck: VehicleCheck) => void;
  serverPagination?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (pageSize: number) => void;
    onSearchChange: (search: string) => void;
    onSortChange: (column: string, direction: "asc" | "desc") => void;
  };
};

export function VehicleCheckTable({
  dateRange,
  isLoading = false,
  vehicleChecks,
  onDateFilterChange,
  onDeleted,
  onUpdated,
  serverPagination,
}: VehicleCheckTableProps) {
  const [vehicleCheckToDelete, setVehicleCheckToDelete] = useState<VehicleCheck | null>(null);
  const [vehicleCheckToRecover, setVehicleCheckToRecover] = useState<VehicleCheck | null>(null);

  return (
    <>
      <DataTable
        data={vehicleChecks}
        initialSort={{ column: "checkDate", direction: "desc" }}
        dateFilter={{
          label: "Date",
          getValue: (check) => check.checkDate,
          mode: onDateFilterChange ? "server" : "client",
          value: dateRange,
          onChange: onDateFilterChange,
        }}
        emptyMessage="Aucun controle pour le moment."
        minWidth={880}
        isLoading={isLoading}
        showSearch={false}
        serverPagination={serverPagination}
        mobileCard={(check) => (
          <VehicleCheckMobileCard
            check={check}
            onDelete={() => setVehicleCheckToDelete(check)}
            onRecover={() => setVehicleCheckToRecover(check)}
          />
        )}
        columns={[
          {
            id: "checkNumber",
            header: "Controle",
            className: "px-4 py-3 font-medium text-gray-950",
            cell: (check) => (
              <div className="min-w-0">
                <Link
                  className="font-semibold text-avis-blue underline-offset-4 hover:underline"
                  href={`/dashboard/vehicle-checks/${check.id}`}
                >
                  {check.checkNumber}
                </Link>
                <p className="mt-1 text-xs font-medium text-gray-500">{formatDate(check.checkDate)}</p>
              </div>
            ),
            sortValue: (check) => check.checkNumber,
            searchValue: (check) => `${check.checkNumber} ${formatDate(check.checkDate)}`,
          },
          {
            id: "licensePlate",
            header: "Vehicule",
            className: "px-4 py-3 text-gray-900",
            cell: (check) => (
              <div className="min-w-0">
                <p className="font-semibold">
                  {formatLicensePlate(
                    check.licensePlate,
                    check.licensePlateCountry,
                    check.licensePlateRaw,
                  )}
                </p>
                <p className="mt-1 truncate text-xs font-medium text-gray-500">
                  {check.manufacturer?.name ?? "-"}{check.vehicleModel?.name ? ` · ${check.vehicleModel.name}` : ""}
                </p>
              </div>
            ),
            sortValue: (check) => check.licensePlate,
            searchValue: (check) =>
              `${check.licensePlate} ${check.licensePlateRaw ?? ""} ${check.manufacturer?.name ?? ""} ${check.vehicleModel?.name ?? ""} ${formatLicensePlate(
                check.licensePlate,
                check.licensePlateCountry,
                check.licensePlateRaw,
              )}`,
          },
          {
            id: "city",
            header: "Ville",
            cell: (check) => check.city,
            sortValue: (check) => check.city,
            searchValue: (check) => check.city,
          },
          {
            id: "totalInternalSavingAmount",
            header: "Economie",
            cell: (check) => check.mode === "SIMPLE" ? "—" : (
              <div>
                <p className="font-semibold text-gray-900">{formatMoney(check.totalInternalSavingAmount)}</p>
                <p className="mt-1 text-xs font-medium text-gray-500">reference</p>
              </div>
            ),
            sortValue: (check) => Number(check.totalInternalSavingAmount),
            searchValue: (check) => check.totalInternalSavingAmount,
          },
          {
            id: "status",
            header: "Statut",
            cell: (check) => (
              <VehicleCheckStatusBadge
                items={check.items}
                mode={check.mode}
                publicShare={check.publicShare}
                status={check.status}
                workflowStage
              />
            ),
            sortValue: (check) => workflowStatusText(check),
            searchValue: (check) => workflowStatusText(check),
          },
          {
            id: "partOrders",
            header: "Commandes",
            cell: (check) => check.mode === "SIMPLE" ? "—" : <PartOrderSummaryBadge vehicleCheck={check} />,
            sortValue: (check) => partOrderSummary(check).toOrder,
            searchValue: (check) => partOrderSummaryText(check),
          },
          {
            id: "publicShare",
            header: "Prestataire",
            cell: (check) => check.mode === "SIMPLE" ? "—" : <PublicShareStatusBadge vehicleCheck={check} />,
            sortValue: (check) =>
              check.status === "CLOSED_NO_DAMAGE"
                ? 4
                : check.publicShare?.vehicleRecoveredAt
                  ? 3
                  : check.publicShare?.takenInChargeAt
                    ? 2
                    : check.publicShare
                      ? 1
                      : 0,
            searchValue: (check) =>
              check.status === "CLOSED_NO_DAMAGE"
                ? "Non requis"
                : check.publicShare?.vehicleRecoveredAt
                ? "Recupere"
                : check.publicShare?.takenInChargeAt
                  ? "Chez le prestataire"
                  : check.publicShare
                    ? "Depot a confirmer"
                  : "Non envoye",
          },
          {
            id: "actions",
            header: "Actions",
            className: "px-4 py-3",
            cell: (check) => (
              <div className="flex flex-nowrap gap-1.5">
                {check.status === "SUMMARY_READY" && hasExternalProviderRepairs(check) && check.publicShare?.takenInChargeAt && !check.publicShare.vehicleRecoveredAt ? (
                  <Button
                    aria-label={`Marquer le vehicule ${formatLicensePlate(
                      check.licensePlate,
                      check.licensePlateCountry,
                      check.licensePlateRaw,
                    )} comme recupere`}
                    className="h-9 w-9 border-avis-blue/20 px-0 text-avis-blue hover:bg-avis-blue-surface hover:text-avis-blue"
                    size="sm"
                    title="Marquer recupere"
                    type="button"
                    variant="outline"
                    onClick={() => setVehicleCheckToRecover(check)}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                  </Button>
                ) : null}
                <Button
                  asChild
                  className="h-9 w-9 border-avis-blue/20 px-0 text-avis-blue hover:bg-avis-blue-surface hover:text-avis-blue"
                  size="sm"
                  title="Detail"
                  variant="outline"
                >
                  <Link
                    aria-label={`Voir le controle ${check.checkNumber}`}
                    href={`/dashboard/vehicle-checks/${check.id}`}
                  >
                    <Eye className="h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  aria-label={`Supprimer le vehicule ${formatLicensePlate(
                    check.licensePlate,
                    check.licensePlateCountry,
                    check.licensePlateRaw,
                  )}`}
                  className="h-9 w-9 border-red-200 px-0 text-red-600 hover:bg-red-50 hover:text-red-700"
                  size="sm"
                  title="Supprimer"
                  type="button"
                  variant="outline"
                  onClick={() => setVehicleCheckToDelete(check)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ),
          },
        ]}
      />
      <VehicleCheckDeleteDialog
        open={Boolean(vehicleCheckToDelete)}
        vehicleCheck={vehicleCheckToDelete}
        onOpenChange={(open) => {
          if (!open) {
            setVehicleCheckToDelete(null);
          }
        }}
        onDeleted={onDeleted}
      />
      <VehicleRecoveredDialog
        open={Boolean(vehicleCheckToRecover)}
        vehicleCheck={vehicleCheckToRecover}
        onOpenChange={(open) => {
          if (!open) {
            setVehicleCheckToRecover(null);
          }
        }}
        onRecovered={(updated) => {
          setVehicleCheckToRecover(null);
          onUpdated?.(updated);
        }}
      />
    </>
  );
}

function VehicleCheckMobileCard({
  check,
  onDelete,
  onRecover,
}: {
  check: VehicleCheck;
  onDelete: () => void;
  onRecover: () => void;
}) {
  const canRecover = Boolean(
    check.status === "SUMMARY_READY" &&
      check.publicShare &&
      check.publicShare.takenInChargeAt &&
      !check.publicShare.vehicleRecoveredAt,
  );
  const vehicleLabel = formatLicensePlate(
    check.licensePlate,
    check.licensePlateCountry,
    check.licensePlateRaw,
  );

  return (
    <article className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            className="block truncate text-base font-bold text-avis-blue underline-offset-4 hover:underline"
            href={`/dashboard/vehicle-checks/${check.id}`}
          >
            {vehicleLabel}
          </Link>
          <p className="mt-1 text-xs font-semibold text-gray-500">{check.checkNumber}</p>
        </div>
        <VehicleCheckStatusBadge
          items={check.items}
          mode={check.mode}
          publicShare={check.publicShare}
          status={check.status}
          workflowStage
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <MobileDetail label="Date" value={formatDate(check.checkDate)} />
        <MobileDetail label="Ville" value={check.city || "-"} />
        <MobileDetail label="Constructeur" value={check.manufacturer?.name ?? "-"} />
        {check.mode === "SIMPLE" ? <MobileDetail label="Mode" value="Contrôle simple" /> : <div>
          <p className="text-[10px] font-bold uppercase text-gray-500">Prestataire</p>
          <div className="mt-1">
            <PublicShareStatusBadge vehicleCheck={check} />
          </div>
        </div>}
      </div>

      <div className="mt-3 flex flex-wrap gap-2 border-t border-gray-100 pt-3">
        {canRecover ? (
          <Button className="h-9 flex-1 border-avis-blue/20 text-avis-blue hover:bg-avis-blue-surface" size="sm" type="button" variant="outline" onClick={onRecover}>
            <CheckCircle2 className="h-4 w-4" />
            Recuperer
          </Button>
        ) : null}
        <Button asChild className="h-9 flex-1 border-avis-blue/20 text-avis-blue hover:bg-avis-blue-surface" size="sm" variant="outline">
          <Link href={`/dashboard/vehicle-checks/${check.id}`}>
            <Eye className="h-4 w-4" />
            Detail
          </Link>
        </Button>
        <Button className="h-9 flex-1 border-red-200 text-red-600 hover:bg-red-50" size="sm" type="button" variant="outline" onClick={onDelete}>
          <Trash2 className="h-4 w-4" />
          Supprimer
        </Button>
      </div>
    </article>
  );
}

function MobileDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase text-gray-500">{label}</p>
      <p className="mt-1 truncate font-semibold text-gray-900" title={value}>
        {value}
      </p>
    </div>
  );
}

export function RepairItemsTable({
  vehicleCheck,
  onOperationalStatusUpdated,
  onPartOrderUpdated,
}: {
  vehicleCheck: VehicleCheck;
  onOperationalStatusUpdated?: (item: VehicleCheckItem) => void;
  onPartOrderUpdated?: (item: VehicleCheckItem) => void;
}) {
  const [selectedItem, setSelectedItem] = useState<VehicleCheckItem | null>(null);
  const selectedCurrentItem = selectedItem
    ? vehicleCheck.items?.find((item) => item.id === selectedItem.id) ?? selectedItem
    : null;
  const canEditOperationalStatus = Boolean(onOperationalStatusUpdated);

  function openItemSheet(item: VehicleCheckItem) {
    if (canEditOperationalStatus) {
      setSelectedItem(item);
    }
  }

  function handleOperationalStatusUpdated(updatedItem: VehicleCheckItem) {
    setSelectedItem(updatedItem);
    onOperationalStatusUpdated?.(updatedItem);
  }

  return (
    <>
      <DataTable
        data={vehicleCheck.items ?? []}
        emptyMessage="Aucune reparation sur ce controle."
        minWidth={1280}
        columns={[
          {
            id: "vehiclePart",
            header: "Element",
            className: "px-4 py-3 font-medium text-gray-950",
            cell: (item) => (
              <span className="scroll-mt-20 rounded-sm transition" id={`repair-${item.id}`}>
                <RepairItemOpenButton
                  canOpen={canEditOperationalStatus}
                  label={item.vehiclePart.name}
                  onClick={() => openItemSheet(item)}
                />
              </span>
            ),
            sortValue: (item) => item.vehiclePart.name,
            searchValue: (item) => item.vehiclePart.name,
          },
          {
            id: "repairType",
            header: "Reparation",
            cell: (item) => (
              <RepairItemOpenButton
                canOpen={canEditOperationalStatus}
                label={item.repairType.name}
                onClick={() => openItemSheet(item)}
              />
            ),
            sortValue: (item) => item.repairType.name,
            searchValue: (item) => `${item.repairType.name} ${item.vehiclePart.name}`,
          },
          {
            id: "decisionStatus",
            header: "Decision",
            cell: (item) => <DecisionBadge status={item.decisionStatus} />,
            sortValue: (item) => item.decisionStatus,
            searchValue: (item) => item.decisionStatus,
          },
          {
            id: "operationalStatus",
            header: "Statut réparation",
            cell: (item) => (
              <OperationalStatusCell
                item={item}
                onOpen={canEditOperationalStatus ? () => openItemSheet(item) : undefined}
              />
            ),
            sortValue: (item) => item.operationalStatus,
            searchValue: (item) => operationalStatusLabels[item.operationalStatus],
          },
          {
            id: "decisionMessage",
            header: "Message",
            cell: (item) => item.decisionMessage ?? "-",
            sortValue: (item) => item.decisionMessage,
            searchValue: (item) => item.decisionMessage,
          },
          {
            id: "comment",
            header: "Commentaire",
            cell: (item) => (item.comment?.trim() ? item.comment : "-"),
            sortValue: (item) => item.comment,
            searchValue: (item) => item.comment,
          },
          {
            id: "photos",
            header: "Photos",
            cell: (item) =>
              item.photos?.length ? (
                <div className="flex items-center gap-1.5">
                  {item.photos.slice(0, 2).map((photo) => (
                    <a
                      className="block h-9 w-9 overflow-hidden rounded-md border border-gray-200"
                      href={cloudinaryOriginalUrl(photo)}
                      key={photo.publicId}
                      rel="noreferrer"
                      target="_blank"
                    >
                      <img
                        alt="Degat"
                        className="h-full w-full object-cover"
                        src={cloudinaryThumbnailUrl(photo, 160)}
                      />
                    </a>
                  ))}
                  {item.photos.length > 2 ? (
                    <span className="text-xs font-medium text-gray-500">+{item.photos.length - 2}</span>
                  ) : null}
                </div>
              ) : (
                "-"
              ),
            sortValue: (item) => item.photos?.length ?? 0,
            searchValue: (item) => item.photos?.length ?? 0,
          },
          {
            id: "partOrder",
            header: "Commande pièce",
            cell: (item) => (
              <PartOrderCell item={item} onPartOrderUpdated={onPartOrderUpdated} />
            ),
            sortValue: (item) => item.partOrderStatus,
            searchValue: (item) => item.partOrderStatus,
          },
        ]}
      />

      {selectedCurrentItem ? (
        <RepairStatusSheet
          item={selectedCurrentItem}
          onClose={() => setSelectedItem(null)}
          onUpdated={handleOperationalStatusUpdated}
        />
      ) : null}
    </>
  );
}

function PartOrderSummaryBadge({ vehicleCheck }: { vehicleCheck: VehicleCheck }) {
  const summary = partOrderSummary(vehicleCheck);

  if (!summary.required) {
    return <span className="rounded-md bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700">Aucune</span>;
  }

  if (summary.toOrder) {
    return (
      <span className="rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">
        {summary.toOrder} à commander
      </span>
    );
  }

  return (
    <span className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
      Commandées
    </span>
  );
}

function PublicShareStatusBadge({ vehicleCheck }: { vehicleCheck: VehicleCheck }) {
  const share = vehicleCheck.publicShare;
  const hasExternalRepairs = hasExternalProviderRepairs(vehicleCheck);

  if (
    vehicleCheck.status === "CLOSED_NO_DAMAGE" ||
    ((vehicleCheck.status === "SUMMARY_READY" || vehicleCheck.status === "COMPLETED") && !hasExternalRepairs && !share?.takenInChargeAt)
  ) {
    return <Badge variant="outline">Non requis</Badge>;
  }

  if (!share) {
    return <Badge variant="outline">Non envoye</Badge>;
  }

  if (share.vehicleRecoveredAt) {
    return (
      <div className="space-y-1">
        <Badge className="bg-avis-blue-surface text-avis-blue">Recupere</Badge>
        <p className="text-xs font-medium text-gray-500">{formatShortDateTime(share.vehicleRecoveredAt)}</p>
        {share.externalRepairContact ? (
          <p className="max-w-40 truncate text-xs font-medium text-gray-500" title={externalRepairContactLabel(share.externalRepairContact)}>
            {externalRepairContactLabel(share.externalRepairContact)}
          </p>
        ) : null}
      </div>
    );
  }

  if (!share.takenInChargeAt) {
    return (
      <div className="space-y-1">
        <Badge variant="outline">Dépôt à confirmer</Badge>
        {share.externalRepairContact ? (
          <p className="max-w-40 truncate text-xs font-medium text-gray-500" title={externalRepairContactLabel(share.externalRepairContact)}>
            {externalRepairContactLabel(share.externalRepairContact)}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <Badge variant="success">Chez prestataire</Badge>
      {share.takenInChargeAt ? (
        <p className="text-xs font-medium text-gray-500">{formatShortDateTime(share.takenInChargeAt)}</p>
      ) : null}
      {share.externalRepairContact ? (
        <p className="max-w-40 truncate text-xs font-medium text-gray-500" title={externalRepairContactLabel(share.externalRepairContact)}>
          {externalRepairContactLabel(share.externalRepairContact)}
        </p>
      ) : null}
    </div>
  );
}

function hasExternalProviderRepairs(vehicleCheck: VehicleCheck) {
  return (vehicleCheck.items ?? []).some(
    (item) =>
      item.selectedForSummary &&
      item.operationalStatus === "ACTIVE" &&
      item.executionMode === "EXTERNAL_PROVIDER",
  );
}

function workflowStatusText(vehicleCheck: VehicleCheck) {
  if (vehicleCheck.mode === "SIMPLE" && vehicleCheck.status === "COMPLETED") return "Contrôle terminé";
  if (vehicleCheck.status !== "SUMMARY_READY") {
    return vehicleCheck.status;
  }

  const selectedItems = (vehicleCheck.items ?? []).filter(
    (item) => item.selectedForSummary && item.operationalStatus === "ACTIVE",
  );
  const onSiteItems = selectedItems.filter((item) => item.executionMode === "ON_SITE");
  const hasExternalRepairs = selectedItems.some((item) => item.executionMode === "EXTERNAL_PROVIDER");
  const labels: string[] = [];

  if (onSiteItems.length) {
    labels.push(
      onSiteItems.every((item) => Boolean(item.executionCompletedAt))
        ? "Sur place terminee"
        : "Reparation sur place",
    );
  }

  if (hasExternalRepairs) {
    labels.push(
      vehicleCheck.publicShare?.vehicleRecoveredAt
        ? "Recupere"
        : vehicleCheck.publicShare?.takenInChargeAt
          ? "Chez prestataire"
          : "Depot a confirmer",
    );
  }

  return labels.join(" ") || vehicleCheck.status;
}

function partOrderSummary(vehicleCheck: VehicleCheck) {
  const items = (vehicleCheck.items ?? []).filter((item) => item.operationalStatus === "ACTIVE");
  const required = items.filter((item) => item.partOrderRequired).length;
  const toOrder = items.filter((item) => item.partOrderStatus === "TO_ORDER").length;
  const ordered = items.filter((item) => item.partOrderStatus === "ORDERED").length;

  return { required, toOrder, ordered };
}

function partOrderSummaryText(vehicleCheck: VehicleCheck) {
  const summary = partOrderSummary(vehicleCheck);
  if (!summary.required) return "Aucune commande";
  if (summary.toOrder) return `${summary.toOrder} commande a passer`;
  return `${summary.ordered} commandees`;
}

const operationalStatusLabels: Record<VehicleCheckItemOperationalStatus, string> = {
  ACTIVE: "Prêt réparation",
  IMPOSSIBLE: "Réparation impossible",
  CANCELLED: "Annulé",
};

function OperationalStatusCell({
  item,
  onOpen,
}: {
  item: VehicleCheckItem;
  onOpen?: () => void;
}) {
  if (!onOpen) {
    return <OperationalStatusBadge status={item.operationalStatus} />;
  }

  return (
    <button
      className="inline-flex items-center gap-2 rounded-md border border-gray-200 bg-white px-2 py-1.5 text-left shadow-sm transition hover:border-avis-blue hover:bg-avis-blue-surface"
      title="Modifier le statut de la réparation"
      type="button"
      onClick={onOpen}
    >
      <OperationalStatusBadge status={item.operationalStatus} />
      <span className="inline-flex items-center gap-1 text-xs font-medium text-avis-blue">
        <Pencil className="h-3.5 w-3.5" />
        Modifier
      </span>
    </button>
  );
}

function OperationalStatusBadge({ status }: { status: VehicleCheckItemOperationalStatus }) {
  if (status === "IMPOSSIBLE") {
    return (
      <span className="inline-flex rounded-md bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700">
        {operationalStatusLabels[status]}
      </span>
    );
  }

  if (status === "CANCELLED") {
    return (
      <span className="inline-flex rounded-md bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700">
        {operationalStatusLabels[status]}
      </span>
    );
  }

  return (
    <span className="inline-flex rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
      {operationalStatusLabels[status]}
    </span>
  );
}

function RepairItemOpenButton({
  canOpen,
  label,
  onClick,
}: {
  canOpen: boolean;
  label: string;
  onClick: () => void;
}) {
  if (!canOpen) {
    return label;
  }

  return (
    <button
      className="text-left font-medium text-gray-950 underline-offset-4 hover:text-avis-blue hover:underline"
      type="button"
      onClick={onClick}
    >
      {label}
    </button>
  );
}

const operationalStatusOptions: Array<{
  value: VehicleCheckItemOperationalStatus;
  label: string;
  description: string;
}> = [
  {
    value: "ACTIVE",
    label: operationalStatusLabels.ACTIVE,
    description: "Compte dans les economies, stats et exports.",
  },
  {
    value: "IMPOSSIBLE",
    label: operationalStatusLabels.IMPOSSIBLE,
    description: "Visible dans le detail, hors calculs et hors export.",
  },
  {
    value: "CANCELLED",
    label: operationalStatusLabels.CANCELLED,
    description: "Visible dans le detail, hors calculs et hors export.",
  },
];

function RepairStatusSheet({
  item,
  onClose,
  onUpdated,
}: {
  item: VehicleCheckItem;
  onClose: () => void;
  onUpdated: (item: VehicleCheckItem) => void;
}) {
  const [status, setStatus] = useState<VehicleCheckItemOperationalStatus>(item.operationalStatus);
  const [comment, setComment] = useState(item.operationalComment ?? "");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setStatus(item.operationalStatus);
    setComment(item.operationalComment ?? "");
  }, [item]);

  async function saveStatus() {
    if (status !== "ACTIVE" && !comment.trim()) {
      toast.error("Ajoute un commentaire pour ce statut.");
      return;
    }

    setIsSaving(true);
    try {
      const updatedItem = await businessService.updateVehicleCheckItemOperationalStatus(item.id, {
        operationalStatus: status,
        operationalComment: comment.trim() || undefined,
      });
      onUpdated(updatedItem);
      toast.success("Statut de la réparation mis à jour.");
    } catch {
      toast.error("Impossible de modifier le statut de la réparation.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40 motion-safe:animate-[vehicle-check-sheet-overlay-in_160ms_ease-out] md:items-stretch md:justify-end">
      <div className="max-h-[94vh] w-full overflow-hidden rounded-t-xl bg-white shadow-xl motion-safe:animate-[vehicle-check-sheet-in_220ms_cubic-bezier(0.22,1,0.36,1)] md:h-full md:max-h-none md:max-w-xl md:rounded-none">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-3 md:px-5">
          <div>
            <h2 className="text-base font-semibold text-gray-950">Détail réparation</h2>
            <p className="mt-1 text-sm text-gray-500">
              {item.vehiclePart.name} · {item.repairType.name}
            </p>
          </div>
          <button
            aria-label="Fermer la fiche reparation"
            className="rounded-md p-2 text-gray-500 hover:bg-gray-100"
            type="button"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[calc(94vh-142px)] overflow-y-auto p-4 md:p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-gray-200 p-3">
              <p className="text-xs font-medium uppercase text-gray-500">Element</p>
              <p className="mt-1 font-medium text-gray-950">{item.vehiclePart.name}</p>
            </div>
            <div className="rounded-md border border-gray-200 p-3">
              <p className="text-xs font-medium uppercase text-gray-500">Reparation</p>
              <p className="mt-1 font-medium text-gray-950">{item.repairType.name}</p>
            </div>
          </div>

          {item.photos?.length ? (
            <div className="mt-4">
              <h3 className="text-sm font-semibold text-gray-950">Photos du degat</h3>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {item.photos.map((photo) => (
                  <a
                    className="aspect-square overflow-hidden rounded-md border border-gray-200 bg-gray-100"
                    href={cloudinaryOriginalUrl(photo)}
                    key={photo.publicId}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <img
                      alt="Degat du vehicule"
                      className="h-full w-full object-cover"
                      src={cloudinaryThumbnailUrl(photo)}
                    />
                  </a>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-4 space-y-2">
            <Label>Statut</Label>
            <div className="grid gap-2">
              {operationalStatusOptions.map((option) => {
                const isSelected = status === option.value;

                return (
                  <button
                    className={[
                      "rounded-md border p-3 text-left transition",
                      isSelected
                        ? "border-avis-blue bg-avis-blue-surface text-avis-blue-dark"
                        : "border-gray-200 bg-white text-gray-700 hover:border-gray-300",
                    ].join(" ")}
                    key={option.value}
                    type="button"
                    onClick={() => setStatus(option.value)}
                  >
                    <span className="font-medium">{option.label}</span>
                    <span className="mt-1 block text-sm text-gray-500">{option.description}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <Label>Commentaire</Label>
            <textarea
              className="min-h-24 w-full rounded-md border border-gray-200 px-3 py-2 text-sm text-gray-950 shadow-sm"
              placeholder="Ex: piece indisponible, dommage non reparable, erreur de saisie..."
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
          </div>

          <div className="mt-5">
            <h3 className="text-sm font-semibold text-gray-950">Historique</h3>
            {item.statusHistories?.length ? (
              <div className="mt-2 divide-y divide-gray-100 rounded-md border border-gray-200">
                {item.statusHistories.map((history) => (
                  <div className="p-3 text-sm" key={history.id}>
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                      <p className="font-medium text-gray-950">
                        {operationalStatusLabels[history.fromStatus]} → {operationalStatusLabels[history.toStatus]}
                      </p>
                      <p className="text-gray-500">{formatDate(history.createdAt)}</p>
                    </div>
                    <p className="mt-1 text-gray-500">
                      {history.user
                        ? `${history.user.firstName} ${history.user.lastName}`
                        : "Utilisateur inconnu"}
                    </p>
                    {history.comment?.trim() ? (
                      <p className="mt-2 rounded-md bg-gray-50 p-2 text-gray-700">{history.comment}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 rounded-md border border-dashed border-gray-200 p-3 text-sm text-gray-500">
                Aucun changement de statut pour le moment.
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-gray-100 bg-white p-3 md:px-5">
          <Button disabled={isSaving} type="button" variant="outline" onClick={onClose}>
            Fermer
          </Button>
          <Button disabled={isSaving} type="button" onClick={saveStatus}>
            {isSaving ? "Enregistrement..." : "Enregistrer"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function PartOrderCell({
  item,
  onPartOrderUpdated,
}: {
  item: VehicleCheckItem;
  onPartOrderUpdated?: (item: VehicleCheckItem) => void;
}) {
  const [isSaving, setIsSaving] = useState(false);

  if (item.operationalStatus !== "ACTIVE") {
    return <span className="text-gray-500">Hors export</span>;
  }

  if (!item.partOrderRequired) {
    return <span className="text-gray-500">Non</span>;
  }

  if (item.partOrderStatus === "ORDERED") {
    return (
      <div className="flex min-w-40 flex-col items-start gap-2 text-sm">
        <span className="inline-flex rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
          Commandée
        </span>
        {onPartOrderUpdated ? (
          <Button disabled={isSaving} size="sm" type="button" variant="outline" onClick={() => updateOrderStatus("TO_ORDER")}>
            {isSaving ? "Mise à jour..." : "Marquer à commander"}
          </Button>
        ) : null}
      </div>
    );
  }

  if (!onPartOrderUpdated) {
    return (
      <span className="inline-flex rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">
        À commander
      </span>
    );
  }

  async function updateOrderStatus(partOrderStatus: "TO_ORDER" | "ORDERED") {
    setIsSaving(true);
    try {
      const updatedItem = await businessService.updatePartOrder(item.id, {
        partOrderRequired: true,
        partOrderStatus,
      });
      onPartOrderUpdated?.(updatedItem);
      toast.success(
        partOrderStatus === "ORDERED"
          ? "Pièce marquée comme commandée."
          : "Pièce remise à commander.",
      );
    } catch {
      toast.error("Impossible de mettre à jour la commande pièce.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="flex min-w-40 flex-col items-start gap-2">
      <span className="inline-flex rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">
        À commander
      </span>
      <Button disabled={isSaving} size="sm" type="button" onClick={() => updateOrderStatus("ORDERED")}>
        {isSaving ? "Confirmation..." : "Marquer commandée"}
      </Button>
    </div>
  );
}

function formatShortDateTime(value: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(value));
}

function externalRepairContactLabel(contact: NonNullable<VehicleCheck["publicShare"]>["externalRepairContact"]) {
  if (!contact) return "";
  return contact.companyName?.trim() || contact.name;
}
