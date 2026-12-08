"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Camera, Image as ImageIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { ImageCropEditor } from "@/components/image-crop-editor";

export function HostedProfileMedia({ avatar, banner, name, username, bio, editable }: {
  avatar: string | null;
  banner: string | null;
  name: string;
  username: string | null;
  bio: string;
  editable: boolean;
}) {
  const avatarInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);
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

  function currentUrl(url: string | null) {
    return url?.startsWith("/") && version ? url + "?v=" + version : url;
  }

  return <section className="organic-surface mt-[var(--space-4)]">
    <div className="organic-profile-cover relative h-36 overflow-hidden rounded-t-[var(--radius-xl)] bg-[var(--surface-elevated)] sm:h-44">
      {banner ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={currentUrl(banner) ?? undefined} alt="Capa do perfil" className="h-full w-full object-cover" />
      ) : <span className="flex h-full items-center justify-center text-[var(--text-13)] text-[var(--text-secondary)]">Sem banner</span>}
      {editable && <Button type="button" variant="outline" className="absolute right-[var(--space-3)] top-[var(--space-3)]"
        loading={busy === "banner"} disabled={!!busy} onClick={() => bannerInput.current?.click()}>
        <ImageIcon size={18} aria-hidden /> Alterar capa
      </Button>}
    </div>
    <header className="relative space-y-[var(--space-2)] px-[var(--space-4)] pb-[var(--space-4)] sm:px-[var(--space-5)]">
      <div className="relative -mt-[var(--space-6)] inline-flex rounded-[var(--radius-full)] bg-[var(--surface)] p-[var(--space-1)]">
        <Avatar key={currentUrl(avatar)} name={name} src={currentUrl(avatar)} size="2xl" />
        {editable && <Button type="button" variant="outline" size="icon" className="absolute bottom-0 right-0"
          aria-label="Alterar foto do perfil" loading={busy === "avatar"} disabled={!!busy} onClick={() => avatarInput.current?.click()}>
          <Camera size={18} aria-hidden />
        </Button>}
      </div>
      <h1 className="break-words font-display text-[var(--text-32)] font-semibold">{name}</h1>
      {username && <p className="text-[var(--text-secondary)]">@{username}</p>}
      {bio && <p className="whitespace-pre-wrap break-words">{bio}</p>}
      {editable && <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        <Link href="/app/settings/conta" className="rounded-[var(--radius-md)] px-[var(--space-2)] py-[var(--space-2)] underline">Editar perfil</Link>
        {avatar?.startsWith("/") && <Button type="button" variant="ghost" disabled={!!busy} onClick={() => void save("avatar")}>Remover foto</Button>}
        {banner?.startsWith("/") && <Button type="button" variant="ghost" disabled={!!busy} onClick={() => void save("banner")}>Remover capa</Button>}
      </div>}
      {editable && (["avatar", "banner"] as const).map((kind) => <input key={kind} ref={kind === "avatar" ? avatarInput : bannerInput}
        hidden type="file" aria-label={kind === "avatar" ? "Foto do perfil" : "Capa do perfil"} accept="image/jpeg,image/png,image/webp"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) selectImage(kind, file);
        }} />)}
      {feedback && <p role="status" className="text-[var(--text-13)]">{feedback}</p>}
      {error && <p role="alert" className="text-[var(--text-13)] text-[var(--danger)]">{error}</p>}
    </header>
    {crop && <ImageCropEditor key={crop.src} open imageSrc={crop.src} kind={crop.kind}
      onCancel={() => setCrop(null)} onConfirm={(dataUrl) => void confirmCrop(dataUrl)} />}
  </section>;
}