"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useForumTheme } from "@/components/theme-provider";
import {
  exploreLanguageLabels, forumSettingsFor, notificationCategoryLabels, useForumSettings,
  type ForumSettings, type ExploreLanguagePreference, type NotificationCategory,
} from "@/lib/forum-settings";
import { parseForumTheme } from "@/lib/forum-theme";
import type { UserPublic } from "@/lib/types";
import styles from "./settings-preferences-panel.module.css";

type Props = { user: UserPublic; hostedSettings?: ForumSettings };

function usePreferences(userId: string, hostedSettings?: ForumSettings) {
  const router = useRouter();
  const local = useForumSettings((state) => forumSettingsFor(state.byAccount, userId));
  const updateLocal = useForumSettings((state) => state.update);
  const [remote, setRemote] = useState(hostedSettings);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  async function update(id: string, changes: (previous: ForumSettings) => Partial<ForumSettings>) {
    if (!remote) { updateLocal(id, changes); return; }
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/neon-preview/account/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes(remote)),
      });
      if (!response.ok) throw new Error("Preferences update failed");
      const result: { settings: ForumSettings } = await response.json();
      setRemote(result.settings);
      router.refresh();
    } catch {
      setError("Não foi possível salvar as preferências. Tente novamente.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }
  return { settings: remote ?? local, update, saving, error };
}
const languages = Object.entries(exploreLanguageLabels) as [ExploreLanguagePreference, string][];
const categories = Object.entries(notificationCategoryLabels) as [NotificationCategory, string][];

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={styles.group} aria-labelledby={id}>
      <header className={styles.sectionHeader}>
        <h2 id={id}>{title}</h2>
        {note && <p>{note}</p>}
      </header>
      <div className={styles.card}>{children}</div>
    </section>
  );
}

function Switch({ title, hint, checked, onChange }: {
  title: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void;
}) {
  const detail = useId();
  const label = useId();
  return <label className={styles.row}>
    <span className={styles.copy}><span id={label} className={styles.label}>{title}</span>{hint && <span id={detail} className={styles.hint}>{hint}</span>}</span>
    <input className={styles.switch} type="checkbox" role="switch" aria-labelledby={label} aria-describedby={hint ? detail : undefined}
      checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} />
  </label>;
}

export function SettingsPreferencesPanel({ user, hostedSettings }: Props) {
  const { settings, update, saving, error } = usePreferences(user.id, hostedSettings);
  const { preference, setPreference } = useForumTheme();
  return <fieldset className={styles.panel} disabled={saving}>
    {error && <p role="alert" className={styles.footnote}>{error}</p>}
    <Group title="Aparência e acessibilidade">
      <label className={styles.row}>
        <span className={styles.copy}><span className={styles.label}>Tema</span><span className={styles.hint}>A escolha do fórum vale neste navegador.</span></span>
        <select className={styles.select} aria-label="Tema" value={preference} onChange={(e) => setPreference(parseForumTheme(e.currentTarget.value))}>
          <option value="dark">Escuro</option><option value="light">Claro</option><option value="system">Sistema</option>
        </select>
      </label>
      <Switch title="Reduzir movimento" hint="Usa transições mais simples nas telas do fórum." checked={settings.reducedMotion}
        onChange={(reducedMotion) => update(user.id, () => ({ reducedMotion }))} />
      <Switch title="Reproduzir GIFs automaticamente" hint="Quando desativado, os GIFs nos posts e comentários só carregam ao selecionar Reproduzir." checked={settings.autoplayGifs}
        onChange={(autoplayGifs) => update(user.id, () => ({ autoplayGifs }))} />
    </Group>

    <Group title="Feed e Explorar">
      <label className={styles.row}>
        <span className={styles.copy}><span className={styles.label}>Aba inicial do feed</span><span className={styles.hint}>Você ainda pode trocar de aba quando quiser.</span></span>
        <select className={styles.select} aria-label="Aba inicial do feed" value={settings.defaultFeed}
          onChange={(e) => { const defaultFeed = e.currentTarget.value === "following" ? "following" : "for-you"; update(user.id, () => ({ defaultFeed })); }}>
          <option value="for-you">Para você</option><option value="following">Seguindo</option>
        </select>
      </label>
      <fieldset className={styles.languageSet}>
        <legend>Meus idiomas no Explorar</legend>
        <p className={styles.hint}>Se você não escolher nenhum, usamos as preferências do navegador. A busca estima o idioma do texto.</p>
        <div className={styles.chips}>
          {languages.map(([id, label]) => <label key={id} className={styles.chip}>
            <input type="checkbox" checked={settings.exploreLanguages.includes(id)} onChange={(e) => {
              const checked = e.currentTarget.checked;
              update(user.id, ({ exploreLanguages }) => ({
                exploreLanguages: checked ? [...exploreLanguages, id] : exploreLanguages.filter((lang) => lang !== id),
              }));
            }} /> <span>{label}</span>
          </label>)}
        </div>
      </fieldset>
    </Group>
    <p className={styles.footnote}>{hostedSettings ? "O tema vale neste navegador. As demais preferências são salvas na conta." : "As preferências ficam neste navegador; não são sincronizadas com outros dispositivos."}</p>
  </fieldset>;
}

export function SettingsNotificationsPanel({ user, hostedSettings }: Props) {
  const { settings, update, saving, error } = usePreferences(user.id, hostedSettings);
  const { quietHours } = settings;
  const identical = quietHours.enabled && quietHours.start === quietHours.end;
  return <fieldset className={styles.panel} disabled={saving}>
    {error && <p role="alert" className={styles.footnote}>{error}</p>}
    <Group title="Na central de notificações" note="Escolha o que aparece no sino e nas prévias flutuantes. Você pode reativar uma categoria sem perder o histórico.">
      {categories.map(([id, label]) => <Switch key={id} title={label} checked={settings.notifications[id]}
        onChange={(enabled) => update(user.id, ({ notifications }) => ({ notifications: { ...notifications, [id]: enabled } }))} />)}
    </Group>
    <Group title="Alertas na tela">
      <Switch title="Prévia flutuante" hint="Mostra um aviso no canto da tela quando você recebe uma notificação no fórum." checked={settings.popups}
        onChange={(popups) => update(user.id, () => ({ popups }))} />
      <Switch title="Horário silencioso" hint="Pausa as prévias no horário do dispositivo. As notificações continuam no sino." checked={quietHours.enabled}
        onChange={(enabled) => update(user.id, ({ quietHours }) => ({ quietHours: { ...quietHours, enabled } }))} />
      {quietHours.enabled && <div className={styles.clock}>
        {([["start", "Início"], ["end", "Fim"]] as const).map(([key, label]) => <label key={key} className={styles.timeLabel}>
          {label}
          <span className="field-control">
            <input type="time" value={quietHours[key]} className={styles.select} onChange={(e) => {
              const value = e.currentTarget.value;
              if (value) update(user.id, ({ quietHours }) => ({ quietHours: { ...quietHours, [key]: value } }));
            }} />
          </span>
        </label>)}
        {identical && <p className={styles.hint} role="status">Use horários diferentes para ativar o silêncio.</p>}
      </div>}
    </Group>
    <p className={styles.footnote}>{hostedSettings ? "As preferências são salvas na conta. E-mail e push não estão ativos nesta versão." : "Esses controles valem neste navegador. E-mail e push não estão ativos nesta versão."}</p>
  </fieldset>;
}
