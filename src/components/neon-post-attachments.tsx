"use client";

import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ComposerTool } from "@/components/ui/composer-tool";
import { Input } from "@/components/ui/input";
import { ImageCropEditor } from "@/components/image-crop-editor";
import { LazyGif } from "@/components/lazy-gif";
import { WarningCircle } from "@phosphor-icons/react";

export type NeonAttachment = { id: string | null; imageUrl?: string; gifUrl?: string };

export function NeonPostAttachments({ disabled, attachment, onChange, onBusyChange, emoji, publish }: {
  emoji: ReactNode; publish: ReactNode;
  disabled: boolean; attachment: NeonAttachment | null; onChange: (value: NeonAttachment | null) => void; onBusyChange: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [crop, setCrop] = useState<string | null>(null);
  const [showGifs, setShowGifs] = useState(false);
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState<{ id: string; title: string; previewUrl: string }[]>([]);

  async function run(action: () => Promise<void>) {
    if (lock.current || disabled) return;
    lock.current = true; setBusy(true); onBusyChange(true); setError("");
    try { await action(); }
    catch (error) { setError(error instanceof Error ? error.message : "Não foi possível preparar o anexo."); }
    finally { lock.current = false; setBusy(false); onBusyChange(false); }
  }

  async function loadGifs() {
    await run(async () => {
      const response = await fetch("/api/gifs?" + new URLSearchParams({ q: query, limit: "12" }), { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Catálogo indisponível.");
      setGifs(result.gifs);
    });
  }

  async function approveImage(preview: string) {
    await run(async () => {
      const image = await (await fetch(preview)).blob();
      const response = await fetch("/api/moderation/media", { method: "POST", headers: { "Content-Type": image.type }, body: image });
      const result = await response.json();
      if (!response.ok || !/^\/api\/moderation\/media\/[a-f\d-]{36}$/i.test(result.imageUrl ?? "")) throw new Error(result.error || "Não foi possível aprovar a imagem.");
      onChange({ id: result.imageUrl.split("/").at(-1), imageUrl: result.imageUrl });
    });
  }

  return <section aria-label="Anexos da publicação" className="grid gap-[var(--space-2)]">
    <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)] border-t forum-hairline pt-[var(--space-3)]"><div className="flex items-center gap-[var(--space-1)]">
      <ComposerTool glyph="photo" aria-label="Adicionar imagem" disabled={disabled || busy} onClick={() => input.current?.click()} />
      {emoji}
      <ComposerTool glyph="gif" aria-label="Adicionar GIF" aria-expanded={showGifs} disabled={disabled || busy} onClick={() => { setShowGifs(!showGifs); if (!showGifs) void loadGifs(); }} />
    </div>
    {publish}
    </div>
    <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Escolher imagem para publicação" onChange={(event) => {
      const file = event.target.files?.[0]; event.target.value = "";
      if (!file) return;
      if (!file.size || file.size > 4 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) { setError("Escolha um PNG, JPEG ou WebP estático de até 4 MB."); return; }
      const reader = new FileReader(); reader.onerror = () => setError("Não foi possível abrir a imagem.");
      reader.onload = () => { if (typeof reader.result === "string") setCrop(reader.result); }; reader.readAsDataURL(file);
    }} />
    {attachment && <div className="grid gap-[var(--space-2)]">
      {attachment.gifUrl ? <LazyGif src={attachment.gifUrl} alt="GIF selecionado" compact /> : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={attachment.imageUrl} alt="Imagem selecionada para publicação" className="max-h-64 max-w-full rounded-[var(--radius-lg)] object-contain" />
      )}
      <div className="flex flex-wrap gap-[var(--space-2)]">
        {!attachment.id && attachment.imageUrl && <Button type="button" loading={busy} disabled={disabled} onClick={() => void approveImage(attachment.imageUrl!)}>Tentar aprovar imagem</Button>}
        <Button type="button" variant="outline" disabled={disabled || busy} onClick={() => { onChange(null); setError(""); }}>Remover anexo</Button>
      </div>
    </div>}
    {showGifs && <div className="grid gap-[var(--space-3)]">
      <div className="flex flex-wrap items-end gap-[var(--space-2)]">
        <Input label="Buscar GIFs" value={query} maxLength={80} disabled={disabled || busy} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void loadGifs(); } }} />
        <Button type="button" loading={busy} disabled={disabled} onClick={() => void loadGifs()}>Buscar</Button>
        <Button type="button" variant="ghost" disabled={disabled || busy} onClick={() => setShowGifs(false)}>Fechar</Button>
      </div>
      {!busy && !gifs.length && <p role="status">Nenhum GIF disponível para esta busca.</p>}
      <div className="grid grid-cols-3 gap-[var(--space-2)]">{gifs.map((gif) => <Button key={gif.id} type="button" variant="outline" disabled={disabled || busy} aria-label={"Selecionar GIF: " + gif.title} className="h-auto overflow-hidden rounded-[var(--radius-lg)] p-[var(--space-1)]" onClick={() => void run(async () => {
        const response = await fetch("/api/neon-preview/post-gifs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gifId: gif.id }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Não foi possível preparar o GIF.");
        onChange({ id: result.attachmentId, gifUrl: result.gifUrl }); setShowGifs(false);
      })}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={gif.previewUrl} alt="" loading="lazy" className="aspect-square w-full object-cover" />
      </Button>)}</div>
      <p className="text-[var(--text-13)] text-[var(--text-tertiary)]">Powered by GIPHY</p>
    </div>}
    {busy && <p role="status" className="text-[var(--text-13)] text-[var(--text-secondary)]">Preparando anexo…</p>}
    {error && <p role="alert" className="field-error flex items-center gap-[var(--space-1)]"><WarningCircle size={16} aria-hidden />{error}</p>}
    {crop && <ImageCropEditor key={crop} open imageSrc={crop} kind="post" onCancel={() => setCrop(null)} onConfirm={(preview) => {
      setCrop(null); onChange({ id: null, imageUrl: preview }); void approveImage(preview);
    }} />}
  </section>;
}
