"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ImageCropEditor } from "@/components/image-crop-editor";

export function HostedProfileMedia({ avatar, banner }: { avatar: string | null; banner: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const pending = useRef(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [crop, setCrop] = useState<{ kind: "avatar" | "banner"; src: string } | null>(null);
  useEffect(() => () => { if (crop) URL.revokeObjectURL(crop.src); }, [crop]);

  function selectImage(kind: "avatar" | "banner", file: File) {
    setError("");
    if (!file.size || file.size > 4 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Escolha um JPEG, PNG ou WebP estático de até 4 MB para recortar.");
      return;
    }
    setCrop({ kind, src: URL.createObjectURL(file) });
  }

  async function confirmCrop(dataUrl: string) {
    if (!crop || pending.current) return;
    const kind = crop.kind;
    try {
      const image = await (await fetch(dataUrl)).blob();
      if (image.size > 524288) {
        setError("O recorte ficou maior que 512 KB. Reduza a área e tente novamente.");
        return;
      }
      setCrop(null);
      await save(kind, new File([image], "profile.webp", { type: image.type }));
    } catch {
      setError("Não foi possível preparar o recorte. Escolha a imagem novamente.");
    }
  }

  async function save(kind: "avatar" | "banner", file?: File) {
    if (pending.current) return;
    setError("");
    setFeedback("");
    if (file && (file.size > 524288 || !["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
      setError("Escolha um JPEG, PNG ou WebP estático de até 512 KB.");
      return;
    }
    pending.current = true;
    setBusy(kind);
    try {
      const response = await fetch("/api/neon-preview/account/media/" + kind, {
        method: "POST",
        headers: file ? { "Content-Type": file.type } : { "X-Nullysh-Media-Action": "remove" },
        body: file,
      });
      if (!response.ok) throw new Error();
      setVersion((value) => value + 1);
      setFeedback(file ? "Imagem salva." : "Imagem removida.");
      router.refresh();
    } catch {
      setError("Não foi possível salvar. Confira o formato e tente novamente.");
    } finally {
      pending.current = false;
      setBusy("");
    }
  }

  return <div className="my-[var(--space-5)] space-y-[var(--space-4)]">
    <h2 className="text-[var(--text-20)] font-semibold">Foto e capa</h2>
    {(["avatar", "banner"] as const).map((kind) => {
      const image = kind === "avatar" ? avatar : banner;
      const label = kind === "avatar" ? "Foto do perfil" : "Capa do perfil";
      return <section key={kind} className="space-y-[var(--space-2)]">
        {image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image.startsWith("/") ? image + "?v=" + version : image} alt={label} className="max-h-32 max-w-full rounded-[var(--radius-lg)] object-cover" />
        )}
        <Input type="file" label={label} accept="image/jpeg,image/png,image/webp" disabled={!!busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) selectImage(kind, file);
          }} />
        {image?.startsWith("/") && <Button variant="outline" loading={busy === kind} disabled={!!busy && busy !== kind} onClick={() => void save(kind)}>Remover {kind === "avatar" ? "foto" : "capa"}</Button>}
      </section>;
    })}
    {feedback && <p role="status">{feedback}</p>}
    {error && <p role="alert">{error}</p>}
    {crop && <ImageCropEditor key={crop.src} open imageSrc={crop.src} kind={crop.kind}
      onCancel={() => setCrop(null)} onConfirm={(dataUrl) => void confirmCrop(dataUrl)} />}
  </div>;
}
