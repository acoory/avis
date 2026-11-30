"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  CarFront,
  ChevronDown,
  ChevronsUpDown,
  ClipboardList,
  Columns3,
  Info,
  Layers3,
  LayoutDashboard,
  LogOut,
  MapPin,
  Settings,
  Users,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ReadylineBrand } from "@/components/branding/readyline-brand";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { authService } from "@/services/auth.service";
import { useAuthStore } from "@/stores/auth.store";
import type { Role } from "@/types/auth";

type NavigationItem = {
  href: string;
  icon: LucideIcon;
  label: string;
  roles?: Role[];
  sublabel?: string;
  comingSoon?: boolean;
};

const navigationSections: Array<{
  id: string;
  icon: LucideIcon;
  label: string;
  items: NavigationItem[];
}> = [
  {
    id: "activity",
    label: "Activité",
    icon: LayoutDashboard,
    items: [
      { label: "Vue d’ensemble", href: "/dashboard", icon: LayoutDashboard },
      { label: "Contrôles", sublabel: "Buy Back", href: "/dashboard/vehicle-checks", icon: ClipboardList },
      { label: "Risk", sublabel: "Showroom", href: "/dashboard/risk", icon: CarFront },
      { label: "Départs véhicules", sublabel: "Prestataires", href: "/dashboard/departures", icon: Columns3 },
    ],
  },
  {
    id: "catalog",
    label: "Référentiels",
    icon: Layers3,
    items: [
      { label: "Types de réparation", href: "/dashboard/repair-types", icon: Wrench, roles: ["ADMIN"] },
      { label: "Constructeurs", href: "/dashboard/manufacturers", icon: CarFront, roles: ["ADMIN"] },
      { label: "Prestataires", href: "/dashboard/providers", icon: Building2, roles: ["ADMIN", "MANAGER"] },
    ],
  },
  {
    id: "settings",
    label: "Paramètres",
    icon: Settings,
    items: [
      { label: "À propos", href: "/dashboard/settings", icon: Info },
      { label: "Utilisateurs", href: "/dashboard/users", icon: Users, roles: ["ADMIN", "MANAGER"] },
      { label: "Agences", href: "/dashboard/agencies", icon: MapPin, roles: ["ADMIN"] },
    ],
  },
];

const roleLabels: Record<Role, string> = {
  ADMIN: "Administrateur",
  MANAGER: "Manager",
  COLLABORATOR: "Collaborateur",
};

type SidebarProps = {
  isOpen?: boolean;
  onClose?: () => void;
};

export function Sidebar({ isOpen = false, onClose }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const closeButton = useRef<HTMLButtonElement>(null);
  const { logout, user } = useAuthStore();
  const [collapsedOnPath, setCollapsedOnPath] = useState<Record<string, string>>({});

  const visibleSections = navigationSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.roles || (user && item.roles.includes(user.role))),
    }))
    .filter((section) => section.items.length > 0);
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ") || user?.email || "Compte";
  const initials = [user?.firstName?.[0], user?.lastName?.[0]].filter(Boolean).join("").toUpperCase()
    || user?.email?.[0]?.toUpperCase() || "U";
  const role = user ? roleLabels[user.role] : "Utilisateur";

  useEffect(() => {
    if (isOpen) closeButton.current?.focus();
  }, [isOpen]);

  function toggleSection(id: string, isExpanded: boolean) {
    setCollapsedOnPath((current) => {
      const next = { ...current };
      if (isExpanded) next[id] = pathname;
      else delete next[id];
      return next;
    });
  }

  async function handleLogout() {
    try {
      await authService.logout();
    } finally {
      logout();
      router.replace("/login");
    }
  }

  return (
    <>
      <div
        aria-hidden="true"
        className={cn(
          "fixed inset-0 z-40 bg-slate-950/35 transition-opacity motion-reduce:transition-none md:hidden",
          isOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={onClose}
      />
      <aside
        id="dashboard-sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[min(20rem,calc(100vw-2.5rem))] shrink-0 flex-col border-r border-slate-200 bg-white transition-transform motion-reduce:transition-none md:visible md:sticky md:inset-y-auto md:top-0 md:z-auto md:h-dvh md:w-68 md:translate-x-0",
          isOpen ? "visible translate-x-0" : "invisible -translate-x-full",
        )}
        onKeyDown={(event) => {
          if (isOpen && event.key === "Escape" && !event.defaultPrevented) onClose?.();
        }}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-100 px-4 md:px-5">
          <Link className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-avis-blue" href="/dashboard" onClick={onClose}>
            <ReadylineBrand className="[&_p]:text-avis-blue" showTagline={false} size="compact" />
          </Link>
          <Button aria-label="Fermer la navigation" className="md:hidden" ref={closeButton} size="icon" type="button" variant="ghost" onClick={onClose}>
            <X className="h-5 w-5" />
          </Button>
        </div>

        <nav aria-label="Navigation Readyline" className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 py-4">
          {visibleSections.map(({ id, icon: SectionIcon, label, items }) => {
            const isActiveSection = items.some((item) => isActivePath(pathname, item.href));
            const collapsedPath = collapsedOnPath[id];
            const isExpanded = collapsedPath === undefined || (isActiveSection && collapsedPath !== pathname);
            const linksId = `sidebar-${id}-links`;

            return (
              <section key={id}>
                <button
                  aria-controls={linksId}
                  aria-expanded={isExpanded}
                  className={cn(
                    "flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] font-semibold transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-avis-blue",
                    isActiveSection ? "text-avis-blue" : "text-slate-700",
                  )}
                  type="button"
                  onClick={() => toggleSection(id, isExpanded)}
                >
                  <SectionIcon aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
                  <span className="flex-1">{label}</span>
                  <ChevronDown aria-hidden="true" className={cn("h-4 w-4 shrink-0 transition-transform", isExpanded && "rotate-180")} />
                </button>
                <ul
                  className="ml-[1.125rem] mt-1 space-y-0.5 border-l border-slate-200 pl-3"
                  hidden={!isExpanded}
                  id={linksId}
                >
                  {items.map((item) => (
                    <SidebarLink active={isActivePath(pathname, item.href)} item={item} key={item.href} onClick={onClose} />
                  ))}
                </ul>
              </section>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-slate-200 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex min-h-14 w-full items-center gap-3 rounded-lg px-2 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-avis-blue" type="button">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-avis-blue/8 text-sm font-semibold text-avis-blue">
                  {initials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-slate-950">{name}</span>
                  <span className="block truncate text-[11px] text-slate-600">{role}</span>
                </span>
                <ChevronsUpDown aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-600" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="z-60 w-60 rounded-lg p-1.5" side="top" sideOffset={6}>
              <div className="px-2 py-2">
                <p className="truncate text-sm font-semibold text-slate-950">{name}</p>
                {user?.email ? <p className="mt-0.5 truncate text-xs text-slate-600">{user.email}</p> : null}
              </div>
              <DropdownMenuSeparator className="my-1 h-px bg-slate-100" />
              <DropdownMenuItem className="font-medium text-avis-red hover:bg-red-50" onSelect={() => void handleLogout()}>
                <LogOut aria-hidden="true" className="h-4 w-4" />
                Déconnexion
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </>
  );
}

function SidebarLink({ active, item, onClick }: {
  active: boolean;
  item: NavigationItem;
  onClick?: () => void;
}) {
  const Icon = item.icon;
  const className = cn(
    "flex min-h-10 min-w-0 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-[13px] font-medium",
    item.comingSoon ? "border-transparent text-slate-500" :
      active ? "border-avis-blue/65 bg-avis-blue/8 font-semibold text-avis-blue" :
        "border-transparent text-slate-700 hover:bg-slate-50 hover:text-slate-950",
  );
  const content = (
    <>
      <Icon aria-hidden="true" className={cn("h-[17px] w-[17px] shrink-0", !active && "text-slate-500")} />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block">{item.label}</span>
        {item.sublabel ? <span className={cn("mt-0.5 block text-[11px] font-normal", active ? "text-avis-blue" : "text-slate-500")}>{item.sublabel}</span> : null}
      </span>
      {item.comingSoon ? <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">Bientôt</span> : null}
      {active && !item.comingSoon ? <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-avis-red" /> : null}
    </>
  );

  return (
    <li className="relative before:pointer-events-none before:absolute before:top-1/2 before:-left-3 before:h-px before:w-2.5 before:bg-slate-200">
      {item.comingSoon ? (
        <span className={className}>{content}</span>
      ) : (
        <Link
          aria-current={active ? "page" : undefined}
          className={cn(className, "transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-avis-blue")}
          href={item.href}
          onClick={onClick}
        >
          {content}
        </Link>
      )}
    </li>
  );
}

function isActivePath(pathname: string, href: string) {
  return pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`));
}
