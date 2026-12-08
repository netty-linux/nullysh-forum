"use client";

import { EmptyState } from "@/components/empty-state";
import { useAuth } from "@/hooks/use-auth";
import { useAuthStore } from "@/lib/auth-store";
import { useBlockStore } from "@/lib/block-store";
import { DISCOVERY_BATCH, includesTerms, indexSharedLinks, searchTerms } from "@/lib/discovery-search";
import {
  browserExploreLanguages, defaultExploreFilters, exploreMedia, exploreOptions, exploreThumbnail,
  matchesExploreFilters, normalizeExploreFilters, type ExploreFilters,
} from "@/lib/explore-filters";
import { buildExploreShelves, indexExploreTopics, normalizeExploreTopic } from "@/lib/explore-discovery";
import { postRankScore } from "@/lib/feed-rank";
import { forumSettingsFor, useForumSettings, type ExploreLanguagePreference } from "@/lib/forum-settings";
import { mutedAccountsFor, useMutedAccounts } from "@/lib/muted-accounts";
import { useForumStore } from "@/lib/forum-store";
import { hiddenWordsFor, makeHiddenWordsMatcher, useHiddenWords } from "@/lib/hidden-words";
import { useRemoteFeed } from "@/lib/remote-feed-store";
import type { Post } from "@/lib/types";
import { ArrowRight, ArrowSquareOut, Compass, Fire, ImageSquare, LinkSimple, MagnifyingGlass, SlidersHorizontal, Sparkle, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { ExploreBannerArt } from "./explore-banner-art";
import styles from "./explore.module.css";

const categories = { all: "Tudo", posts: "Posts", people: "Pessoas", tools: "Ferramentas" } as const;
type Category = keyof typeof categories;
const facetLabels = { media: "Tipo de mídia", language: "Idioma", period: "Período", order: "Ordenar por" };
const facets = Object.keys(facetLabels) as (keyof ExploreFilters)[];
type View = { query: string; topic: string; tab: Category; filters: ExploreFilters; limit: number; y: number };
const initial: View = { query: "", topic: "", tab: "all", filters: defaultExploreFilters, limit: DISCOVERY_BATCH, y: 0 };

function readView(key: string): View {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!data || typeof data !== "object") return initial;
    return {
      query: typeof data.query === "string" ? data.query.slice(0, 100) : "",
      tab: typeof data.tab === "string" && Object.hasOwn(categories, data.tab) ? data.tab : "all",
      topic: normalizeExploreTopic(data.topic),
      filters: normalizeExploreFilters(data.filters),
      limit: Number.isInteger(data.limit) ? Math.max(DISCOVERY_BATCH, Math.min(data.limit, 2000)) : DISCOVERY_BATCH,
      y: Number.isFinite(data.y) ? Math.max(data.y, 0) : 0,
    };
  } catch { return initial; }
}

function postHref(id: string) {
  return "/app?post=" + encodeURIComponent(id);
}
function label<K extends keyof ExploreFilters>(key: K, value: ExploreFilters[K]) {
  return (exploreOptions[key] as Record<string, string>)[value];
}
function postLabel(post: Post) {
  return post.title?.trim() || post.content.trim() || (exploreMedia(post) === "gif" ? "Publicação com GIF" : "Publicação com foto");
}

function Preview({ src, tile = false, eager = false }: { src: string; tile?: boolean; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  return <span className={tile ? styles.tileMedia : styles.thumb} aria-hidden="true">
    {failed ? <ImageSquare size={23} /> :
      // Intentionally native: bytes stay on the same origin and are never sent to an optimizer.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setFailed(true)} />}
  </span>;
}

function PostRow({ post, thumbnails, talent = false }: { post: Post; thumbnails: boolean; talent?: boolean }) {
  const src = thumbnails && !post.gifUrl ? exploreThumbnail(post.imageUrl) : null;
  return <li className={styles.result} data-talent={talent || undefined}>
    <Link href={postHref(post.id)} prefetch={false} className={src ? styles.withThumb : styles.row}>
      {src && <Preview key={src} src={src} />}
      <span className={styles.rowCopy}>
        <span className={styles.eyebrow}>{talent && <span className={styles.avatarInitial} aria-hidden="true">{Array.from(post.authorName.trim())[0]?.toLocaleUpperCase("pt-BR") || "?"}</span>}{post.authorName}{post.gifUrl && <span className={styles.badge}>GIF</span>}</span>
        <span className={styles.title}>{postLabel(post)}</span>
        {post.title && post.content.trim() && <span className={styles.context}>{post.content}</span>}
      </span>
    </Link>
  </li>;
}

export function ExploreScreen({ userId, canReadVip, isAdmin, hostedPosts, hostedPeople, hostedLanguages }: {
  userId: string;
  canReadVip: boolean;
  isAdmin: boolean;
  hostedPosts?: Post[];
  hostedLanguages?: readonly ExploreLanguagePreference[];
  hostedPeople?: { id: string; name: string; username: string | null; bio: string }[];
}) {
  const storageKey = "nullysh:explore:v1:" + userId;
  // This component mounts only after auth hydration; this state never crosses profiles.
  const [view, setView] = useState(() => readView(storageKey));
  const restoreY = useRef(view.y);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);
  const [pending, setPending] = useState<ExploreFilters>(view.filters);
  const trigger = useRef<HTMLButtonElement>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const deferredQuery = useDeferredValue(view.query.trim());
  const terms = useMemo(() => searchTerms(deferredQuery), [deferredQuery]);
  const localLanguages = useForumSettings((s) => forumSettingsFor(s.byAccount, userId).exploreLanguages);
  const muted = useMutedAccounts((s) => mutedAccountsFor(s.byAccount, userId));
  const browserLanguages = useMemo(() => browserExploreLanguages(typeof navigator === "undefined" ? [] : navigator.languages), []);
  const preferred = hostedLanguages ?? localLanguages;
  const languages = preferred.length ? preferred : browserLanguages;
  const localPeople = useAuthStore((s) => s.users);
  const people = hostedPeople ?? localPeople;
  const blocks = useBlockStore((s) => s.blocks);
  const words = useHiddenWords((s) => hiddenWordsFor(s.byAccount, userId));
  const localPosts = useForumStore((s) => s.posts);
  const posts = hostedPosts ?? localPosts;
  const comments = useForumStore((s) => s.comments);
  const reposts = useForumStore((s) => s.reposts);
  const hasMoreRemotePosts = useRemoteFeed((s) => s.hasMoreRemotePosts);
  const loadingRemotePosts = useRemoteFeed((s) => s.loadingRemotePosts);
  const remotePostsError = useRemoteFeed((s) => s.remotePostsError);
  const loadMoreRemotePosts = useRemoteFeed((s) => s.loadMoreRemotePosts);

  const denied = useMemo(() => {
    const ids = new Set<string>();
    for (const relation of blocks) {
      if (relation.blockerId === userId) ids.add(relation.blockedId);
      if (relation.blockedId === userId) ids.add(relation.blockerId);
    }
    return ids;
  }, [blocks, userId]);

  const catalog = useMemo(() => {
    const hidden = makeHiddenWordsMatcher(words);
    const quiet = new Set(muted);
    // Unknown community membership is not a reason to include restricted posts.
    return posts.filter((p) => !denied.has(p.authorId) && !quiet.has(p.authorId) && (!p.vipOnly || canReadVip) &&
      (!p.communityId || p.authorId === userId || isAdmin) && !hidden(p));
  }, [posts, denied, canReadVip, userId, isAdmin, words, muted]);

  const { filters, tab, limit } = view;
  const active = facets.filter((key) => filters[key] !== defaultExploreFilters[key]);
  const topicsVisible = !view.query.trim() && (tab === "all" || tab === "posts");
  const topic = topicsVisible ? view.topic : "";
  const topicIndex = useMemo(() => indexExploreTopics(catalog), [catalog]);
  const topicOptions = topic && !topicIndex.suggestions.includes(topic) ? [...topicIndex.suggestions, topic] : topicIndex.suggestions;
  const discovery = tab === "all" && !view.query.trim() && !active.length;
  const readsPosts = tab !== "people";
  const filteredPosts = useMemo(() => {
    if (!readsPosts) return [];
    const items = catalog.filter((post) => (!topic || topicIndex.byId.get(post.id)?.includes(topic)) && matchesExploreFilters(post, filters, languages, now));
    return items.map((post) => ({
      post,
      date: Date.parse(post.createdAt) || 0,
      rank: filters.order === "recent" ? 0 : postRankScore(post, now),
    })).sort((a, b) => b.rank - a.rank || b.date - a.date || a.post.id.localeCompare(b.post.id)).map(({ post }) => post);
  }, [catalog, filters, languages, now, readsPosts, topic, topicIndex]);

  const selectedPosts = useMemo(() => tab === "people" || tab === "tools" ? [] :
    filteredPosts.filter((post) => includesTerms([post.title, post.content, post.authorName, post.communityName].join(" "), terms)),
  [filteredPosts, tab, terms]);
  // Post filters apply to the source publication. People do not have a post date or media type.
  const selectedLinks = useMemo(() => (tab === "tools" || (tab === "all" && !discovery)) ?
    indexSharedLinks(filteredPosts).filter((link) => includesTerms([link.href, link.context, link.authorName].join(" "), terms)) : [],
  [filteredPosts, discovery, tab, terms]);
  const selectedPeople = useMemo(() => (tab === "people" || (tab === "all" && terms.length > 0)) ?
    people.filter((p) => p.id !== userId && !denied.has(p.id) &&
      includesTerms([p.name, p.username, p.bio].join(" "), terms))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) : [],
  [tab, people, userId, denied, terms]);

  const shelves = useMemo(() => discovery ? buildExploreShelves({
    publicCatalog: catalog, candidates: selectedPosts, comments, reposts, ignoredActors: denied, now,
  }) : { trending: [], talents: [] }, [discovery, catalog, selectedPosts, comments, reposts, denied, now]);
  const discoveryWindow = shelves.trending.slice(0, limit);
  const visual = discoveryWindow.flatMap((post) => {
    const src = post.gifUrl ? null : exploreThumbnail(post.imageUrl);
    return src ? [{ post, src }] : [];
  });
  const visualIds = new Set(visual.map(({ post }) => post.id));
  const discussion = discoveryWindow.filter((post) => !visualIds.has(post.id));
  const sections = Number(!!selectedPosts.length) + Number(!!selectedPeople.length) + Number(!!selectedLinks.length);
  const take = tab === "all" && !discovery ? Math.floor(limit / Math.max(sections, 1)) : limit;
  const total = discovery ? shelves.trending.length + shelves.talents.length : selectedPosts.length + selectedPeople.length + selectedLinks.length;
  const hasNext = discovery ? shelves.trending.length > limit :
    Math.max(selectedPosts.length, selectedPeople.length, selectedLinks.length) > take;

  useEffect(() => {
    try { sessionStorage.setItem(storageKey, JSON.stringify({ ...view, y: restoreY.current || view.y })); } catch {}
  }, [view, storageKey]);

  useEffect(() => {
    const y = restoreY.current;
    if (!y || !total) return;
    let next = 0;
    const frame = requestAnimationFrame(() => {
      next = requestAnimationFrame(() => {
        window.scrollTo({ top: y, behavior: "instant" });
        restoreY.current = 0;
      });
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(next); };
  }, [total]);

  function saveNavigation(event: MouseEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!anchor?.getAttribute("href")?.startsWith("/app")) return;
    try { sessionStorage.setItem(storageKey, JSON.stringify({ ...view, y: window.scrollY })); } catch {}
  }

  function change(patch: Partial<View>) {
    restoreY.current = 0;
    setView((old) => ({ ...old, limit: DISCOVERY_BATCH, y: 0, ...patch }));
  }

  return <div className={styles.screen} onClickCapture={saveNavigation}>
    <header className={styles.header}>
      <div className={styles.headerCopy}>
        <span className={styles.kicker}><Compass weight="fill" size={21} aria-hidden="true" data-explore-heading-icon /> Descobertas da comunidade</span>
        <h1 className={styles.heading}>Explorar</h1>
        <p className={styles.intro}>Ideias, pessoas e ferramentas fora da sua bolha.</p>
      </div>
      <ExploreBannerArt className={styles.bannerArt} />
    </header>
    <div className={styles.controls}>
      <div className={styles.toolbar}>
        <div role="search" className={`${styles.search} field-control`}>
          <label className="sr-only" htmlFor="explore-search">Buscar no fórum</label>
          <MagnifyingGlass size={20} aria-hidden />
          <input id="explore-search" type="search" value={view.query} maxLength={100} autoComplete="off"
            placeholder="Buscar no fórum" onChange={(event) => change({ query: event.target.value })} />
        </div>
        <button className={styles.filterButton} type="button" aria-haspopup="dialog" ref={trigger}
          onClick={() => { setPending(filters); modal.current?.showModal(); }}>
          <SlidersHorizontal size={20} aria-hidden /> Filtros {active.length > 0 && <span className={styles.count}>{active.length}</span>}
        </button>
      </div>

      <div className={styles.tabs} role="group" aria-label="Tipo de resultado">
        {(Object.entries(categories) as [Category, string][]).map(([id, name]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => change({ tab: id })}>{name}</button>
        ))}
      </div>
      {topicsVisible && <div className={styles.topics} role="group" aria-label="Temas do Explorar">
        <button type="button" aria-pressed={!topic} onClick={() => change({ topic: "" })}>Todos os temas</button>
        {topicOptions.map((tag) => <button key={tag} type="button" aria-pressed={topic === tag}
          onClick={() => change({ topic: topic === tag ? "" : tag })}>
          #{tag === "ia" ? "IA" : tag === "dev" ? "Dev" : tag === "design" ? "Design" : tag}
        </button>)}
      </div>}
      {active.length > 0 && <div className={styles.chips} role="group" aria-label="Filtros ativos">
        {active.map((key) => <button key={key} type="button" aria-label={"Remover filtro: " + label(key, filters[key])}
          onClick={() => change({ filters: { ...filters, [key]: defaultExploreFilters[key] } })}>
          {label(key, filters[key])} <X size={13} aria-hidden />
        </button>)}
      </div>}
    </div>

    <dialog className={styles.dialog} aria-labelledby="explore-filter-title" ref={modal}
      onClose={() => trigger.current?.focus()} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <form className={styles.dialogInner} onSubmit={(event) => {
        event.preventDefault(); change({ filters: pending }); modal.current?.close();
      }}>
        <div className={styles.dialogHead}>
          <div><h2 id="explore-filter-title">Filtros</h2><p>Refine as publicações e os links encontrados.</p></div>
          <button type="button" className={styles.iconButton} aria-label="Fechar filtros" onClick={() => modal.current?.close()}><X size={18} /></button>
        </div>
        <div className={styles.facets}>
          {facets.map((key) => (
            <label key={key}>{facetLabels[key]}
              <select value={pending[key]} onChange={(event) => setPending((prev) => normalizeExploreFilters({ ...prev, [key]: event.target.value }))}>
                {Object.entries(exploreOptions[key]).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          ))}
        </div>
        <p className={styles.hint}>O idioma é estimado pelo texto em português, inglês ou espanhol. “Meus idiomas” usa as escolhas em Preferências ou, se estiverem vazias, os idiomas do navegador. Esses filtros não mudam a busca por pessoas.</p>
        <div className={styles.dialogActions}>
          <button className={styles.filterButton} type="button" onClick={() => setPending(defaultExploreFilters)}>Limpar</button>
          <button className={styles.primary} type="submit">Aplicar filtros</button>
        </div>
      </form>
    </dialog>

    <section aria-label={"Resultados: " + categories[tab]} aria-busy={readsPosts && loadingRemotePosts} className={styles.body}>
      <p role="status" className="sr-only">{total === 1 ? "1 resultado" : total + " resultados"}</p>

      {!discovery && total === 0 ? <EmptyState icon={<Compass size={24} />}
        title={terms.length || active.length || topic ? "Nenhum resultado" : "Nada por aqui ainda"}
        description={terms.length || active.length || topic ? "Tente outro termo ou remova um filtro." :
          tab === "tools" ? "Os links compartilhados em publicações aparecem aqui." :
          tab === "people" ? "Os perfis públicos disponíveis no app aparecem aqui." :
          "As descobertas da comunidade aparecem aqui quando forem publicadas."} /> : null}

      {discovery && <section className={styles.trending} aria-labelledby="explore-trending">
        <div className={styles.sectionHead}>
          <h2 id="explore-trending"><Fire size={19} weight="fill" aria-hidden="true" />Em alta</h2>
          {discoveryWindow.length > 0 && <span>Engajamento recente</span>}
        </div>
        {shelves.trending.length === 0 && <div className={styles.discoveryEmpty}>
          <p>{topic ? "Ainda não há publicações em alta neste tema." : "Ainda não há publicações em alta."}</p>
          <button className={styles.textAction} type="button" onClick={() => change({ tab: "posts" })}>Ver publicações <ArrowRight size={15} aria-hidden="true" /></button>
        </div>}
        {visual.length > 0 && <div className={styles.group}>
          <ul className={styles.gallery} data-featured={visual.length % 3 === 2 || undefined} aria-label="Galeria de fotos">
            {visual.map(({ post, src }, i) => <li key={post.id}>
              <Link href={postHref(post.id)} prefetch={false} className={styles.tile}>
                <Preview key={src} src={src} tile eager={i === 0} />
                <span className={styles.tileCaption}>
                  <span><span className={styles.title}>{postLabel(post)}</span><span className={styles.eyebrow}>{post.authorName}</span></span>
                  <ArrowRight size={17} aria-hidden />
                </span>
              </Link>
            </li>)}
          </ul>
        </div>}
        {discussion.length > 0 && <div className={styles.group}>
          {visual.length > 0 && <h3 className={styles.subhead}>Conversas em alta</h3>}
          <ul className={styles.conversations} aria-label="Conversas em alta">
            {discussion.map((post) => <PostRow key={post.id} post={post} thumbnails={false} />)}
          </ul>
        </div>}
      </section>}

      {!discovery && selectedPosts.length > 0 && <div className={styles.group}>
        {tab === "all" && <div className={styles.sectionHead}><h2>Posts</h2></div>}
        <ul className={styles.results} aria-label="Posts">
          {selectedPosts.slice(0, take).map((post) => <PostRow key={post.id} post={post} thumbnails />)}
        </ul>
      </div>}

      {discovery && <section className={styles.talents} aria-labelledby="explore-talents">
        <div className={styles.sectionHead}>
          <h2 id="explore-talents"><Sparkle size={19} weight="fill" aria-hidden="true" />Novos talentos</h2>
        </div>
        {shelves.talents.length ? <ul className={styles.talentGrid} aria-label="Publicações de novos talentos">
          {shelves.talents.map((post) => <PostRow key={post.id} post={post} thumbnails talent />)}
        </ul> : <p className={styles.hint}>{topic ? "Ainda não há novos criadores neste tema." : "Quando alguém começar a publicar, você pode descobrir o trabalho aqui."}</p>}
      </section>}

      {selectedPeople.length > 0 && <div className={styles.group}>
        {tab === "all" && <div className={styles.sectionHead}><h2>Pessoas</h2></div>}
        <ul className={styles.results} aria-label="Pessoas">
          {selectedPeople.slice(0, take).map((person) => <li key={person.id} className={styles.result}>
            <Link href={"/app/u/" + encodeURIComponent(person.id)} prefetch={false} className={styles.row}>
              <span className={styles.eyebrow}>{person.username ? "@" + person.username.replace(/^@/, "") : "Perfil"}</span>
              <span className={styles.title}>{person.name}</span>
              {person.bio?.trim() && <span className={styles.context}>{person.bio}</span>}
            </Link>
          </li>)}
        </ul>
      </div>}

      {selectedLinks.length > 0 && <div className={styles.group}>
        {tab === "all" && <div className={styles.sectionHead}><h2>Ferramentas</h2></div>}
        <ul className={styles.results} aria-label="Ferramentas">
          {selectedLinks.slice(0, take).map((link) => <li key={link.id} className={styles.result}>
            <div className={styles.linkRow}>
              <Link href={postHref(link.postId)} prefetch={false} className={styles.row}>
                <span className={styles.eyebrow}><LinkSimple size={15} aria-hidden /> Publicado por {link.authorName}</span>
                <span className={styles.title}>{link.host}</span>
                {link.context && <span className={styles.context}>{link.context}</span>}
              </Link>
              <a className={styles.iconButton} href={link.href} aria-label={"Abrir " + link.host + " em nova aba"}
                target="_blank" rel="noreferrer noopener"><ArrowSquareOut size={19} aria-hidden /></a>
            </div>
          </li>)}
        </ul>
      </div>}

      {hasNext && <button className={styles.more} type="button" onClick={() => setView((old) => ({ ...old, limit: old.limit + DISCOVERY_BATCH }))}>Ver mais resultados</button>}
      {readsPosts && !hasNext && !hostedPosts && (hasMoreRemotePosts || remotePostsError) && <div className={styles.group}>
        {remotePostsError && <p role="status" className={styles.intro}>Não foi possível buscar mais publicações. Os resultados carregados continuam aqui.</p>}
        <button className={styles.more} type="button" disabled={loadingRemotePosts} onClick={() => { void loadMoreRemotePosts().catch(() => {}); }}>
          {loadingRemotePosts ? "Buscando publicações…" : remotePostsError ? "Tentar de novo" : "Buscar em publicações anteriores"}
        </button>
      </div>}
    </section>
  </div>;
}

export default function ExplorePage() {
  const { user, hydrated, isVip } = useAuth();
  return hydrated && user ? <ExploreScreen key={user.id} userId={user.id}
    canReadVip={isVip || user.role === "vip" || user.role === "admin"} isAdmin={user.role === "admin"} /> : null;
}
