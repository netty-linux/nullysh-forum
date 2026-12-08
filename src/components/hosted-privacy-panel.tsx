"use client";

import { useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PrivacySettings } from "@/lib/server/neon/profile-privacy";

type Person = { id: string; name: string; username: string | null };
const section = "space-y-[var(--space-3)] rounded-[var(--radius-lg)] border border-[var(--border)] p-[var(--space-4)]";
const row = "flex flex-wrap items-center justify-between gap-[var(--space-2)]";

export function HostedPrivacyPanel({ current, people }: { current: PrivacySettings; people: Person[] }) {
  const [settings, setSettings] = useState(current);
  const [search, setSearch] = useState("");
  const [word, setWord] = useState("");
  const [target, setTarget] = useState<Person | null>(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function update(kind: "block" | "mute" | "word", value: string, enabled: boolean) {
    if (pending.current) return;
    setFeedback("");
    setError("");
    pending.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/neon-preview/account/privacy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, value, enabled }),
      });
      if (!response.ok) throw new Error();
      setSettings(await response.json());
      if (kind === "word" && enabled) setWord("");
      setFeedback("Configuração salva.");
    } catch {
      setError("Não foi possível salvar a configuração.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const query = search.trim().replace(/^@/, "").toLowerCase();
  const matches = query.length >= 2 ? people.filter((person) => !settings.blocked.includes(person.id) &&
    [person.name, person.username].some((value) => value?.toLowerCase().includes(query))).slice(0, 6) : [];
  const label = (id: string) => people.find((person) => person.id === id)?.name ?? "Conta indisponível";

  return <div className="space-y-[var(--space-4)]">
    <section className={section}>
      <h2 className="font-semibold">Encontrar uma conta</h2>
      <Input label="Nome ou @ da conta" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} />
      {matches.map((person) => <div key={person.id} className={row}>
        <span>{person.name}</span>
        <div className="flex gap-[var(--space-2)]">
          <Button variant="outline" disabled={busy || settings.muted.includes(person.id)} onClick={() => void update("mute", person.id, true)}>Silenciar</Button>
          <Button variant="outline" disabled={busy} onClick={() => setTarget(person)}>Bloquear</Button>
        </div>
      </div>)}
      {query.length >= 2 && !matches.length && <p>Nenhuma conta encontrada.</p>}
    </section>
    {(["block", "mute"] as const).map((kind) => {
      const values = kind === "block" ? settings.blocked : settings.muted;
      return <section key={kind} className={section}>
        <h2 className="font-semibold">{kind === "block" ? "Contas bloqueadas" : "Contas silenciadas"}</h2>
        {values.map((id) => <div key={id} className={row}>
          <span>{label(id)}</span>
          <Button variant="outline" disabled={busy} onClick={() => void update(kind, id, false)}>{kind === "block" ? "Desbloquear" : "Voltar a ver"}</Button>
        </div>)}
        {!values.length && <p>Nenhuma conta nesta lista.</p>}
      </section>;
    })}
    <section className={section}>
      <h2 className="font-semibold">Palavras ocultas</h2>
      <form className={row} onSubmit={(event) => { event.preventDefault(); void update("word", word, true); }}>
        <Input label="Palavra ou expressão" value={word} maxLength={60} onChange={(event) => setWord(event.target.value)} />
        <Button type="submit" disabled={busy || !word.trim() || settings.words.length >= 40}>Adicionar</Button>
      </form>
      {settings.words.map((item) => <div key={item} className={row}>
        <span>{item}</span>
        <Button variant="outline" disabled={busy} onClick={() => void update("word", item, false)}>Remover</Button>
      </div>)}
    </section>
    {feedback && <p role="status">{feedback}</p>}
    {error && <p role="alert">{error}</p>}
    <ConfirmDialog open={!!target} title={"Bloquear " + (target?.name ?? "esta conta") + "?"}
      description="Vocês deixam de se seguir e não verão mais os perfis e as publicações um do outro."
      confirmLabel="Bloquear conta" onCancel={() => setTarget(null)}
      onConfirm={() => { if (target) void update("block", target.id, true); setTarget(null); }} />
  </div>;
}
