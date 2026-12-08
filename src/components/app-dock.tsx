"use client";

import { Dock, DockDivider, DockItem } from "@/components/ui/dock";
import { COMPOSE_OPEN_EVENT } from "@/components/compose-fab";
import { useForumTheme } from "@/components/theme-provider";
import { useAuth } from "@/hooks/use-auth";
import { useAuthStore } from "@/lib/auth-store";
import { FORUM_FEATURES } from "@/lib/forum-features";
import type { UserPublic } from "@/lib/types";
import { LOCAL_DEV_MODE } from "@/lib/supabase/config";
import { useVerificationStore } from "@/lib/verification-store";
import { ArrowSquareOut, ArrowsLeftRight, BookmarkSimple, CaretDown, CaretUp, ChatsCircle, GearSix, House, MagnifyingGlass, Moon, Plus, ShieldCheck, SignOut, Sun, UserCircle } from "@phosphor-icons/react";
import { AnimatePresence, motion, useIsPresent, useMotionValue, useReducedMotion, type MotionValue } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import styles from "./app-dock.module.css";

const STORAGE_KEY = "nullysh-forum-dock-minimized";
const MOTION_KEY = "nullysh-forum-dock-motion";
const PREFERENCE_EVENT = "nullysh:forum-dock-preference";
const PANEL_URL = process.env.NEXT_PUBLIC_NULLYSH_PANEL_URL?.trim() || "https://panel.nullysh.com";
const ENTER = { duration: 0.22, ease: "easeOut" } as const;
const FADE = { duration: 0.14, ease: "easeOut" } as const;
const STILL = { duration: 0 };

let volatileMinimized = false;
let volatileMotion: "on" | "off" | null = null;

function subscribePreference(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === STORAGE_KEY || event.key === MOTION_KEY || event.key === null) listener();
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener(PREFERENCE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(PREFERENCE_EVENT, listener);
  };
}

function getPreference() {
  try { return localStorage.getItem(STORAGE_KEY) === "1"; }
  catch { return volatileMinimized; }
}

function setPreference(minimized: boolean) {
  volatileMinimized = minimized;
  try { localStorage.setItem(STORAGE_KEY, minimized ? "1" : "0"); } catch { /* Session fallback. */ }
  window.dispatchEvent(new Event(PREFERENCE_EVENT));
}

function motionPreference() {
  try {
    const value = localStorage.getItem(MOTION_KEY);
    return value === "on" || value === "off" ? value : null;
  } catch { return volatileMotion; }
}

function saveMotionPreference(enabled: boolean) {
  volatileMotion = enabled ? "on" : "off";
  try { localStorage.setItem(MOTION_KEY, volatileMotion); } catch { /* Session fallback. */ }
  window.dispatchEvent(new Event(PREFERENCE_EVENT));
}

function DockPanel({ children, minimized, wave, reduced }: {
  children: ReactNode;
  minimized: boolean;
  wave?: MotionValue<number>;
  reduced: boolean;
}) {
  const present = useIsPresent();
  return (
    <div className={styles.panel} data-dock-panel data-minimized={minimized || undefined} inert={!present}>
      <motion.div className={styles.stretch} data-dock-stretch aria-hidden style={wave ? { scaleX: wave } : undefined}>
      <motion.div className={styles.shell} aria-hidden
        initial={{ opacity: 0, scaleX: reduced ? 1 : minimized ? 1.45 : 0.36, y: reduced ? 0 : 10 }}
        animate={{ opacity: 1, scaleX: 1, y: 0, transition: reduced ? STILL : { ...ENTER, opacity: FADE } }}
        exit={{ opacity: 0, scaleX: reduced ? 1 : minimized ? 1.45 : 0.36, y: reduced ? 0 : 8, transition: reduced ? STILL : FADE }}
      />
      </motion.div>
      <motion.div className={styles.contents}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: reduced ? STILL : { duration: 0.20, delay: 0.045 } }}
        exit={{ opacity: 0, transition: reduced ? STILL : { duration: 0.08 } }}
      >{children}</motion.div>
    </div>
  );
}

export function AppDock({ hostedUser }: { hostedUser?: UserPublic } = {}) {
  const pathname = usePathname();
  const { user: localUser } = useAuth();
  const user = hostedUser ?? localUser;
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const { theme, toggle, reduceMotion } = useForumTheme();
  const logout = useAuthStore((state) => state.logout);
  const requests = useVerificationStore((state) => state.requests);
  const pending = requests.filter((request) => request.status === "pending").length;
  const systemReduced = useReducedMotion();
  const motionOverride = useSyncExternalStore(subscribePreference, motionPreference, () => null);
  const motionEnabled = !reduceMotion && (motionOverride === null ? !systemReduced : motionOverride === "on");
  const wave = useMotionValue(1);
  const minimized = useSyncExternalStore(subscribePreference, getPreference, () => false);
  const [accountPath, setAccountPath] = useState<string | null>(null);
  const accountOpen = !minimized && accountPath === pathname;
  const accountId = useId();
  const dockId = useId();
  const account = useRef<HTMLDivElement>(null);
  const accountTrigger = useRef<HTMLButtonElement>(null);
  const accountPanel = useRef<HTMLDivElement>(null);
  const expandTrigger = useRef<HTMLButtonElement>(null);
  const collapseTrigger = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (minimized ? expandTrigger : collapseTrigger).current?.focus({ preventScroll: true });
  }, [minimized]);

  useEffect(() => {
    if (!accountOpen) return;
    accountPanel.current?.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true });
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !account.current?.contains(event.target)) {
        if (accountPanel.current?.contains(document.activeElement)) accountTrigger.current?.focus({ preventScroll: true });
        setAccountPath(null);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setAccountPath(null);
      accountTrigger.current?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [accountOpen]);

  function changeMinimized(next: boolean) {
    moveFocus.current = true;
    setAccountPath(null);
    setPreference(next);
  }

  const links = [
    ...(FORUM_FEATURES.chat ? [{ href: "/app/chat", label: "Bate-papo", Icon: ChatsCircle }] : []),
    { href: "/app/populares", label: "Explorar", Icon: MagnifyingGlass },
    ...(FORUM_FEATURES.savedPosts ? [{ href: "/app/saved", label: "Salvos", Icon: BookmarkSimple }] : []),
  ];
  const themeLabel = theme === "light" ? "Ativar tema escuro" : "Ativar tema claro";
  const activeRoute = (href: string) => pathname === href || (href !== "/app" && pathname.startsWith(href + "/"));
  const profileActive = activeRoute("/app/profile") || Boolean(hostedUser && pathname === "/app/u/" + hostedUser.id);

  return (
    <div className={styles.anchor} id={dockId} data-forum-dock data-dock-menu-open={accountOpen || undefined} data-dock-motion={motionEnabled ? "on" : "off"} data-state={minimized ? "minimized" : "expanded"}>
      <AnimatePresence>
        {minimized ? (
          <DockPanel key="minimized" minimized reduced={!motionEnabled}>
            <button ref={expandTrigger} type="button" className={styles.reopen} aria-controls={dockId} aria-expanded={false} onClick={() => changeMinimized(false)}>
              <span className={styles.handle} aria-hidden />
              <CaretUp size={15} weight="bold" aria-hidden />
              <span>Expandir dock</span>
            </button>
          </DockPanel>
        ) : (
          <DockPanel key="expanded" minimized={false} wave={wave} reduced={!motionEnabled}>
            <Dock stretch={wave} reduced={!motionEnabled} suspendMagnification={accountOpen} aria-label="Navegação do fórum">
              <DockItem label="Feed" active={activeRoute("/app")}>
                <Link href="/app" aria-label="Feed" aria-current={activeRoute("/app") ? "page" : undefined} className={styles.control}>
                  <House size={24} weight={activeRoute("/app") ? "fill" : "regular"} aria-hidden />
                </Link>
              </DockItem>
              {links.map(({ href, label, Icon }) => {
                const active = activeRoute(href);
                return (
                  <DockItem key={href} label={label} active={active}>
                    <Link href={href} prefetch={false} className={styles.control} aria-label={label} aria-current={active ? "page" : undefined}>
                      <Icon size={24} weight={active ? "fill" : "regular"} aria-hidden />
                    </Link>
                  </DockItem>
                );
              })}
              <DockItem label="Nova postagem">
                <button type="button" className={styles.control} data-primary aria-label="Nova postagem" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event(COMPOSE_OPEN_EVENT))}>
                  <Plus size={25} weight="bold" aria-hidden />
                </button>
              </DockItem>
              <DockItem label="Perfil" active={profileActive}>
                <Link href="/app/profile" prefetch={false} aria-label="Perfil" aria-current={profileActive ? "page" : undefined} className={styles.control}>
                  <UserCircle size={24} weight={profileActive ? "fill" : "regular"} aria-hidden />
                </Link>
              </DockItem>
              <DockDivider className={styles.divider} />
              {user && (
                <div ref={account} className={styles.account} onBlur={(event) => {
                  if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setAccountPath(null);
                }}>
                  <DockItem label="Conta" suppressLabel={accountOpen}>
                    <button ref={accountTrigger} type="button" className={styles.control} aria-label="Conta" aria-expanded={accountOpen} aria-controls={accountOpen ? accountId : undefined}
                      onClick={() => setAccountPath(accountOpen ? null : pathname)}>
                      <DockPortrait key={user.avatarUrl || user.name} name={user.name} src={user.avatarUrl} />
                      {user.role === "admin" && pending > 0 && <span className={styles.pendingDot} aria-hidden />}
                    </button>
                  </DockItem>
                  <AnimatePresence>
                    {accountOpen && (
                      <AccountPanel id={accountId} panelRef={accountPanel} reduced={!motionEnabled}>
                        <div className={styles.accountHead}>
                          <span className={styles.accountPortrait} aria-hidden>
                            <DockPortrait name={user.name} src={user.avatarUrl} />
                          </span>
                          <span className={styles.accountName} title={user.name}>{user.name}</span>
                        </div>
                        <div className={styles.accountLinks}>
                          <button type="button" onClick={toggle}>
                            {theme === "light" ? <Moon size={17} aria-hidden /> : <Sun size={17} aria-hidden />}
                            <span>{themeLabel}</span>
                          </button>
                          <Link href="/app/settings" onClick={() => setAccountPath(null)}>
                            <GearSix size={17} aria-hidden />
                            <span>Configurações</span>
                          </Link>
                          <Link href={"/app/u/" + user.id} onClick={() => setAccountPath(null)}>
                            <UserCircle size={17} aria-hidden />
                            <span>Meu perfil público</span>
                          </Link>
                          {!hostedUser && user.role === "admin" && (
                            LOCAL_DEV_MODE ? (
                              <Link href="/app/admin" onClick={() => setAccountPath(null)}>
                                <ShieldCheck size={17} aria-hidden />
                                <span>Painel local</span>
                              </Link>
                            ) : (
                              <a href={PANEL_URL} target="_blank" rel="noopener noreferrer" onClick={() => setAccountPath(null)}>
                                <ShieldCheck size={17} aria-hidden />
                                <span>Nullysh Panel {pending > 0 && <span>({pending})</span>}</span>
                                <ArrowSquareOut size={13} className={styles.externalIcon} aria-hidden />
                              </a>
                            )
                          )}
                          {!hostedUser && LOCAL_DEV_MODE && (
                            <Link href="/login" onClick={() => setAccountPath(null)}>
                              <ArrowsLeftRight size={16} aria-hidden />
                              <span>Trocar perfil de teste</span>
                            </Link>
                          )}
                        </div>
                        <div className={styles.accountFooter}>
                          <button type="button" role="switch" aria-checked={motionEnabled} disabled={reduceMotion} onClick={() => saveMotionPreference(!motionEnabled)}>
                            <span className={styles.motionSwitch} aria-hidden />
                            <span>{reduceMotion ? "Movimento reduzido" : "Animar dock"}</span>
                          </button>
                          <button type="button" className={styles.accountExit} disabled={signingOut} onClick={async () => {
                            if (signingOut) return;
                            setSigningOut(true); setSignOutError("");
                            try {
                              if (hostedUser) {
                                const response = await fetch("/api/auth/sign-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
                                if (!response.ok) throw new Error();
                              } else await logout();
                              window.location.assign("/login");
                            } catch { setSignOutError("Não foi possível sair. Tente novamente."); setSigningOut(false); }
                          }}>
                            <SignOut size={16} aria-hidden /> {signingOut ? "Saindo…" : "Sair"}
                          </button>
                          {signOutError && <p role="alert">{signOutError}</p>}
                        </div>
                      </AccountPanel>
                    )}
                  </AnimatePresence>
                </div>
              )}
              <DockItem label="Minimizar dock">
                <button ref={collapseTrigger} type="button" className={styles.control} data-secondary aria-label="Minimizar dock" aria-controls={dockId} aria-expanded onClick={() => changeMinimized(true)}>
                  <CaretDown size={17} weight="bold" aria-hidden />
                </button>
              </DockItem>
            </Dock>
          </DockPanel>
        )}
      </AnimatePresence>
    </div>
  );
}

function DockPortrait({ name, src }: { name: string; src?: string | null }) {
  const [failed, setFailed] = useState(false);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("pt-BR") || "N";
  if (src && !failed) return <Image className={styles.avatar} src={src} alt="" width={30} height={30} unoptimized onError={() => setFailed(true)} />;
  return <span className={styles.avatar}>{initials}</span>;
}

function AccountPanel({ id, panelRef, children, reduced }: { id: string; panelRef: React.RefObject<HTMLDivElement | null>; children: ReactNode; reduced: boolean }) {
  const present = useIsPresent();
  return (
    <motion.div id={id} ref={panelRef} className={styles.accountPanel} role="group" aria-label="Menu da conta" inert={!present}
      initial={{ opacity: 0, y: reduced ? 0 : 8, scale: reduced ? 1 : 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: reduced ? 0 : 5, transition: reduced ? STILL : FADE }}
      transition={reduced ? STILL : ENTER}
    ><div className={styles.accountBody}>{children}</div></motion.div>
  );
}
