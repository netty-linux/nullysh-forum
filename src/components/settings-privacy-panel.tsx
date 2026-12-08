"use client";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { HiddenWordsSettings } from "@/components/hidden-words-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthStore } from "@/lib/auth-store";
import { useBlockStore } from "@/lib/block-store";
import { normalizeSearch } from "@/lib/discovery-search";
import { EMPTY_MUTED_TOPICS, useFeedPreferences } from "@/lib/feed-preferences";
import { mutedAccountsFor, useMutedAccounts } from "@/lib/muted-accounts";
import { useSocialStore } from "@/lib/social-store";
import type { UserPublic } from "@/lib/types";
import { useMemo, useRef, useState, type ReactNode, type Ref } from "react";

type PublicLabel = Pick<UserPublic, "id" | "name" | "username">;
const panelStyle = "space-y-3 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface-elevated)] p-4 text-[var(--text-primary)] shadow-[var(--shadow-sm)]";
const prose = "text-[var(--text-13)] leading-relaxed text-[var(--text-secondary)]";
const listStyle = "divide-y divide-[var(--border)]";
const row = "flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2";
const actions = "flex flex-wrap gap-2";

function Panel({ id, title, note, children, headingRef }: { id: string; title: string; note: string; children: ReactNode; headingRef?: Ref<HTMLHeadingElement> }) {
  return (
    <section aria-labelledby={id} className={panelStyle}>
      <h2 id={id} ref={headingRef} tabIndex={headingRef ? -1 : undefined} className="w-fit rounded-sm text-[var(--text-15)] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">{title}</h2>
      <p className={prose}>{note}</p>
      {children}
    </section>
  );
}

function ProfileLabel({ profile }: { profile?: PublicLabel }) {
  const handle = profile?.username?.trim().replace(/^@+/, "");
  return <span className="min-w-0 break-words text-[var(--text-14)]">
    <span className="block font-medium">{profile?.name?.trim() || "Conta não disponível"}</span>
    {handle && <span className={prose}>@{handle}</span>}
  </span>;
}

export function SettingsPrivacyPanel({ user }: { user: UserPublic }) {
  const profiles = useAuthStore((state) => state.users);
  const blocks = useBlockStore((state) => state.blocks);
  const block = useBlockStore((state) => state.blockUser);
  const unblock = useBlockStore((state) => state.unblockUser);
  const muted = useMutedAccounts((state) => mutedAccountsFor(state.byAccount, user.id));
  const mute = useMutedAccounts((state) => state.mute);
  const unmute = useMutedAccounts((state) => state.unmute);
  const topics = useFeedPreferences((state) => state.mutedTopics[user.id] ?? EMPTY_MUTED_TOPICS);
  const unmuteTopic = useFeedPreferences((state) => state.unmuteTopic);
  const removeFollowEdge = useSocialStore((state) => state.removeFollowEdge);
  const [query, setQuery] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<PublicLabel | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const anchors = {
    blocked: useRef<HTMLHeadingElement>(null),
    muted: useRef<HTMLHeadingElement>(null),
    topics: useRef<HTMLHeadingElement>(null),
  };

  const profilesById = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);
  const blockLists = useMemo(() => {
    const owned = new Set<string>();
    const received = new Set<string>();
    for (const relation of blocks) {
      if (relation.blockerId === user.id) owned.add(relation.blockedId);
      if (relation.blockedId === user.id) received.add(relation.blockerId);
    }
    return { owned, received };
  }, [blocks, user.id]);

  const term = normalizeSearch(query.replace(/^\s*@+/, ""));
  const matches: PublicLabel[] = [];
  if (term.length >= 2) {
    for (const profile of profiles) {
      if (profile.id === user.id || blockLists.received.has(profile.id) || blockLists.owned.has(profile.id)) continue;
      if ([profile.name, profile.username].some((value) => typeof value === "string" && normalizeSearch(value).includes(term))) {
        matches.push({ id: profile.id, name: profile.name, username: profile.username });
        if (matches.length >= 6) break;
      }
    }
  }

  function updateNotice(message: string, problem = false) {
    setError(problem ? message : "");
    setFeedback(problem ? "" : message);
  }

  function confirmBlock() {
    if (!confirmTarget) return;
    const result = block(user.id, confirmTarget.id);
    if (!result.ok) { updateNotice(result.error, true); return; }
    removeFollowEdge(user.id, confirmTarget.id);
    removeFollowEdge(confirmTarget.id, user.id);
    setConfirmTarget(null);
    setQuery("");
    updateNotice("Conta bloqueada neste navegador.");
    input.current?.focus();
  }

  return (
    <div className="space-y-4">
      <p className={prose}>
        Estes controles valem só para sua conta neste navegador. Bloquear restringe o perfil e oculta os posts; silenciar muda o que você vê sem desfazer o seguimento. Não são permissões do servidor.
      </p>
      <Panel id="privacy-search" title="Encontrar uma conta" note="Busque por nome ou @ para bloquear ou silenciar alguém.">
        <Input ref={input} name="privacy-account" label="Nome ou @ da conta" value={query}
          onChange={(event) => setQuery(event.target.value)} maxLength={100} autoComplete="off" />
        {term.length >= 2 && (matches.length ? (
          <ul aria-label="Contas encontradas" className={listStyle}>
            {matches.map((profile) => (
              <li key={profile.id} className={row}>
                <ProfileLabel profile={profile} />
                <span className={actions}>
                  <Button size="lg" variant="outline" disabled={muted.includes(profile.id)}
                    aria-label={"Silenciar " + profile.name} onClick={() => {
                      const result = mute(user.id, profile.id);
                      if (result === "muted") {
                        updateNotice("Conta silenciada.");
                        input.current?.focus();
                      } else if (result !== "already") {
                        updateNotice(result === "limit" ? "Remova uma conta silenciada antes de adicionar outra." : "Não foi possível silenciar esta conta.", true);
                      }
                    }}>{muted.includes(profile.id) ? "Silenciada" : "Silenciar"}</Button>
                  <Button size="lg" variant="outline" aria-label={"Bloquear " + profile.name} onClick={() => setConfirmTarget(profile)}>Bloquear</Button>
                </span>
              </li>
            ))}
          </ul>
        ) : <p className={prose} role="status">Nenhuma conta encontrada.</p>)}
      </Panel>
      <p className={feedback ? prose : "sr-only"} role="status">{feedback}</p>
      {error && <p className="text-sm font-medium text-red-700 dark:text-red-300" role="alert">{error}</p>}
      <Panel id="privacy-blocked" headingRef={anchors.blocked} title="Contas bloqueadas" note="Desbloquear não faz vocês voltarem a se seguir.">
        {!blockLists.owned.size ? <p className={prose}>Você não bloqueou nenhuma conta.</p> : (
          <ul aria-label="Suas contas bloqueadas" className={listStyle}>
            {[...blockLists.owned].map((id, index) => {
              const profile = profilesById.get(id);
              return <li key={id} className={row}>
                <ProfileLabel profile={profile} />
                <Button size="lg" variant="outline" aria-label={"Desbloquear " + (profile?.name || "conta " + (index + 1))} onClick={() => {
                  const result = unblock(user.id, id);
                  updateNotice(result.ok ? "Conta desbloqueada." : result.error, !result.ok);
                  anchors.blocked.current?.focus();
                }}>Desbloquear</Button>
              </li>;
            })}
          </ul>
        )}
      </Panel>
      <Panel id="privacy-muted" headingRef={anchors.muted} title="Contas silenciadas" note="As publicações dessas contas não aparecem no feed ou no Explorar. Você ainda pode abrir o perfil e os links diretos.">
        {!muted.length ? <p className={prose}>Você não silenciou nenhuma conta.</p> : (
          <ul aria-label="Suas contas silenciadas" className={listStyle}>
            {muted.map((id, index) => {
              const profile = profilesById.get(id);
              return <li key={id} className={row}>
                <ProfileLabel profile={profile} />
                <Button size="lg" variant="outline" aria-label={"Voltar a ver " + (profile?.name || "conta " + (index + 1))} onClick={() => {
                  unmute(user.id, id);
                  updateNotice("Conta reativada no feed e no Explorar.");
                  anchors.muted.current?.focus();
                }}>Voltar a ver</Button>
              </li>;
            })}
          </ul>
        )}
      </Panel>
      <Panel id="privacy-topics" headingRef={anchors.topics} title="Temas silenciados" note="São os assuntos que você escolheu remover das recomendações em Para você.">
        {!topics.length ? <p className={prose}>Você não silenciou nenhum tema.</p> : (
          <ul aria-label="Seus temas silenciados" className={listStyle}>
            {topics.map((topic) => <li key={topic.key} className={row}>
              <span className="min-w-0 break-words text-[var(--text-14)]">{topic.label}</span>
              <Button size="lg" variant="outline" aria-label={"Voltar a ver " + topic.label} onClick={() => {
                unmuteTopic(user.id, topic.key);
                updateNotice("Tema reativado em Para você.");
                anchors.topics.current?.focus();
              }}>Voltar a ver</Button>
            </li>)}
          </ul>
        )}
      </Panel>
      <HiddenWordsSettings userId={user.id} />
      <ConfirmDialog open={Boolean(confirmTarget)} title={"Bloquear " + (confirmTarget?.name || "esta conta") + "?"}
        description="Neste navegador, o perfil e os posts ficam restritos, e o seguimento é removido nos dois sentidos."
        confirmLabel="Bloquear conta" onConfirm={confirmBlock}
        onCancel={() => { setConfirmTarget(null); input.current?.focus(); }} />
    </div>
  );
}

