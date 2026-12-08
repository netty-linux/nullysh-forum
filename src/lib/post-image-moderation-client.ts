const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_DATA_IMAGE_LENGTH = 5_600_000;
const acceptedImage = /^image\/(png|jpeg|webp)$/i;
const acceptedData = /^data:image\/(png|jpeg|webp);base64,/i;
const approvedImage = /^\/api\/moderation\/media\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function requestModeratedPostImage(
  value: string,
  token: string | undefined,
): Promise<{ ok: true; imageUrl: string } | { ok: false; error: string }> {
  const unavailable = { ok: false, error: "A verificação da imagem está indisponível. Seu rascunho foi mantido." } as const;
  if (!token) return { ok: false, error: "Entre novamente para verificar a imagem." };
  if (!acceptedData.test(value) || value.length > MAX_DATA_IMAGE_LENGTH) {
    return { ok: false, error: "Selecione uma imagem PNG, JPG ou WebP de até 4 MB. Links e arquivos animados não são aceitos como foto." };
  }
  try {
    // Only an inline file selected in the editor is decoded. Never fetch arbitrary URLs.
    const decoded = await fetch(value);
    if (!decoded.ok) return unavailable;
    const blob = await decoded.blob();
    if (!acceptedImage.test(blob.type) || !blob.size || blob.size > MAX_IMAGE_BYTES) {
      return { ok: false, error: "Selecione uma imagem PNG, JPG ou WebP válida de até 4 MB." };
    }
    const response = await fetch("/api/moderation/media", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": blob.type },
      body: blob,
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
    const result = await response.json() as { ok?: boolean; code?: string; imageUrl?: string; error?: string };
    if (response.ok && result.ok === true && typeof result.imageUrl === "string" && approvedImage.test(result.imageUrl)) {
      return { ok: true, imageUrl: result.imageUrl };
    }
    return !response.ok && typeof result.error === "string" && result.error.length <= 220
      ? { ok: false, error: result.error } : unavailable;
  } catch {
    return unavailable;
  }
}
