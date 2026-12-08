"use client";

import { FORUM_FEATURES } from "@/lib/forum-features";
import { Logo } from "@/components/logo";
import { useForumTheme } from "@/components/theme-provider";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { VerifiedBadge } from "@/components/verified-badge";
import { useAuth } from "@/hooks/use-auth";
import { useAuthStore } from "@/lib/auth-store";
import { LOCAL_DEV_MODE } from "@/lib/supabase/config";
import { useVerificationStore } from "@/lib/verification-store";
import { cn } from "@/lib/utils";
import {
  BookmarkSimple,
  CaretDown,
  ChatsCircle,
  House,
  ShieldCheck,
  SignOut,
  Moon,
  Sun,
  UserCircle,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import styles from "./app-sidebar.module.css";

/** Larguras do rail desktop */
const RAIL_COLLAPSED_PX = 72;

type NavIcon = ComponentType<{
  size?: number | string;
  weight?: "fill" | "regular" | "bold" | "duotone";
  className?: string;
  "aria-hidden"?: boolean;
}>;

type NavItem = {
  href: string;
  label: string;
  icon: NavIcon;
  /** Link externo (ex.: Nullysh Panel) */
  external?: boolean;
};

type NavSection = {
  id: string;
  label: string;
  items: NavItem[];
};

const NAV_SECTIONS: NavSection[] = [
  {
    id: "principal",
    label: "Principal",
    items: [
      { href: "/app", label: "Feed", icon: House },
      ...(FORUM_FEATURES.chat ? [{ href: "/app/chat", label: "Bate-papo", icon: ChatsCircle }] : []),
      { href: "/app/profile", label: "Perfil", icon: UserCircle },
      ...(FORUM_FEATURES.savedPosts ? [{ href: "/app/saved", label: "Salvos", icon: BookmarkSimple }] : []),
    ],
  },
];

const PANEL_URL =
  (typeof process !== "undefined" &&
    process.env.NEXT_PUBLIC_NULLYSH_PANEL_URL?.trim()) ||
  "https://panel.nullysh.com";

const ADMIN_ITEM: NavItem = {
  href: PANEL_URL,
  label: "Nullysh Panel",
  icon: ShieldCheck,
  external: true,
};

function isItemActive(pathname: string, href: string) {
  if (href === "/app") return pathname === "/app";
  return pathname.startsWith(href);
}

function sectionHasActive(pathname: string, section: NavSection) {
  return section.items.some((item) => isItemActive(pathname, item.href));
}

type SidebarBodyProps = {
  alwaysExpanded?: boolean;
  onClose?: () => void;
};

function SidebarBody({ alwaysExpanded, onClose }: SidebarBodyProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { theme, toggle: toggleTheme } = useForumTheme();
  const logout = useAuthStore((s) => s.logout);
  const requests = useVerificationStore((s) => s.requests);
  const reduce = useReducedMotion();

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === "pending").length,
    [requests]
  );

  const sections = useMemo<NavSection[]>(() => {
    const baseSections: NavSection[] = LOCAL_DEV_MODE
      ? [...NAV_SECTIONS, { id: "dev", label: "Desenvolvimento", items: [{ href: "/login", label: "Trocar perfil de teste", icon: UserCircle }] }]
      : NAV_SECTIONS;
    if (user?.role === "admin") {
      return [
        ...baseSections,
        {
          id: "staff",
          label: "Staff",
          items: [LOCAL_DEV_MODE ? { href: "/app/admin", label: "Painel local", icon: ShieldCheck } : ADMIN_ITEM],
        } satisfies NavSection,
      ];
    }
    return baseSections;
  }, [user?.role]);

  /** Seções abertas — auto-abre a que tem rota ativa */
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(
    () => {
      const init: Record<string, boolean> = {};
      for (const s of NAV_SECTIONS) {
        init[s.id] = s.id === "principal";
      }
      init.staff = true;
      init.dev = true;
      return init;
    }
  );

  useEffect(() => {
    // Reage à rota atual (sistema externo via usePathname), não a
    // props/state do próprio componente.
    queueMicrotask(() => {
      setOpenSections((prev) => {
        const next = { ...prev };
        for (const s of sections) {
          if (sectionHasActive(pathname, s)) next[s.id] = true;
        }
        return next;
      });
    });
  }, [pathname, sections]);

  function toggleSection(id: string) {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const iconFade = alwaysExpanded
    ? "shrink-0"
    : "shrink-0 transition-opacity duration-200 ease-out motion-reduce:transition-none";

  return (
    <div className={cn("flex h-full flex-col bg-white dark:bg-[#141414]", styles.sidebarBody)}>
      <div
        className={cn(
          "flex shrink-0 items-center", styles.brand,
          alwaysExpanded ? "h-[4.25rem] justify-between px-4" : cn("h-16 px-2", styles.railBrand)
        )}
      >
        <Logo href="/app" size="lg" showWordmark className={cn("font-display", !alwaysExpanded && styles.railLogo)} />
        {onClose && (
          <motion.button
            type="button"
            onClick={onClose}
            transition={{ duration: 0.12, ease: "easeOut" }}
            whileTap={reduce ? undefined : { scale: 0.96 }}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-200 dark:border-zinc-700"
            aria-label="Fechar menu"
          >
            <X size={16} aria-hidden />
          </motion.button>
        )}
      </div>

      <nav aria-label="Navegação do fórum" className={cn(
        "flex-1 overflow-y-auto overflow-x-hidden thin-scroll", styles.nav,
        alwaysExpanded ? "px-3 pb-3" : "px-2 pb-3"
      )}>
        {sections.map((section) => {
          const open = !alwaysExpanded || openSections[section.id] !== false;
          return (
            <div key={section.id} className={cn(
              "min-w-0",
              section.id !== "principal" && styles.utilityGroup
            )}>
              {alwaysExpanded && (
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className="mb-1 flex min-h-8 w-full items-center gap-1 px-2 text-left"
                  aria-expanded={open}
                >
                  <span className="min-w-0 flex-1 truncate font-display text-[11px] font-semibold uppercase tracking-[0.11em] text-neutral-500 dark:text-zinc-400">
                    {section.label}
                  </span>
                  <CaretDown size={12} weight="bold" className={cn(
                    "shrink-0 text-neutral-500 transition-transform duration-200 motion-reduce:transition-none dark:text-zinc-400",
                    open && "rotate-180"
                  )} aria-hidden />
                </button>
              )}

              {open && (
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const active = !item.external && isItemActive(pathname, item.href);
                    const Icon = item.icon;
                    const itemClass = cn(
                      "nav-item group relative flex items-center text-sm font-medium", styles.navItem,
                      section.id !== "principal" && styles.utilityItem,
                      alwaysExpanded ? "min-h-11 gap-3 px-3 py-2" : cn("h-11 p-0", styles.railItem)
                    );
                    const content = (
                      <>
                        <Icon size={22} weight={active ? "fill" : "regular"} aria-hidden className={cn(
                          iconFade,
                          !alwaysExpanded && !active && "opacity-75 group-hover:opacity-100 group-focus-visible:opacity-100"
                        )} />
                        <span aria-hidden className={cn("min-w-0 flex-1 truncate", !alwaysExpanded && styles.railLabel)}>{item.label}</span>
                        {item.external && pendingCount > 0 && (
                          <span aria-hidden="true" className={cn(
                            "inline-flex items-center justify-center rounded-full bg-red-600 font-medium tabular-nums text-white",
                            alwaysExpanded ? "h-5 min-w-5 px-1.5 text-[10px]" : "absolute right-1 top-1 size-2 ring-2 ring-white dark:ring-zinc-900"
                          )}>
                            {alwaysExpanded ? pendingCount : null}
                          </span>
                        )}
                      </>
                    );
                    const accessibleLabel = item.external && pendingCount
                      ? item.label + ", " + pendingCount + " pendente(s)"
                      : item.label;

                    return item.external ? (
                      <a key={item.href} href={item.href} target="_blank" rel="noopener noreferrer"
                        onClick={onClose} aria-label={accessibleLabel} className={itemClass}>
                        {content}
                      </a>
                    ) : (
                      <Link key={item.href} href={item.href} onClick={onClose} aria-label={accessibleLabel}
                        aria-current={active ? "page" : undefined} className={itemClass}>
                        {content}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {user && (
        <div className={cn(
          "mt-auto flex items-center", styles.account,
          alwaysExpanded ? "gap-2.5 px-3 pb-3" : cn("flex-col gap-2 pb-3", styles.railAccount)
        )}>
          <Link href={"/app/u/" + user.id} onClick={onClose} className={cn("avatar-link shrink-0", !alwaysExpanded && styles.railAvatar)}
            aria-label={"Perfil de " + user.name}>
            {!alwaysExpanded && !user.avatarUrl ? (
              <UserCircle size={28} className="text-neutral-600 dark:text-zinc-300" aria-hidden />
            ) : (
              <Avatar name={user.name} src={user.avatarUrl} size="sm" frame={user.isVip ? user.avatarFrame : null} />
            )}
          </Link>
          {alwaysExpanded && (
            <Link href={"/app/u/" + user.id} onClick={onClose} className="min-w-0 flex-1">
              <p className="flex items-center gap-1 truncate font-display text-sm font-semibold text-[#1f1f1f] dark:text-zinc-100">
                <span className="truncate">{user.name}</span>
                {user.isVerified && <VerifiedBadge size={14} />}
              </p>
              <div className="mt-0.5">
                {user.isVip ? <Badge variant="vip">VIP</Badge> : <span className="text-xs text-neutral-500 dark:text-zinc-400">Membro</span>}
              </div>
            </Link>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Tema claro"
            aria-pressed={theme === "light"}
            title={theme === "light" ? "Ativar tema escuro" : "Ativar tema claro"}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-neutral-700 outline-offset-2 transition-colors hover:bg-neutral-100 focus-visible:outline-2 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {theme === "light" ? <Moon size={19} aria-hidden /> : <Sun size={19} aria-hidden />}
          </button>
          <motion.button type="button"
            transition={{ duration: 0.12, ease: "easeOut" }}
            whileTap={reduce ? undefined : { scale: 0.96 }}
            onClick={() => { logout(); window.location.href = "/"; }}
            className="group inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Sair">
            <SignOut size={18} aria-hidden className={cn(iconFade, !alwaysExpanded && "opacity-75 group-hover:opacity-100 group-focus-visible:opacity-100")} />
          </motion.button>
        </div>
      )}
    </div>
  );

}

export function AppSidebar({
  open,
  onClose,
}: {
  open?: boolean;
  onClose?: () => void;
}) {
  const reduce = useReducedMotion();

  return (
    <>
      <div
        className="hidden shrink-0 lg:block"
        style={{ width: RAIL_COLLAPSED_PX }}
        aria-hidden
      />

      <aside
        aria-label="Barra lateral"
        data-forum-rail
        className={cn(
          styles.rail,
          "organic-rail fixed inset-y-0 left-0 z-40 hidden overflow-hidden border-r border-neutral-200/80 bg-white lg:block",
          "dark:border-zinc-800/80 dark:bg-[#141414]"
        )}
      >
        <div className="h-[100dvh] w-full overflow-hidden">
          <SidebarBody />
        </div>
      </aside>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[70] lg:hidden">
            <motion.button
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-neutral-950/30 backdrop-blur-[2px]"
              onClick={onClose}
              aria-label="Fechar"
            />
            <motion.aside
              initial={reduce ? false : { opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: reduce ? 0 : -8 }}
              transition={reduce ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }}
              className="organic-rail absolute inset-y-0 left-0 w-[min(100%,18rem)] border-r border-neutral-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-[#141414]"
            >
              <SidebarBody alwaysExpanded onClose={onClose} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
