"use client";

import { CarFront, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Copy, Info, Minus, Package, Wrench } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RepairRequestEmailDialog } from "@/components/business/repair-request-email-dialog";
import { SimpleVehicleCheckReport } from "@/components/business/simple-vehicle-check-report";
import { VehicleCheckActions } from "@/components/business/vehicle-check-actions";
import { VehicleRecoveredDialog } from "@/components/business/vehicle-recovered-dialog";
import { RepairItemsTable } from "@/components/business/vehicle-check-table";
import {
  VehicleCheckSummarySelection,
  VehicleCheckTimingSummary,
} from "@/components/business/vehicle-check-summary-selection";
import { LoadingScreen } from "@/components/dashboard/loading-screen";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { formatDate, formatLicensePlate, formatMoney, normalizeLicensePlate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { vehicleCheckClosureLabel } from "@/lib/vehicle-check-workflow";
import { businessService } from "@/services/business.service";
import { VehicleCheck, VehicleCheckItem } from "@/types/business";

export default function VehicleCheckDetailsPage() {
  const params = useParams<{ id: string }>();
  const [vehicleCheck, setVehicleCheck] = useState<VehicleCheck | null>(null);
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [recoveredDialogOpen, setRecoveredDialogOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    void businessService
      .vehicleCheck(params.id)
      .then(setVehicleCheck)
      .finally(() => setIsLoading(false));
  }, [params.id]);

  function handlePartOrderUpdated(updatedItem: VehicleCheckItem) {
    updateItem(updatedItem);
  }

  function handleOperationalStatusUpdated(updatedItem: VehicleCheckItem) {
    updateItem(updatedItem);
    void businessService.vehicleCheck(params.id).then(setVehicleCheck);
  }

  function updateItem(updatedItem: VehicleCheckItem) {
    setVehicleCheck((current) =>
      current
        ? {
            ...current,
            items: current.items?.map((item) =>
              item.id === updatedItem.id
                ? { ...item, ...updatedItem }
                : item,
            ),
          }
        : current,
    );
  }

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!vehicleCheck) {
    return <PageHeader title="Controle introuvable" description="Impossible de charger ce controle." />;
  }

  const formattedLicensePlate = formatLicensePlate(vehicleCheck.licensePlate, vehicleCheck.licensePlateCountry, vehicleCheck.licensePlateRaw);
  if (vehicleCheck.mode === "SIMPLE") {
    const isDraft = vehicleCheck.status === "DRAFT";
    return (
      <>
        <VehicleStickyHeader formattedLicensePlate={formattedLicensePlate} vehicleCheck={vehicleCheck} onUpdated={setVehicleCheck} />
        <div className="mx-auto max-w-[96rem] space-y-4">
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-avis-blue-surface p-4">
            <div>
              <p className="text-xs font-semibold text-avis-blue">Contrôle simple</p>
              <h2 className="mt-1 text-base font-semibold text-slate-950">
                {isDraft ? "Contrôle en cours" : vehicleCheckClosureLabel(vehicleCheck) ?? "Contrôle annulé"}
              </h2>
              {vehicleCheck.completedAt ? <p className="mt-1 text-sm text-slate-600">Terminé le {formatDate(vehicleCheck.completedAt)}</p> : null}
            </div>
            {isDraft ? <Button asChild><Link href={`/dashboard/vehicle-checks/${vehicleCheck.id}/edit`}>Reprendre le contrôle</Link></Button> : null}
          </section>
          <SimpleVehicleCheckReport vehicleCheck={vehicleCheck} />
        </div>
      </>
    );
  }
  const repairCount = vehicleCheck.items?.length ?? 0;
  const externalRepairCount = (vehicleCheck.items ?? []).filter(
    (item) => item.selectedForSummary && item.operationalStatus === "ACTIVE" && item.executionMode === "EXTERNAL_PROVIDER",
  ).length;
  const pendingOnSiteRepairCount = (vehicleCheck.items ?? []).filter(
    (item) =>
      item.selectedForSummary &&
      item.operationalStatus === "ACTIVE" &&
      item.executionMode === "ON_SITE" &&
      !item.executionCompletedAt,
  ).length;
  const pendingPartOrders = (vehicleCheck.items ?? []).filter(
    (item) =>
      item.selectedForSummary &&
      item.operationalStatus === "ACTIVE" &&
      item.partOrderRequired &&
      item.partOrderStatus === "TO_ORDER",
  );
  const pendingPartOrderCount = pendingPartOrders.length;
  const hasPendingProviderDeposit =
    externalRepairCount > 0 && !vehicleCheck.publicShare?.takenInChargeAt;
  const hasPendingVehicleRecovery =
    Boolean(vehicleCheck.publicShare?.takenInChargeAt) && !vehicleCheck.publicShare?.vehicleRecoveredAt;
  const closure = vehicleCheckClosureLabel(vehicleCheck);
  const displaysSummary = vehicleCheck.status === "TO_ANALYZE" || vehicleCheck.status === "SUMMARY_READY" || Boolean(closure);
  const actions = vehicleCheck.status === "SUMMARY_READY" ? [
    ...(pendingPartOrderCount ? [{
      id: "parts",
      content: <PartOrderStatus count={pendingPartOrderCount} itemId={pendingPartOrders[0].id} />,
    }] : []),
    ...(hasPendingProviderDeposit || (hasPendingVehicleRecovery && !pendingPartOrderCount) ? [{
      id: "provider",
      content: (
        <RepairRequestStatus
          pendingPartOrderCount={pendingPartOrderCount}
          vehicleCheck={vehicleCheck}
          onRecoverVehicle={() => setRecoveredDialogOpen(true)}
          onSendRepairRequest={() => setEmailDialogOpen(true)}
        />
      ),
    }] : []),
    ...(pendingOnSiteRepairCount ? [{ id: "on-site", content: <OnSiteRepairStatus vehicleCheck={vehicleCheck} /> }] : []),
  ] : [];
  const [nextAction, ...otherActions] = actions;

  return (
    <>
      <VehicleStickyHeader
        formattedLicensePlate={formattedLicensePlate}
        vehicleCheck={vehicleCheck}
        onUpdated={setVehicleCheck}
      />

      <div className="mx-auto max-w-[96rem] space-y-4">
        <VehicleProgressStepper vehicleCheck={vehicleCheck} />

        <div className="min-w-0 space-y-4">
          {nextAction ? (
            <section aria-labelledby="next-vehicle-action" className="rounded-lg border border-avis-blue/20 bg-white">
              <h2 className="border-b border-avis-blue/12 bg-avis-blue-surface px-4 py-2.5 text-sm font-semibold text-avis-blue-dark" id="next-vehicle-action">
                Prochaine action
              </h2>
              {nextAction.content}
              {otherActions.length ? (
                <details className="group border-t border-gray-100">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-gray-700">
                    Autres actions disponibles
                    <ChevronDown className="h-4 w-4 group-open:rotate-180" />
                  </summary>
                  <div className="divide-y divide-gray-100">
                    {otherActions.map(({ id, content }) => <div key={id}>{content}</div>)}
                  </div>
                </details>
              ) : null}
            </section>
          ) : null}
          {closure ? (
            <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold">{closure}</h2>
                {vehicleCheck.publicShare?.vehicleRecoveredAt ? (
                  <p className="mt-1 text-sm">Véhicule récupéré le {formatDate(vehicleCheck.publicShare.vehicleRecoveredAt)}.</p>
                ) : null}
              </div>
            </div>
          ) : null}

          {displaysSummary ? (
            <VehicleCheckSummarySelection key={vehicleCheck.id} vehicleCheck={vehicleCheck} onUpdated={setVehicleCheck} />
          ) : (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-gray-950">Dégâts relevés</h2>
                  <p className="text-sm text-gray-600">{repairCount ? `${repairCount} dégât${repairCount > 1 ? "s" : ""}` : "Aucun dégât renseigné."}</p>
                </div>
                {vehicleCheck.status === "DRAFT" ? (
                  <Button asChild><Link href={`/dashboard/vehicle-checks/${vehicleCheck.id}/edit`}>Reprendre le contrôle</Link></Button>
                ) : null}
              </div>
              <RepairItemsTable vehicleCheck={vehicleCheck} onOperationalStatusUpdated={handleOperationalStatusUpdated} onPartOrderUpdated={handlePartOrderUpdated} />
            </section>
          )}
        </div>

      </div>

      {vehicleCheck.status === "SUMMARY_READY" && externalRepairCount > 0 ? (
        <RepairRequestEmailDialog open={emailDialogOpen} vehicleCheck={vehicleCheck} onOpenChange={setEmailDialogOpen} onSent={setVehicleCheck} />
      ) : null}
      <VehicleRecoveredDialog
        open={recoveredDialogOpen}
        vehicleCheck={vehicleCheck}
        onOpenChange={setRecoveredDialogOpen}
        onRecovered={setVehicleCheck}
      />
    </>
  );
}

function VehicleStickyHeader({
  formattedLicensePlate,
  vehicleCheck,
  onUpdated,
}: {
  formattedLicensePlate: string;
  vehicleCheck: VehicleCheck;
  onUpdated: (vehicleCheck: VehicleCheck) => void;
}) {
  const router = useRouter();
  const [isInformationOpen, setIsInformationOpen] = useState(false);
  const [isPlateCopied, setIsPlateCopied] = useState(false);

  function goBack() {
    if (window.history.length > 1) {
      router.back();
      return;
    }

    router.push("/dashboard/vehicle-checks");
  }

  async function copyLicensePlate() {
    await navigator.clipboard.writeText(normalizeLicensePlate(formattedLicensePlate));
    setIsPlateCopied(true);
    window.setTimeout(() => setIsPlateCopied(false), 1500);
  }

  return (
    <div className="sticky top-0 z-20 -mx-4 -mt-4 mb-4 border-b border-gray-200 bg-white/95 shadow-sm backdrop-blur md:top-16 md:-mx-6 md:-mt-6">
      <div className="flex h-16 min-w-0 items-center gap-2 px-4 md:gap-3 md:px-6">
        <Button
          aria-label="Retour à la page précédente"
          className="h-9 w-9 shrink-0"
          size="icon"
          title="Retour à la page précédente"
          type="button"
          variant="outline"
          onClick={goBack}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-base font-semibold text-gray-950">
              {formattedLicensePlate}
            </h1>
            <button
              aria-label={`Copier l'immatriculation ${formattedLicensePlate}`}
              className="hidden h-6 w-6 shrink-0 items-center justify-center rounded text-gray-400 transition-colors hover:bg-gray-100 hover:text-avis-blue md:inline-flex"
              title={isPlateCopied ? "Immatriculation copiée" : "Copier l'immatriculation"}
              type="button"
              onClick={() => void copyLicensePlate()}
            >
              {isPlateCopied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
            <span className="hidden shrink-0 text-xs font-medium text-gray-400 lg:inline">
              {vehicleCheck.checkNumber}
            </span>
          </div>
          <p className="truncate text-[10px] leading-3 text-gray-500 sm:text-xs sm:leading-4">
            {vehicleCheck.manufacturer?.name ?? "Constructeur non précisé"}
            {vehicleCheck.vehicleModel?.name ? (
              <span className="hidden sm:inline">
                {` · ${vehicleCheck.vehicleModel.name}`}
              </span>
            ) : null}
          </p>
        </div>

        <VehicleCheckActions
          compact
          vehicleCheck={vehicleCheck}
          onUpdated={onUpdated}
        />

        <Button
          aria-controls="vehicle-sticky-information"
          aria-expanded={isInformationOpen}
          aria-label="Informations du dossier"
          className="h-9 shrink-0 gap-1 px-2"
          size="sm"
          title="Informations du dossier"
          type="button"
          variant="outline"
          onClick={() => setIsInformationOpen((isOpen) => !isOpen)}
        >
          <Info className="h-4 w-4" />
          <span className="hidden text-xs font-semibold lg:inline">Informations</span>
          <ChevronDown
            className={`hidden h-3.5 w-3.5 transition-transform lg:block ${isInformationOpen ? "rotate-180" : ""}`}
          />
        </Button>
      </div>

      {isInformationOpen ? (
        <VehicleInformationPanel vehicleCheck={vehicleCheck} />
      ) : null}
    </div>
  );
}

function VehicleInformationPanel({ vehicleCheck }: { vehicleCheck: VehicleCheck }) {
  const isSimple = vehicleCheck.mode === "SIMPLE";
  const collaboratorName = vehicleCheck.collaborator
    ? `${vehicleCheck.collaborator.firstName} ${vehicleCheck.collaborator.lastName}`
    : "-";
  const agencyName = formatAgencyName(vehicleCheck.agency?.name);
  const repairCount = vehicleCheck.items?.length ?? 0;
  const selectedRepairCount = (vehicleCheck.items ?? []).filter(
    (item) => item.selectedForSummary,
  ).length;

  return (
    <div
      className="max-h-[calc(100dvh-7.5rem)] overflow-y-auto border-t border-gray-200 bg-gray-50 px-3 py-2 md:px-5"
      id="vehicle-sticky-information"
    >
      <div className={cn("grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4", isSimple ? "xl:grid-cols-5" : "xl:grid-cols-7")}>
        <CompactInformation label="Date" value={formatDate(vehicleCheck.checkDate)} />
        <CompactInformation label="Agence" value={agencyName} />
        <CompactInformation label="Ville" value={vehicleCheck.city || "-"} />
        <CompactInformation label="Contrôlé par" value={collaboratorName} />
        {!isSimple ? (
          <>
            <CompactInformation accent label="Économie référence" value={formatMoney(vehicleCheck.totalInternalSavingAmount)} />
            <CompactInformation label="Franchise constructeur" value={formatMoney(vehicleCheck.constructorAllowanceAmount)} />
          </>
        ) : null}
        <CompactInformation
          label={isSimple ? "Dégâts retenus" : "Réparations retenues"}
          value={`${selectedRepairCount}/${repairCount}`}
        />
      </div>

      {!isSimple && vehicleCheck.fieldCompletedAt ? (
        <div className="mt-1.5 overflow-hidden rounded-md border border-gray-200 bg-white [&>details]:border-0">
          <VehicleCheckTimingSummary vehicleCheck={vehicleCheck} />
        </div>
      ) : null}

      {vehicleCheck.notes?.trim() ? (
        <div className="mt-1.5 rounded-md border border-gray-200 bg-white px-2.5 py-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
            Commentaire du contrôle
          </p>
          <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs leading-5 text-gray-700">
            {vehicleCheck.notes}
          </p>
        </div>
      ) : null}
    </div>
  );
}

function CompactInformation({
  accent = false,
  label,
  value,
}: {
  accent?: boolean;
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0 rounded-md border border-gray-200 bg-white px-2.5 py-1.5">
      <p className="truncate text-[9px] font-semibold uppercase tracking-wide text-gray-400">
        {label}
      </p>
      <p
        className={`truncate text-[11px] font-semibold leading-4 ${accent ? "text-avis-blue" : "text-gray-900"}`}
        title={value}
      >
        {value}
      </p>
    </div>
  );
}

type ProgressStep = {
  title: string;
  description: string;
  state: "done" | "todo" | "skipped";
  details?: Array<{ title: string; description: string }>;
};

function VehicleProgressStepper({ vehicleCheck }: { vehicleCheck: VehicleCheck }) {
  if (vehicleCheck.status === "CANCELLED") {
    return (
      <section aria-labelledby="vehicle-progress-heading" className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-950" id="vehicle-progress-heading">Avancement du dossier</h2>
        <p className="mt-0.5 text-sm text-slate-600">Dossier annulé</p>
      </section>
    );
  }

  const isDraft = vehicleCheck.status === "DRAFT";
  const closedWithoutWork = vehicleCheck.status === "CLOSED_NO_DAMAGE";
  const isCompleted = vehicleCheck.status === "COMPLETED";
  const summaryDone = vehicleCheck.status === "SUMMARY_READY" || closedWithoutWork || isCompleted;

  const selectedItems = (vehicleCheck.items ?? []).filter(
    (item) => item.selectedForSummary && item.operationalStatus === "ACTIVE",
  );
  const onSiteItems = selectedItems.filter((item) => item.executionMode === "ON_SITE");
  const onSiteDone = onSiteItems.filter((item) => item.executionCompletedAt).length;
  const hasParts = selectedItems.some((item) => item.partOrderRequired);
  const partsToOrder = selectedItems.filter(
    (item) => item.partOrderRequired && item.partOrderStatus === "TO_ORDER",
  ).length;
  const externalCount = selectedItems.filter((item) => item.executionMode === "EXTERNAL_PROVIDER").length;
  const recovered = Boolean(vehicleCheck.publicShare?.vehicleRecoveredAt);
  const deposited = recovered || Boolean(vehicleCheck.publicShare?.takenInChargeAt);
  const hasProviderStage = externalCount > 0 || deposited;
  const interventionsRequired = !closedWithoutWork && (onSiteItems.length > 0 || hasParts || hasProviderStage);
  const interventionsDone = isCompleted || (
    onSiteDone === onSiteItems.length && partsToOrder === 0 && (!hasProviderStage || deposited)
  );

  const provider = vehicleCheck.publicShare?.externalRepairContact;
  const interventionDetails: NonNullable<ProgressStep["details"]> = [];
  if (summaryDone && interventionsRequired) {
    if (onSiteItems.length > 0) {
      interventionDetails.push({
        title: "Sur place",
        description: `${onSiteDone}/${onSiteItems.length} terminée${onSiteItems.length > 1 ? "s" : ""}`,
      });
    }
    if (hasParts) {
      interventionDetails.push({
        title: "Pièces",
        description: partsToOrder ? `${partsToOrder} à commander` : "Commandées",
      });
    }
    if (hasProviderStage) {
      interventionDetails.push({
        title: externalRepairContactLabel(provider) || "Chez le prestataire",
        description: recovered ? "Véhicule récupéré" : deposited ? "Dépôt confirmé" : "Dépôt à confirmer",
      });
    }
  }

  const steps: ProgressStep[] = [
    { title: "Contrôle", description: isDraft ? "En cours" : "Terminé", state: isDraft ? "todo" : "done" },
    {
      title: "Synthèse",
      description: closedWithoutWork ? "Aucune intervention retenue" : summaryDone ? "Validée" : isDraft ? "En attente" : "À préparer",
      state: summaryDone ? "done" : "todo",
    },
    {
      title: "Interventions",
      description: !summaryDone
        ? "En attente"
        : !interventionsRequired
          ? "Non requises"
          : interventionsDone
            ? hasProviderStage && !recovered ? "Dépôt confirmé" : "Terminées"
            : "À réaliser",
      state: !summaryDone ? "todo" : !interventionsRequired ? "skipped" : interventionsDone ? "done" : "todo",
      details: interventionDetails,
    },
    {
      title: "Récupération",
      description: !summaryDone
        ? "À définir"
        : !hasProviderStage
          ? "Non applicable"
          : recovered
            ? "Véhicule récupéré"
            : isCompleted || closedWithoutWork
              ? "Non renseignée"
              : !deposited
                ? "Après le dépôt"
                : partsToOrder > 0 ? "Après la commande" : "À confirmer",
      state: !summaryDone
        ? "todo"
        : !hasProviderStage
          ? "skipped"
          : recovered ? "done" : isCompleted || closedWithoutWork ? "skipped" : "todo",
    },
  ];
  const applicableSteps = steps.filter((step) => step.state !== "skipped");
  const currentStep = applicableSteps.find((step) => step.state === "todo");
  const progressPercent = Math.round(
    100 * applicableSteps.filter((step) => step.state === "done").length / applicableSteps.length,
  );

  return (
    <section aria-labelledby="vehicle-progress-heading" className="@container/progress rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-950 sm:text-base" id="vehicle-progress-heading">Avancement du dossier</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            {currentStep ? `Étape actuelle : ${currentStep.title}` : "Dossier terminé"}
          </p>
        </div>
        <span className="shrink-0 rounded-md bg-avis-blue-surface px-2.5 py-1 text-sm font-semibold tabular-nums text-avis-blue">
          {progressPercent} %<span className="sr-only"> des étapes terminées</span>
        </span>
      </div>
      <ol className="grid gap-3 @3xl/progress:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)] @3xl/progress:gap-4">
        {steps.map((step, index) => {
          const isCurrent = step === currentStep;
          const isDone = step.state === "done";
          const isSkipped = step.state === "skipped";

          return (
            <li
              aria-current={isCurrent ? "step" : undefined}
              className="relative isolate flex min-w-0 items-start gap-2.5 before:absolute before:top-4 before:-bottom-5 before:left-4 before:-z-10 before:w-px before:bg-slate-200 last:before:hidden @3xl/progress:flex-col @3xl/progress:before:bottom-auto @3xl/progress:before:-right-8 @3xl/progress:before:h-px @3xl/progress:before:w-auto"
              key={step.title}
            >
              <span aria-hidden="true" className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                isDone ? "border-avis-blue bg-avis-blue text-white"
                  : isCurrent ? "border-avis-blue bg-avis-blue-surface text-avis-blue"
                    : isSkipped ? "border-slate-200 bg-slate-100 text-slate-500" : "border-slate-200 bg-white text-slate-500",
              )}>
                {isDone ? <Check className="size-4" /> : isSkipped ? <Minus className="size-4" /> : index + 1}
              </span>
              <div className="min-w-0 text-sm">
                <p className={cn("font-semibold", isCurrent ? "text-avis-blue" : isDone ? "text-slate-950" : "text-slate-600")}>{step.title}</p>
                <p className="text-xs text-slate-600">{step.description}</p>
                {step.details?.length ? (
                  <dl className="mt-2 space-y-1.5 border-l border-avis-blue/20 pl-2.5 text-xs">
                    {step.details.map((detail) => (
                      <div key={detail.title}>
                        <dt className="font-medium text-slate-800">{detail.title}</dt>
                        <dd className="text-slate-600">{detail.description}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function OnSiteRepairStatus({ vehicleCheck }: { vehicleCheck: VehicleCheck }) {
  const onSiteItems = (vehicleCheck.items ?? []).filter(
    (item) =>
      item.selectedForSummary &&
      item.operationalStatus === "ACTIVE" &&
      item.executionMode === "ON_SITE",
  );
  const onSiteCount = onSiteItems.length;
  const doneCount = onSiteItems.filter((item) => Boolean(item.executionCompletedAt)).length;
  const isCompleted = vehicleCheck.status === "COMPLETED";
  const allDone = doneCount === onSiteCount;

  if (isCompleted || allDone) {
    return (
      <div className={`${actionCardClassName} flex items-center gap-3`}>
        <span className={actionStepIconClassName("bg-emerald-50 text-emerald-700")}>
          <Wrench className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-gray-950">Sur place</p>
          <p className="text-xs text-gray-600">Interventions réalisées sur place</p>
          <p className={actionStatusClassName("emerald")}>
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {onSiteCount}/{onSiteCount} terminée{onSiteCount > 1 ? "s" : ""}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={actionCardClassName}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className={actionStepIconClassName("bg-amber-50 text-amber-700")}>
            <Wrench className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-gray-950">Sur place</p>
            <p className="text-xs text-gray-600">Interventions à réaliser sur place</p>
            <p className={actionStatusClassName("amber")}>
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              {doneCount}/{onSiteCount} terminée{onSiteCount > 1 ? "s" : ""}
            </p>
          </div>
        </div>
        <Button
          className={actionButtonClassName}
          size="sm"
          type="button"
          variant="outline"
          onClick={() => goToRepair(onSiteItems.find((item) => !item.executionCompletedAt)?.id)}
        >
          <Wrench className="h-4 w-4" />
          Voir les interventions
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function PartOrderStatus({ count, itemId }: { count: number; itemId: string }) {
  return (
    <div className={actionCardClassName}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className={actionStepIconClassName("bg-orange-50 text-orange-600")}>
            <Package className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-gray-950">Pièces</p>
            <p className="text-xs text-gray-600">Commander les pièces nécessaires</p>
            <p className={actionStatusClassName("orange")}>
              <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
              {count} pièce{count > 1 ? "s" : ""} à commander
            </p>
          </div>
        </div>
        <Button
          className={actionButtonClassName}
          size="sm"
          type="button"
          variant="outline"
          onClick={() => goToRepair(itemId)}
        >
          <Package className="h-4 w-4" />
          Voir les pièces à commander
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function goToRepair(itemId?: string) {
  const target = document.getElementById(itemId ? `repair-item-${itemId}` : "summary-selection");
  target?.scrollIntoView({ block: "start" });
  target?.focus({ preventScroll: true });
}

function RepairRequestStatus({
  onRecoverVehicle,
  onSendRepairRequest,
  pendingPartOrderCount,
  vehicleCheck,
}: {
  onRecoverVehicle: () => void;
  onSendRepairRequest: () => void;
  pendingPartOrderCount: number;
  vehicleCheck: VehicleCheck;
}) {
  const share = vehicleCheck.publicShare;
  const providerLabel = share?.externalRepairContact ? externalRepairContactLabel(share.externalRepairContact) : null;
  const externalRepairCount = (vehicleCheck.items ?? []).filter(
    (item) =>
      item.selectedForSummary &&
      item.operationalStatus === "ACTIVE" &&
      item.executionMode === "EXTERNAL_PROVIDER",
  ).length;

  if (share?.takenInChargeAt) {
    return (
      <div className={actionCardClassName}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className={actionStepIconClassName("bg-avis-blue-surface text-avis-blue")}>
              <CarFront className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-gray-950">Récupération</p>
              <p className="text-xs text-gray-600">
                {providerLabel ? `Récupérer le véhicule chez ${providerLabel}` : "Récupérer le véhicule chez le prestataire"}
              </p>
              <p className={actionStatusClassName(pendingPartOrderCount ? "amber" : "blue")}>
                <span className={`h-1.5 w-1.5 rounded-full ${pendingPartOrderCount ? "bg-amber-500" : "bg-avis-blue"}`} />
                {pendingPartOrderCount
                  ? `${pendingPartOrderCount} pièce${pendingPartOrderCount > 1 ? "s" : ""} à commander avant la récupération`
                  : providerLabel
                    ? `Véhicule déposé chez ${providerLabel}`
                    : "Véhicule déposé chez le prestataire"}
              </p>
            </div>
          </div>
          <Button
            className={actionButtonClassName}
            disabled={pendingPartOrderCount > 0}
            size="sm"
            type="button"
            variant="outline"
            onClick={onRecoverVehicle}
          >
            <CheckCircle2 className="h-4 w-4" />
            Marquer récupéré
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={actionCardClassName}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className={actionStepIconClassName("bg-avis-blue-surface text-avis-blue")}>
            <CarFront className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-gray-950">Prestataire</p>
            <p className="text-xs text-gray-600">Coordonner le dépôt avec le prestataire</p>
            <p className={actionStatusClassName("blue")}>
              <span className="h-1.5 w-1.5 rounded-full bg-avis-blue" />
              Dépôt à confirmer · {externalRepairCount} réparation
              {externalRepairCount > 1 ? "s" : ""}
            </p>
          </div>
        </div>
        <Button className={actionButtonClassName} size="sm" type="button" onClick={onSendRepairRequest}>
          <CarFront className="h-4 w-4" />
          Confirmer le dépôt et envoyer le dossier
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function actionStepIconClassName(toneClassName: string) {
  return `relative z-40 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${toneClassName}`;
}

const actionCardClassName =
  "relative bg-white px-5 py-2.5 text-sm";

const actionButtonClassName =
  "ml-12 h-8 w-[calc(100%-3rem)] shrink-0 px-3 sm:ml-0 sm:w-auto";

function actionStatusClassName(
  tone: "amber" | "blue" | "emerald" | "orange",
) {
  const toneClassName = {
    amber: "bg-amber-50 text-amber-800",
    blue: "bg-avis-blue-surface text-avis-blue",
    emerald: "bg-emerald-50 text-emerald-800",
    orange: "bg-orange-50 text-orange-700",
  }[tone];

  return `mt-1 flex w-fit items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${toneClassName}`;
}

function formatAgencyName(name: string | null | undefined) {
  const trimmedName = name?.trim();

  if (!trimmedName) {
    return "-";
  }

  return trimmedName.replace(/^agence\s+/i, "");
}

function externalRepairContactLabel(contact: NonNullable<VehicleCheck["publicShare"]>["externalRepairContact"]) {
  if (!contact) {
    return "";
  }

  return contact.company?.name?.trim() || contact.companyName?.trim() || contact.name;
}
