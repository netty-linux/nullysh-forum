"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { hiddenWordsFor, MAX_HIDDEN_WORD_LENGTH, MAX_HIDDEN_WORDS, useHiddenWords } from "@/lib/hidden-words";

export function HiddenWordsSettings({ userId }: { userId: string }) {
  const words = useHiddenWords((state) => hiddenWordsFor(state.byAccount, userId));
  const add = useHiddenWords((state) => state.add);
  const remove = useHiddenWords((state) => state.remove);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const input = useRef<HTMLInputElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    const result = add(userId, draft);
    if (result !== "added") {
      setError(result === "duplicate" ? "Este termo já está na sua lista."
        : result === "limit" ? "Remova um termo antes de adicionar outro."
        : "Digite uma palavra ou frase com letras ou números.");
      return;
    }
    setDraft("");
    setError("");
    setNotice("Termo adicionado.");
    input.current?.focus();
  }

  return (
    <section aria-labelledby="hidden-words-title" className="mt-[var(--space-4)] space-y-[var(--space-3)] rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface-elevated)] p-[var(--space-4)] shadow-[var(--shadow-sm)]">
      <h2 id="hidden-words-title" className="text-[var(--text-15)] font-semibold text-[var(--text-primary)]">Palavras ocultas</h2>
      <p className="text-[var(--text-13)] text-[var(--text-secondary)]">
        Oculta publicações cujo título ou texto inclui os termos escolhidos no feed e no Explorar.
        A preferência vale apenas para esta conta e neste navegador. Não afeta comentários.
      </p>
      <form onSubmit={submit} className="space-y-[var(--space-2)]">
        <Input ref={input} name="hidden-word" label="Palavra ou frase" value={draft}
          onChange={(event) => { setDraft(event.target.value); setError(""); setNotice(""); }}
          error={error} maxLength={MAX_HIDDEN_WORD_LENGTH} autoComplete="off" spellCheck={false} />
        <Button type="submit" size="lg" disabled={!draft.trim() || words.length >= MAX_HIDDEN_WORDS}>Ocultar termo</Button>
      </form>
      <p role="status" className="text-[var(--text-13)] text-[var(--text-secondary)]">
        {notice ? notice + " " : ""}{words.length} de {MAX_HIDDEN_WORDS} termos.
      </p>
      {words.length > 0 && (
        <ul aria-label="Termos ocultos" className="divide-y divide-[var(--border)]">
          {words.map((word) => (
            <li key={word} className="flex items-center justify-between gap-[var(--space-2)] py-[var(--space-1)]">
              <span className="min-w-0 break-words text-[var(--text-14)]">{word}</span>
              <Button size="lg" variant="outline" aria-label={"Remover termo " + word} onClick={() => {
                remove(userId, word);
                setError("");
                setNotice("Termo removido.");
                input.current?.focus();
              }}>Remover</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
