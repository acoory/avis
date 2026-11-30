"use client";

import {
  ArrowRight,
  Camera,
  Car,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FileText,
  ListChecks,
  MessageSquareText,
  RefreshCw,
  PackageCheck,
  Plus,
  TrendingUp,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ExportButton } from "@/components/business/export-button";
import { VehicleCheckStatusBadge } from "@/components/business/decision-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDate, formatLicensePlate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { businessService } from "@/services/business.service";
import { riskService } from "@/services/risk.service";
import { useAuthStore } from "@/stores/auth.store";
import {
  DashboardSummary,
  DashboardTimelinePoint,
  VehicleCheck,
} from "@/types/business";
import { RiskVehicle, RiskVehicleStatus } from "@/types/risk";

type CollaboratorSaving = {
  collaboratorId: string;
  collaboratorName: string;
  collaboratorEmail: string | null;
  totalInternalSavingAmount: string;
  vehicleChecksCount: number;
};

type KpiTone = "blue" | "emerald" | "amber" | "slate";
type KpiTrend = {
  className: string;
  label: string;
};
type DashboardKpi = {
  chartData: Array<{ name: string; value: number }>;
  chartValueFormatter: (value: number) => string;
  description: string;
  icon: LucideIcon;
  title: string;
  tone: KpiTone;
  trend: KpiTrend;
  trendTooltip: {
    current: string;
    previous: string;
  };
  value: string;
};
type DashboardTab = "buy-back" | "risk";
type LoadResult<T> = { key: T; status: "ready" | "error" };

const DASHBOARD_TAB_STORAGE_KEY = "dashboard:last-tab";

const toneStyles: Record<KpiTone, { chart: string; icon: string }> = {
  amber: {
    chart: "#f59e0b",
    icon: "bg-amber-50 text-amber-600 ring-amber-100",
  },
  blue: {
    chart: "var(--color-avis-blue)",
    icon: "bg-avis-blue-surface text-avis-blue ring-avis-blue/12",
  },
  emerald: {
    chart: "#10b981",
    icon: "bg-emerald-50 text-emerald-600 ring-emerald-100",
  },
  slate: {
    chart: "#64748b",
    icon: "bg-slate-100 text-slate-600 ring-slate-200",
  },
};

export default function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const isManager = user?.role === "MANAGER";
  const defaultPeriod = useMemo(() => getDefaultPeriod(), []);
  const [activeTab, setActiveTab] = useState<DashboardTab>("buy-back");
  const [dateFrom, setDateFrom] = useState(defaultPeriod.dateFrom);
  const [dateTo, setDateTo] = useState(defaultPeriod.dateTo);
  const [selectedCollaboratorId, setSelectedCollaboratorId] = useState("");
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [previousSummary, setPreviousSummary] =
    useState<DashboardSummary | null>(null);
  const [timeline, setTimeline] = useState<DashboardTimelinePoint[]>([]);
  const [byCollaborator, setByCollaborator] = useState<CollaboratorSaving[]>(
    [],
  );
  const [riskVehicles, setRiskVehicles] = useState<RiskVehicle[]>([]);
  const [buyBackRevision, setBuyBackRevision] = useState(0);
  const [riskRevision, setRiskRevision] = useState(0);
  const [buyBackLoad, setBuyBackLoad] = useState<LoadResult<string> | null>(null);
  const [riskLoad, setRiskLoad] = useState<LoadResult<number> | null>(null);
  const buyBackKey = JSON.stringify([dateFrom, dateTo, selectedCollaboratorId, buyBackRevision]);
  const buyBackStatus = buyBackLoad?.key === buyBackKey ? buyBackLoad.status : "loading";
  const riskStatus = riskLoad?.key === riskRevision ? riskLoad.status : "loading";
  const activeStatus = activeTab === "buy-back" ? buyBackStatus : riskStatus;

  useEffect(() => {
    const storedTab = window.localStorage.getItem(DASHBOARD_TAB_STORAGE_KEY);
    let restoreTabFrame: number | undefined;
    if (storedTab === "buy-back" || storedTab === "risk") {
      restoreTabFrame = window.requestAnimationFrame(() =>
        setActiveTab(storedTab),
      );
    }

    return () => {
      if (restoreTabFrame !== undefined)
        window.cancelAnimationFrame(restoreTabFrame);
    };
  }, []);

  useEffect(() => {
    let current = true;
    void riskService.list().then((vehicles) => {
      if (!current) return;
      setRiskVehicles(vehicles);
      setRiskLoad({ key: riskRevision, status: "ready" });
    }).catch(() => {
      if (current) setRiskLoad({ key: riskRevision, status: "error" });
    });
    return () => { current = false; };
  }, [riskRevision]);

  const selectTab = (tab: DashboardTab) => {
    setActiveTab(tab);
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, tab);
  };

  useEffect(() => {
    const params = {
      collaboratorId: selectedCollaboratorId || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    };
    const previousParams = {
      collaboratorId: selectedCollaboratorId || undefined,
      ...previousPeriodParams(dateFrom, dateTo),
    };

    let current = true;
    void Promise.all([
      businessService.dashboardSummary(params),
      businessService.dashboardSummary(previousParams),
      businessService.dashboardTimeline(params),
      businessService.savingsByCollaborator(params),
    ]).then(([summaryData, previousSummaryData, timelineData, collaboratorData]) => {
      if (!current) return;
      setSummary(summaryData);
      setPreviousSummary(previousSummaryData);
      setTimeline(timelineData);
      setByCollaborator(collaboratorData);
      setBuyBackLoad({ key: buyBackKey, status: "ready" });
    }).catch(() => {
      if (current) setBuyBackLoad({ key: buyBackKey, status: "error" });
    });

    return () => { current = false; };
  }, [buyBackKey, dateFrom, dateTo, selectedCollaboratorId]);

  const recentChecks = useMemo(() => {
    const checks = summary?.recentVehicleChecks ?? [];
    return checks.slice(0, 6);
  }, [summary?.recentVehicleChecks]);

  const comparisonTooltip = useMemo(() => {
    const previousPeriod = previousPeriodParams(dateFrom, dateTo);

    return {
      current: formatPeriodTooltip(dateFrom, dateTo),
      previous:
        previousPeriod.dateFrom && previousPeriod.dateTo
          ? formatPeriodTooltip(previousPeriod.dateFrom, previousPeriod.dateTo)
          : "Periode precedente non definie",
    };
  }, [dateFrom, dateTo]);

  const buyBackKpis = useMemo(() => {
    const vehicleChecksCount = summary?.vehicleChecksCount ?? 0;
    const completedVehicleChecksCount =
      summary?.completedVehicleChecksCount ?? 0;
    const vehicleChecksToAnalyzeCount =
      summary?.vehicleChecksToAnalyzeCount ?? 0;
    const previousVehicleChecksCount = previousSummary?.vehicleChecksCount ?? 0;
    const previousCompletedVehicleChecksCount =
      previousSummary?.completedVehicleChecksCount ?? 0;
    const previousVehicleChecksToAnalyzeCount =
      previousSummary?.vehicleChecksToAnalyzeCount ?? 0;

    return [
      {
        description: "Sur la période",
        chartData: timelineChartData(timeline, "vehicleChecksCount"),
        chartValueFormatter: formatInteger,
        icon: Car,
        title: "Véhicules contrôlés",
        tone: "blue" as KpiTone,
        trend: trendLabel(vehicleChecksCount, previousVehicleChecksCount),
        trendTooltip: comparisonTooltip,
        value: formatInteger(vehicleChecksCount),
      },
      {
        description: "Dossiers clôturés",
        chartData: timelineChartData(timeline, "completedVehicleChecksCount"),
        chartValueFormatter: formatInteger,
        icon: CheckCircle2,
        title: "Contrôles terminés",
        tone: "emerald" as KpiTone,
        trend: trendLabel(
          completedVehicleChecksCount,
          previousCompletedVehicleChecksCount,
        ),
        trendTooltip: comparisonTooltip,
        value: formatInteger(completedVehicleChecksCount),
      },
      {
        description: "Synthèses à préparer",
        chartData: timelineChartData(timeline, "vehicleChecksToAnalyzeCount"),
        chartValueFormatter: formatInteger,
        icon: ListChecks,
        title: "À analyser",
        tone: "amber" as KpiTone,
        trend: trendLabel(
          vehicleChecksToAnalyzeCount,
          previousVehicleChecksToAnalyzeCount,
        ),
        trendTooltip: comparisonTooltip,
        value: formatInteger(vehicleChecksToAnalyzeCount),
      },
      {
        description: "Contrôles à compléter",
        chartData: timelineChartData(timeline, "draftVehicleChecksCount"),
        chartValueFormatter: formatInteger,
        icon: ClipboardCheck,
        title: "Brouillons",
        tone: "slate" as KpiTone,
        trend: trendLabel(summary?.draftVehicleChecksCount ?? 0, previousSummary?.draftVehicleChecksCount ?? 0),
        trendTooltip: comparisonTooltip,
        value: formatInteger(summary?.draftVehicleChecksCount ?? 0),
      },
    ];
  }, [comparisonTooltip, previousSummary, summary, timeline]);

  const repairManufacturerChartData = useMemo(
    () =>
      (summary?.repairInsights.repairsByManufacturer ?? [])
        .slice(0, 6)
        .map((row) => ({
          repairs: row.quantity,
          name: row.name,
        })),
    [summary?.repairInsights.repairsByManufacturer],
  );

  const filteredRiskVehicles = useMemo(
    () =>
      riskVehicles.filter((vehicle) =>
        isDateInPeriod(vehicle.createdAt, dateFrom, dateTo),
      ),
    [dateFrom, dateTo, riskVehicles],
  );

  const riskStats = useMemo(() => {
    const countStatus = (status: RiskVehicleStatus) =>
      filteredRiskVehicles.filter((vehicle) => vehicle.status === status)
        .length;

    return {
      commercial: countStatus("COMMERCIAL_PHOTOS"),
      closed: countStatus("CLOSED"),
      comments: filteredRiskVehicles.reduce(
        (total, vehicle) =>
          total + (vehicle.conversation?.messages.length ?? 0),
        0,
      ),
      created: filteredRiskVehicles.length,
      documents: filteredRiskVehicles.reduce(
        (total, vehicle) =>
          total +
          (vehicle.conversation?.messages.reduce(
            (messageTotal, message) =>
              messageTotal + message.attachments.length,
            0,
          ) ?? 0),
        0,
      ),
      draft: countStatus("DRAFT"),
      submitted: countStatus("SUBMITTED"),
    };
  }, [filteredRiskVehicles]);

  const recentRiskVehicles = useMemo(
    () =>
      [...filteredRiskVehicles]
        .sort(
          (first, second) =>
            new Date(second.updatedAt).getTime() -
            new Date(first.updatedAt).getTime(),
        )
        .slice(0, 6),
    [filteredRiskVehicles],
  );

  const riskAssigneeRows = useMemo(
    () => riskActivityByAssignee(filteredRiskVehicles).slice(0, 6),
    [filteredRiskVehicles],
  );

  function refreshActivity() {
    if (activeTab === "buy-back") setBuyBackRevision((current) => current + 1);
    else setRiskRevision((current) => current + 1);
  }

  return (
    <div className="mx-auto max-w-[96rem]">
      <header className="flex flex-wrap items-center justify-between gap-4 pt-2 sm:pt-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-[2.125rem]">Vue d’ensemble</h1>
          <p className="mt-1.5 text-sm leading-6 text-slate-600">
            Suivez l’activité des contrôles, des réparations et des dossiers Risk.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Button asChild className="h-10 rounded-lg" variant="outline">
            {activeTab === "buy-back" ? (
              <Link href="/dashboard/vehicle-checks">Voir les contrôles <ArrowRight className="h-4 w-4" /></Link>
            ) : (
              <Link href="/dashboard/risk">Voir les dossiers <ArrowRight className="h-4 w-4" /></Link>
            )}
          </Button>
          <Button
            className="h-10 rounded-lg border border-transparent bg-avis-blue px-3.5 text-white hover:bg-avis-blue/90 focus-visible:ring-avis-blue"
            disabled={activeStatus === "loading"}
            onClick={refreshActivity}
            type="button"
          >
            <RefreshCw className={cn("h-4 w-4", activeStatus === "loading" && "animate-spin")} />
            Actualiser
          </Button>
        </div>
      </header>

      <DashboardTabs activeTab={activeTab} onChange={selectTab} />

      <section className="mt-5 space-y-4 sm:mt-6" aria-label="Activité de la période">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-950">
              {activeTab === "buy-back" ? "Activité Buy Back" : "Activité Risk"}
            </h2>
            <p className="mt-1 text-sm text-slate-600">{formatPeriodLabel(dateFrom, dateTo)}</p>
          </div>
          <p className="flex items-center gap-2 text-xs text-slate-600" role="status">
            <span className={cn("h-2 w-2 rounded-full", activeStatus === "ready" ? "bg-emerald-600" : activeStatus === "error" ? "bg-rose-500" : "bg-slate-300")} />
            {activeStatus === "ready" ? "Données actualisées" : activeStatus === "error" ? "Actualisation indisponible" : "Chargement…"}
          </p>
        </div>

        <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 md:flex-row md:flex-wrap md:items-end md:justify-between">
          <div className="grid grid-cols-2 gap-2 sm:gap-3 md:w-[300px]">
            <DateField label="Du" value={dateFrom} onChange={setDateFrom} />
            <DateField label="Au" value={dateTo} onChange={setDateTo} />
          </div>
          {activeTab === "buy-back" ? (
            <ExportButton
              dateRange={{ dateFrom: dateFrom || undefined, dateTo: dateTo || undefined }}
              kpiVariant="outline"
              selectedCollaboratorId={selectedCollaboratorId}
              onCollaboratorChange={setSelectedCollaboratorId}
              withCollaboratorFilter
            />
          ) : (
            <Button asChild className="w-fit" variant="outline">
              <Link href="/dashboard/risk/new"><Plus className="h-4 w-4" /> Nouveau dossier</Link>
            </Button>
          )}
        </div>

        {activeStatus === "loading" ? (
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-hidden="true">
            {[0, 1, 2, 3].map((index) => <div className="h-32 animate-pulse rounded-xl bg-slate-100" key={index} />)}
          </div>
        ) : activeStatus === "error" ? (
          <div className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
            Impossible de charger les indicateurs. Utilisez « Actualiser » pour réessayer.
          </div>
        ) : activeTab === "buy-back" ? (
          <BuyBackDashboard
            byCollaborator={byCollaborator}
            isManager={isManager}
            kpis={buyBackKpis}
            repairManufacturerChartData={repairManufacturerChartData}
            summary={summary}
            recentChecks={recentChecks}
          />
        ) : (
          <RiskDashboard assigneeRows={riskAssigneeRows} recentVehicles={recentRiskVehicles} stats={riskStats} userId={user?.id} />
        )}
      </section>
    </div>
  );
}

function DashboardTabs({
  activeTab,
  onChange,
}: {
  activeTab: DashboardTab;
  onChange: (tab: DashboardTab) => void;
}) {
  const tabs: Array<{ icon: LucideIcon; id: DashboardTab; label: string }> = [
    { icon: Car, id: "buy-back", label: "Buy Back" },
    { icon: Camera, id: "risk", label: "Risk" },
  ];

  return (
    <nav
      aria-label="Activité du tableau de bord"
      className="mt-4 flex gap-5 border-b border-slate-200 sm:mt-6 sm:gap-7"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = tab.id === activeTab;

        return (
          <button
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 border-b-2 px-1 pb-1 text-sm font-semibold transition focus-visible:ring-2 focus-visible:ring-avis-blue",
              isActive
                ? "border-avis-red text-avis-blue"
                : "border-transparent text-slate-600 hover:text-slate-950",
            )}
            key={tab.id}
            onClick={() => onChange(tab.id)}
            type="button"
          >
            <Icon className="h-4 w-4" />
            {tab.label}
          </button>
        );
      })}
    </nav>
  );
}

function BuyBackDashboard({
  byCollaborator,
  isManager,
  kpis,
  repairManufacturerChartData,
  summary,
  recentChecks,
}: {
  byCollaborator: CollaboratorSaving[];
  isManager: boolean;
  kpis: DashboardKpi[];
  repairManufacturerChartData: Array<{ name: string; repairs: number }>;
  summary: DashboardSummary | null;
  recentChecks: VehicleCheck[];
}) {
  return (
    <div className="space-y-6">
      <section aria-label="Indicateurs Buy Back" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {kpis.map((kpi, index) => <KpiCard {...kpi} featured={index === 0} key={kpi.title} />)}
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DashboardPanel
          action={{ href: "/dashboard/vehicle-checks", label: "Tous les contrôles" }}
          icon={Clock3}
          subtitle={isManager ? "Derniers contrôles de votre équipe" : "Derniers contrôles sur la période"}
          title="Contrôles récents"
        >
          {recentChecks.length ? (
            <div className="divide-y divide-slate-100">
              {recentChecks.map((check) => <ActivityRow check={check} key={check.id} />)}
            </div>
          ) : (
            <EmptyState icon={ClipboardCheck} label="Aucun contrôle sur cette période" />
          )}
        </DashboardPanel>
        <DashboardPanel icon={ListChecks} title="Suivi des contrôles" subtitle="Synthèses, commandes et interventions">
          <DashboardFacts entries={[
            { label: "Synthèses à préparer", value: summary?.vehicleChecksToAnalyzeCount ?? 0 },
            { label: "Pièces à commander", value: summary?.partOrdersToPlaceCount ?? 0 },
            { label: "Réparations réalisées", value: summary?.repairInsights.repairsPerformedCount ?? 0 },
            { label: "Pièces remplacées", value: summary?.repairInsights.replacedPartsCount ?? 0 },
          ]} />
          {!summary?.vehicleChecksToAnalyzeCount && !summary?.partOrdersToPlaceCount ? (
            <p className="mt-3 flex items-center gap-2 text-sm text-slate-600">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              Aucune synthèse ni commande en attente sur la période.
            </p>
          ) : null}
        </DashboardPanel>
      </section>

      <RepairInsightsPanel insights={summary?.repairInsights} />

      <section className="grid gap-4 xl:grid-cols-2">
        <DashboardPanel
          icon={Wrench}
          subtitle="Nombre de réparations terminées par marque"
          title="Constructeurs"
        >
          {repairManufacturerChartData.length ? (
            <div className="h-56">
              <ResponsiveContainer height="100%" width="100%">
                <BarChart
                  data={repairManufacturerChartData}
                  layout="vertical"
                  margin={{ bottom: 8, left: 0, right: 16, top: 8 }}
                >
                  <CartesianGrid horizontal={false} stroke="#e2e8f0" />
                  <XAxis axisLine={false} tickLine={false} type="number" />
                  <YAxis
                    axisLine={false}
                    dataKey="name"
                    tick={{ fill: "#64748b", fontSize: 12 }}
                    tickLine={false}
                    type="category"
                    width={92}
                  />
                  <Tooltip
                    formatter={(value) => [
                      formatInteger(Number(value)),
                      "Réparations",
                    ]}
                  />
                  <Bar dataKey="repairs" fill={toneStyles.blue.chart} radius={[0, 7, 7, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState label="Aucune réparation terminée sur cette période." />
          )}
        </DashboardPanel>

        <DashboardPanel
          icon={Users}
          subtitle="Volumes et économies par utilisateur"
          title="Collaborateurs"
        >
          <div className="space-y-3">
            {byCollaborator.slice(0, 6).map((row) => (
              <CollaboratorRow key={row.collaboratorId} row={row} />
            ))}
            {!byCollaborator.length ? (
              <EmptyState label="Aucune statistique collaborateur pour le moment." />
            ) : null}
          </div>
        </DashboardPanel>
      </section>
    </div>
  );
}

function RepairInsightsPanel({
  insights,
}: {
  insights?: DashboardSummary["repairInsights"];
}) {
  const tiles: Array<{
    description: string;
    icon: LucideIcon;
    label: string;
    tone: KpiTone;
    value: string;
  }> = [
    {
      description: "Interventions réellement terminées",
      icon: Wrench,
      label: "Réparations réalisées",
      tone: "emerald",
      value: formatInteger(insights?.repairsPerformedCount ?? 0),
    },
    {
      description: "Pièces neuves utilisées",
      icon: PackageCheck,
      label: "Pièces remplacées",
      tone: "amber",
      value: formatInteger(insights?.replacedPartsCount ?? 0),
    },
    {
      description: insights?.topRepair
        ? quantityLabel(insights.topRepair.quantity, "intervention")
        : "Aucune intervention terminée",
      icon: TrendingUp,
      label: "Réparation la plus fréquente",
      tone: "blue",
      value: insights?.topRepair?.name ?? "Aucune donnée",
    },
    {
      description: insights?.topManufacturer
        ? quantityLabel(insights.topManufacturer.quantity, "réparation")
        : "Aucune réparation terminée",
      icon: Car,
      label: "Marque la plus réparée",
      tone: "blue",
      value: insights?.topManufacturer?.name ?? "Aucune donnée",
    },
  ];

  return (
    <DashboardPanel
      icon={Wrench}
      subtitle="Vue opérationnelle des interventions terminées sur la période"
      title="Analyse des réparations"
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((tile) => {
          const Icon = tile.icon;

          return (
            <div
              className="min-w-0 rounded-lg border border-slate-100 p-3 sm:p-4"
              key={tile.label}
            >
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-md ring-1 ring-inset",
                    toneStyles[tile.tone].icon,
                  )}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <p className="text-xs font-medium leading-4 text-slate-600">
                  {tile.label}
                </p>
              </div>
              <p
                className="mt-4 truncate text-2xl font-bold text-slate-950"
                title={tile.value}
              >
                {tile.value}
              </p>
              <p className="mt-1 truncate text-xs font-semibold text-slate-500">
                {tile.description}
              </p>
            </div>
          );
        })}
      </div>
    </DashboardPanel>
  );
}

type RiskDashboardStats = {
  commercial: number;
  closed: number;
  comments: number;
  created: number;
  documents: number;
  draft: number;
  submitted: number;
};

type RiskAssigneeActivity = {
  commercial: number;
  closed: number;
  id: string;
  name: string;
  submitted: number;
  total: number;
};

function RiskDashboard({
  assigneeRows,
  recentVehicles,
  stats,
  userId,
}: {
  assigneeRows: RiskAssigneeActivity[];
  recentVehicles: RiskVehicle[];
  stats: RiskDashboardStats;
  userId?: string;
}) {
  const cards: Array<{
    description: string;
    icon: LucideIcon;
    label: string;
    value: number;
  }> = [
    {
      description: "Sur la période",
      icon: Camera,
      label: "Dossiers créés",
      value: stats.created,
    },
    {
      description: "En attente de traitement",
      icon: Clock3,
      label: "Transmis / à analyser",
      value: stats.submitted,
    },
    {
      description: "Photos à compléter avant clôture",
      icon: Camera,
      label: "Photos commerciales",
      value: stats.commercial,
    },
    {
      description: "Photos commerciales validées",
      icon: CheckCircle2,
      label: "Dossiers clos",
      value: stats.closed,
    },
  ];
  const statusData = [
    { color: "#64748b", name: "Brouillons", value: stats.draft },
    { color: "#f59e0b", name: "À analyser", value: stats.submitted },
    { color: toneStyles.blue.chart, name: "Photos commerciales", value: stats.commercial },
    { color: "#10b981", name: "Clos", value: stats.closed },
  ];

  return (
    <div className="space-y-6">
      <section aria-label="Indicateurs Risk" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {cards.map((card, index) => <RiskStatCard {...card} featured={index === 0} key={card.label} />)}
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DashboardPanel
          action={{ href: "/dashboard/risk", label: "Tous les dossiers" }}
          icon={Clock3}
          subtitle="Derniers dossiers mis à jour"
          title="Dossiers récents"
        >
          {recentVehicles.length ? (
            <div className="divide-y divide-slate-100">
              {recentVehicles.map((vehicle) => <RiskActivityRow key={vehicle.id} userId={userId} vehicle={vehicle} />)}
            </div>
          ) : (
            <EmptyState icon={Camera} label="Aucun dossier Risk sur cette période" />
          )}
        </DashboardPanel>
        <DashboardPanel icon={ListChecks} title="Suivi des dossiers" subtitle="Brouillons et échanges">
          <DashboardFacts entries={[
            { label: "Brouillons à compléter", value: stats.draft },
            { label: "Dossiers transmis à analyser", value: stats.submitted },
            { label: "Commentaires", value: stats.comments },
            { label: "Documents partagés", value: stats.documents },
          ]} />
        </DashboardPanel>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <DashboardPanel
          icon={ListChecks}
          subtitle="Répartition des dossiers"
          title="Avancement"
        >
          {stats.created ? (
            <div className="h-56">
              <ResponsiveContainer height="100%" width="100%">
                <BarChart
                  data={statusData}
                  layout="vertical"
                  margin={{ bottom: 8, left: 0, right: 18, top: 8 }}
                >
                  <CartesianGrid horizontal={false} stroke="#e2e8f0" />
                  <XAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    type="number"
                  />
                  <YAxis
                    axisLine={false}
                    dataKey="name"
                    tick={{ fill: "#64748b", fontSize: 12 }}
                    tickLine={false}
                    type="category"
                    width={82}
                  />
                  <Tooltip
                    formatter={(value) => formatInteger(Number(value))}
                  />
                  <Bar dataKey="value" radius={[0, 7, 7, 0]}>
                    {statusData.map((entry) => (
                      <Cell fill={entry.color} key={entry.name} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState label="Aucune donnée d'avancement sur cette période." />
          )}
        </DashboardPanel>

        <DashboardPanel
          icon={Users}
          subtitle="Dossiers confiés par responsable"
          title="Personnes assignées"
        >
          <div className="space-y-3">
            {assigneeRows.map((row) => (
              <RiskAssigneeRow key={row.id} row={row} />
            ))}
            {!assigneeRows.length ? (
              <EmptyState label="Aucune personne assignée sur cette période." />
            ) : null}
          </div>
        </DashboardPanel>
      </section>
    </div>
  );
}

function RiskStatCard({ description, featured, icon: Icon, label, value }: {
  description: string;
  featured: boolean;
  icon: LucideIcon;
  label: string;
  value: number;
}) {
  return (
    <Card className={statCardClass(featured)}>
      <div className="flex items-start justify-between gap-2">
        <h3 className={cn("min-w-0 text-sm font-medium", featured ? "text-white" : "text-slate-700")}>{label}</h3>
        <Icon className={cn("h-4 w-4 shrink-0 sm:h-5 sm:w-5", featured ? "text-white" : "text-slate-800")} />
      </div>
      <p className={cn("mt-4 text-3xl font-bold tabular-nums tracking-tight sm:text-4xl", featured ? "text-white" : "text-slate-950")}>{formatInteger(value)}</p>
      <p className={cn("mt-1 text-xs leading-5", featured ? "text-white/85" : "text-slate-600")}>{description}</p>
    </Card>
  );
}

function statCardClass(featured: boolean) {
  return cn(
    "min-w-0 rounded-xl p-3.5 shadow-none sm:p-4 lg:p-5",
    featured ? "border-avis-blue bg-avis-blue" : "border-slate-200 bg-white",
  );
}

function RiskActivityRow({
  userId,
  vehicle,
}: {
  userId?: string;
  vehicle: RiskVehicle;
}) {
  const assignee = vehicle.assignments.find(
    (assignment) => assignment.role === "PRIMARY",
  )?.user;
  const messageCount = vehicle.conversation?.messages.length ?? 0;
  const status = riskStatusLabel(vehicle, userId);

  return (
    <Link
      aria-label={`Ouvrir le dossier Risk ${vehicle.riskNumber}`}
      className="flex min-h-16 items-center gap-3 rounded-md px-2 py-2.5 transition hover:bg-avis-blue-surface focus-visible:ring-2 focus-visible:ring-avis-blue"
      href={`/dashboard/risk/${vehicle.id}`}
    >
      <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 sm:flex">
        <Camera className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-bold text-slate-900">
            {riskVehiclePlate(vehicle)}
          </p>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-semibold",
              status.className,
            )}
          >
            {status.label}
          </span>
        </div>
        <p className="mt-1 truncate text-xs font-medium text-slate-500">
          {vehicle.riskNumber} · {vehicle.manufacturer.name}
          {assignee
            ? ` · ${`${assignee.firstName} ${assignee.lastName}`.trim()}`
            : ""}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-xs font-semibold text-slate-500">
          {formatDate(vehicle.updatedAt)}
        </p>
        <p className="mt-1 flex items-center justify-end gap-1 text-[11px] font-semibold text-avis-blue">
          <MessageSquareText className="h-3.5 w-3.5" />
          {messageCount}
        </p>
      </div>
      <ArrowRight className="hidden h-4 w-4 shrink-0 text-slate-400 sm:block" />
    </Link>
  );
}

function RiskAssigneeRow({ row }: { row: RiskAssigneeActivity }) {
  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0">
      <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-100 text-slate-600">
        <Users className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-bold text-slate-900">{row.name}</p>
        <p className="mt-1 text-xs font-medium text-slate-500">
          {row.total} dossier{row.total > 1 ? "s" : ""}
        </p>
      </div>
      <div className="text-right">
        <p className="text-sm font-bold text-amber-600">
          {row.submitted} à analyser
        </p>
        <p className="text-xs font-medium text-emerald-600">
          {row.commercial} en photos commerciales · {row.closed} clos
        </p>
      </div>
    </div>
  );
}

function DateField({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <label className="grid min-w-0 gap-1">
      <span className="text-xs font-medium text-slate-600">
        {label}
      </span>
      <Input
        className="h-9 min-w-0 rounded-lg border-slate-200 bg-white px-2 text-sm shadow-none"
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function KpiCard({
  chartData,
  chartValueFormatter,
  description,
  featured,
  icon: Icon,
  title,
  tone,
  trend,
  trendTooltip,
  value,
}: DashboardKpi & { featured: boolean }) {
  const tooltipTitle = `Période actuelle : ${trendTooltip.current}\nPériode précédente : ${trendTooltip.previous}`;
  const hasChartData = chartData.some((point) => point.value !== 0);

  return (
    <Card className={statCardClass(featured)}>
      <div className="flex items-start justify-between gap-2">
        <h3 className={cn("min-w-0 text-sm font-medium", featured ? "text-white" : "text-slate-700")}>{title}</h3>
        <Icon className={cn("h-4 w-4 shrink-0 sm:h-5 sm:w-5", featured ? "text-white" : "text-slate-800")} />
      </div>

      <p className={cn("mt-4 text-3xl font-bold tabular-nums tracking-tight sm:text-4xl", featured ? "text-white" : "text-slate-950")} title={value}>{value}</p>
      <p className={cn("mt-1 text-xs leading-5", featured ? "text-white/85" : "text-slate-600")}>{description}</p>

      <div className="mt-2 flex min-h-8 items-center justify-between gap-1.5">
        <span
          aria-label={tooltipTitle}
          className={cn("min-w-0 cursor-help text-[11px] leading-4 sm:text-xs", featured ? "text-white/85" : trend.className)}
          tabIndex={0}
          title={tooltipTitle}
        >
          {trend.label}
        </span>
        {hasChartData ? (
          <div className="h-7 w-12 shrink-0 sm:w-16">
            <ResponsiveContainer height="100%" width="100%" initialDimension={{ height: 28, width: 48 }}>
              <LineChart data={chartData}>
                <Tooltip
                  allowEscapeViewBox={{ x: true, y: true }}
                  content={<KpiChartTooltip title={title} valueFormatter={chartValueFormatter} />}
                  cursor={false}
                  wrapperStyle={{ pointerEvents: "none" }}
                />
                <Line dataKey="value" dot={chartData.length < 2} isAnimationActive={false} stroke={featured ? "#ffffff" : toneStyles[tone].chart} strokeWidth={2} type="monotone" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function KpiChartTooltip({
  active,
  label,
  payload,
  title,
  valueFormatter,
}: {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ payload?: { name?: string }; value?: number | string }>;
  title: string;
  valueFormatter: (value: number) => string;
}) {
  const rawValue = payload?.[0]?.value;
  const pointDate =
    payload?.[0]?.payload?.name ?? (typeof label === "string" ? label : null);
  const value = numberValue(rawValue);

  if (!active || rawValue === undefined) {
    return null;
  }

  return (
    <div className="min-w-36 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-2 text-[11px] font-semibold text-slate-700 shadow-lg backdrop-blur">
      <p className="truncate text-slate-950">{title}</p>
      <p className="mt-1 whitespace-nowrap">
        {pointDate ? formatLongDate(pointDate) : "Date non definie"}
      </p>
      <p className="mt-0.5 whitespace-nowrap">{valueFormatter(value)}</p>
    </div>
  );
}

function DashboardPanel({
  action,
  children,
  icon: Icon,
  subtitle,
  title,
}: {
  action?: { href: string; label: string };
  children: ReactNode;
  icon: LucideIcon;
  subtitle: string;
  title: string;
}) {
  return (
    <Card className="min-w-0 overflow-hidden rounded-xl border-slate-200 bg-white shadow-none">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4 sm:px-5">
        <div className="flex min-w-0 items-start gap-2.5">
          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          <div className="min-w-0">
            <CardTitle className="font-semibold tracking-tight text-slate-950">{title}</CardTitle>
            <p className="mt-0.5 text-xs leading-5 text-slate-600">{subtitle}</p>
          </div>
        </div>
        {action ? (
          <Link className="ml-6 inline-flex min-h-8 items-center gap-1.5 rounded-sm text-xs font-semibold text-avis-blue hover:underline focus-visible:ring-2 focus-visible:ring-avis-blue sm:ml-0" href={action.href}>
            {action.label}<ArrowRight className="h-3.5 w-3.5" />
          </Link>
        ) : null}
      </CardHeader>
      <CardContent className="p-4 sm:px-5">{children}</CardContent>
    </Card>
  );
}

function DashboardFacts({ entries }: { entries: Array<{ label: string; value: number }> }) {
  return (
    <dl className="divide-y divide-slate-100">
      {entries.map((entry) => (
        <div className="flex min-h-11 items-center justify-between gap-3 py-2" key={entry.label}>
          <dt className="text-sm text-slate-600">{entry.label}</dt>
          <dd className="shrink-0 text-sm font-semibold tabular-nums text-slate-950">{formatInteger(entry.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function ActivityRow({ check }: { check: VehicleCheck }) {
  const plate = formatLicensePlate(check.licensePlate, check.licensePlateCountry, check.licensePlateRaw);
  const collaborator = check.collaborator
    ? `${check.collaborator.firstName} ${check.collaborator.lastName}`
    : undefined;
  const details = [check.manufacturer?.name, check.vehicleModel?.name, collaborator].filter(Boolean).join(" · ");
  return (
    <Link
      aria-label={`Ouvrir le contrôle du véhicule ${plate}`}
      className="flex min-h-16 items-center gap-3 rounded-md px-2 py-2.5 transition hover:bg-avis-blue-surface focus-visible:ring-2 focus-visible:ring-avis-blue"
      href={`/dashboard/vehicle-checks/${check.id}`}
    >
      <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 sm:flex">
        <Car className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="text-sm font-semibold text-slate-900">{plate}</p>
          <VehicleCheckStatusBadge items={check.items} mode={check.mode} publicShare={check.publicShare} status={check.status} workflowStage />
        </div>
        {details ? <p className="mt-1 truncate text-xs text-slate-600">{details}</p> : null}
      </div>
      <p className="shrink-0 text-right text-xs tabular-nums text-slate-600">{formatDate(check.checkDate)}</p>
      <ArrowRight className="hidden h-4 w-4 shrink-0 text-slate-400 sm:block" />
    </Link>
  );
}

function CollaboratorRow({ row }: { row: CollaboratorSaving }) {
  const amount = numberValue(row.totalInternalSavingAmount);

  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0">
      <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-100 text-slate-600">
        <Users className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-bold text-slate-900">
          {row.collaboratorName}
        </p>
        <p className="mt-1 text-xs font-medium text-slate-500">
          {row.vehicleChecksCount} contrôle{row.vehicleChecksCount > 1 ? "s" : ""}
        </p>
      </div>
      <div className="text-right">
        <p className="text-sm font-bold text-slate-950">
          {formatCompactMoney(amount)}
        </p>
        <p className="text-xs font-medium text-emerald-700">économies</p>
      </div>
    </div>
  );
}

function EmptyState({ label, icon: Icon = ListChecks }: { label: string; icon?: LucideIcon }) {
  return (
    <div className="grid min-h-28 place-content-center justify-items-center gap-2 rounded-lg bg-slate-50/70 p-4 text-center text-sm text-slate-600">
      <Icon className="h-5 w-5 text-slate-400" />
      <p>{label}</p>
    </div>
  );
}

type TimelineMetric =
  | "alertItemsCount"
  | "completedVehicleChecksCount"
  | "draftVehicleChecksCount"
  | "partOrdersToPlaceCount"
  | "totalDifferenceAmount"
  | "totalInternalCost"
  | "totalInternalSavingAmount"
  | "vehicleChecksCount"
  | "vehicleChecksToAnalyzeCount";

function timelineChartData(
  timeline: DashboardTimelinePoint[],
  metric: TimelineMetric,
) {
  return timeline.map((point) => ({
    name: point.date,
    value: numberValue(point[metric]),
  }));
}

function previousPeriodParams(dateFrom: string, dateTo: string) {
  if (!dateFrom || !dateTo) {
    return {};
  }

  const from = inputDate(dateFrom);
  const to = inputDate(dateTo);

  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) {
    return {};
  }

  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  const days = Math.max(
    1,
    Math.round(
      (startOfDay(end).getTime() - startOfDay(start).getTime()) / 86400000,
    ) + 1,
  );
  const previousTo = addDays(start, -1);
  const previousFrom = addDays(previousTo, -(days - 1));

  return {
    dateFrom: toInputDate(previousFrom),
    dateTo: toInputDate(previousTo),
  };
}

function trendLabel(current: number, previous: number): KpiTrend {
  const delta = current - previous;
  const className =
    delta > 0
      ? "text-emerald-600"
      : delta < 0
        ? "text-red-500"
        : "text-slate-500";

  if (previous === 0) {
    return {
      className,
      label: `${formatSignedNumber(delta)} vs période précédente`,
    };
  }

  const percent = (delta / Math.abs(previous)) * 100;

  return {
    className,
    label: `${formatSignedPercent(percent)} vs période précédente`,
  };
}

function riskStatusLabel(vehicle: RiskVehicle, userId?: string) {
  if (vehicle.status === "COMMERCIAL_PHOTOS")
    return {
      className: "bg-avis-blue-surface text-avis-blue",
      label: "Photos commerciales",
    };
  if (vehicle.status === "DRAFT")
    return { className: "bg-slate-100 text-slate-600", label: "Brouillon" };
  if (vehicle.status === "CLOSED")
    return { className: "bg-emerald-50 text-emerald-700", label: "Clos" };
  return vehicle.creatorId === userId
    ? { className: "bg-amber-50 text-amber-700", label: "Transmis" }
    : { className: "bg-amber-50 text-amber-700", label: "À analyser" };
}

function riskVehiclePlate(vehicle: RiskVehicle) {
  return formatLicensePlate(
    vehicle.licensePlate,
    vehicle.licensePlateCountry,
    vehicle.licensePlateRaw,
  );
}

function riskActivityByAssignee(
  vehicles: RiskVehicle[],
): RiskAssigneeActivity[] {
  const activity = new Map<string, RiskAssigneeActivity>();

  vehicles.forEach((vehicle) => {
    const primary = vehicle.assignments.find(
      (assignment) => assignment.role === "PRIMARY",
    )?.user;
    if (!primary) return;

    const row = activity.get(primary.id) ?? {
      commercial: 0,
      closed: 0,
      id: primary.id,
      name: `${primary.firstName} ${primary.lastName}`.trim() || primary.email,
      submitted: 0,
      total: 0,
    };
    row.total += 1;
    if (vehicle.status === "COMMERCIAL_PHOTOS") row.commercial += 1;
    if (vehicle.status === "SUBMITTED") row.submitted += 1;
    if (vehicle.status === "CLOSED") row.closed += 1;
    activity.set(primary.id, row);
  });

  return [...activity.values()].sort(
    (first, second) =>
      second.total - first.total || first.name.localeCompare(second.name, "fr"),
  );
}

function isDateInPeriod(value: string, dateFrom: string, dateTo: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return false;

  if (dateFrom) {
    const from = inputDate(dateFrom);
    if (date < startOfDay(from)) return false;
  }

  if (dateTo) {
    const to = inputDate(dateTo);
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    if (date > end) return false;
  }

  return true;
}

function numberValue(value: string | number | null | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatInteger(value: number) {
  return new Intl.NumberFormat("fr-FR").format(value);
}

function quantityLabel(quantity: number, singular: string) {
  return `${formatInteger(quantity)} ${singular}${quantity > 1 ? "s" : ""}`;
}

function formatSignedNumber(value: number) {
  if (value === 0) return "0";

  return new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 0,
    signDisplay: "always",
  }).format(value);
}

function formatSignedPercent(value: number) {
  if (value === 0) return "0%";

  return new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 0,
    signDisplay: "always",
    style: "percent",
  }).format(value / 100);
}

function formatCompactMoney(value: number) {
  return new Intl.NumberFormat("fr-FR", {
    currency: "EUR",
    maximumFractionDigits: 0,
    notation: Math.abs(value) >= 100000 ? "compact" : "standard",
    style: "currency",
  }).format(value);
}

function formatPeriodLabel(dateFrom: string, dateTo: string) {
  if (!dateFrom || !dateTo) return "Periode non definie";
  return `Du ${formatLongDate(dateFrom)} au ${formatLongDate(dateTo)}`;
}

function formatPeriodTooltip(dateFrom: string, dateTo: string) {
  if (!dateFrom || !dateTo) return "Periode non definie";
  return `${formatLongDate(dateFrom)} - ${formatLongDate(dateTo)}`;
}

function formatLongDate(value: string) {
  const date = inputDate(value);

  if (!Number.isFinite(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function getDefaultPeriod() {
  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - 30);

  return {
    dateFrom: toInputDate(start),
    dateTo: toInputDate(today),
  };
}

function toInputDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function inputDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);

  if (year && month && day) {
    return new Date(year, month - 1, day);
  }

  return new Date(value);
}

function startOfDay(date: Date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}
