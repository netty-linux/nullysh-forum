// Server-side only: routes inject authenticated storage and moderation adapters.
// No user URL is fetched and no rejected submission is persisted by this module.

export const MAX_POST_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_EDGE = 4096;
const MAX_IMAGE_PIXELS = 12 * 1024 * 1024;
const pngMagic = [137, 80, 78, 71, 13, 10, 26, 10];

export type ImageKind = { mime: "image/png" | "image/jpeg" | "image/webp"; ext: "png" | "jpg" | "webp" };
type FormatRule = ImageKind & { verify: (bytes: Uint8Array) => boolean };
type Problem = { status: number; code: string; error: string };

function fits(width: number, height: number) {
  return width > 0 && height > 0 && width <= MAX_IMAGE_EDGE && height <= MAX_IMAGE_EDGE &&
    width * height <= MAX_IMAGE_PIXELS;
}
function nameAt(bytes: Uint8Array, i: number) {
  return String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]);
}
function viewOf(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

const crc32 = new Uint32Array(256);
for (let i = 0; i < crc32.length; i++) {
  let n = i;
  for (let bit = 0; bit < 8; bit++) n = (n & 1 ? 0xedb88320 : 0) ^ (n >>> 1);
  crc32[i] = n;
}
function checkPng(bytes: Uint8Array) {
  if (bytes.length < 45 || !pngMagic.every((value, i) => bytes[i] === value)) return false;
  const view = viewOf(bytes);
  let sawHeader = false;
  let sawData = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const size = view.getUint32(offset);
    const end = offset + size + 12;
    if (end > bytes.length) return false;
    const name = nameAt(bytes, offset + 4);
    const dataEnd = end - 4;
    let crc = 0xffffffff;
    for (let i = offset + 4; i < dataEnd; i++) crc = crc32[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    if (((crc ^ 0xffffffff) >>> 0) !== view.getUint32(dataEnd)) return false;
    if (name === "IHDR") {
      if (sawHeader || offset !== 8 || size !== 13 || !fits(view.getUint32(offset + 8), view.getUint32(offset + 12))) return false;
      sawHeader = true;
    } else {
      if (!sawHeader || name === "acTL" || name === "fcTL" || name === "fdAT") return false;
      if (name === "IDAT" && size > 0) sawData = true;
      if (name === "IEND") return sawData && size === 0 && end === bytes.length;
    }
    offset = end;
  }
  return false;
}
function checkJpeg(bytes: Uint8Array) {
  if (bytes.length < 20 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  const view = viewOf(bytes);
  let sawFrame = false;
  let sawScan = false;
  let scan = false;
  for (let offset = 2; offset < bytes.length;) {
    if (scan && bytes[offset] !== 0xff) { offset++; continue; }
    if (bytes[offset++] !== 0xff) return false;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) return false;
    const marker = bytes[offset++];
    if (scan && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))) continue;
    scan = false;
    if (marker === 0xd9) return sawFrame && sawScan && offset === bytes.length;
    if (marker === 0 || marker === 0xd8 || offset + 2 > bytes.length) return false;
    const size = view.getUint16(offset);
    if (size < 2 || offset + size > bytes.length) return false;
    if (marker === 0xe2 && size >= 6 && nameAt(bytes, offset + 2) === "MPF\u0000") return false;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (sawFrame || (marker !== 0xc0 && marker !== 0xc2) || size < 8 ||
          !fits(view.getUint16(offset + 5), view.getUint16(offset + 3))) return false;
      sawFrame = true;
    }
    if (marker === 0xda) {
      if (!sawFrame || size < 6) return false;
      sawScan = true;
      scan = true;
    }
    offset += size;
  }
  return false;
}
function checkWebp(bytes: Uint8Array) {
  if (bytes.length < 30 || nameAt(bytes, 0) !== "RIFF" || nameAt(bytes, 8) !== "WEBP") return false;
  const view = viewOf(bytes);
  if (view.getUint32(4, true) + 8 !== bytes.length) return false;
  let dims: [number, number] | undefined;
  let ext: [number, number] | undefined;
  let offset = 12;
  for (; offset + 8 <= bytes.length;) {
    const name = nameAt(bytes, offset);
    const size = view.getUint32(offset + 4, true);
    const p = offset + 8;
    const end = p + size + (size & 1);
    if (end > bytes.length || name === "ANIM" || name === "ANMF") return false;
    if (name === "VP8X") {
      if (offset !== 12 || ext || size !== 10 || (bytes[p] & 2)) return false;
      const u24 = (i: number) => bytes[i] | bytes[i + 1] << 8 | bytes[i + 2] << 16;
      ext = [u24(p + 4) + 1, u24(p + 7) + 1];
      if (!fits(...ext)) return false;
    } else if (name === "VP8 " || name === "VP8L") {
      if (dims) return false;
      if (name === "VP8 ") {
        if (size < 10 || (bytes[p] & 1) || bytes[p + 3] !== 0x9d || bytes[p + 4] !== 1 || bytes[p + 5] !== 0x2a) return false;
        dims = [view.getUint16(p + 6, true) & 0x3fff, view.getUint16(p + 8, true) & 0x3fff];
      } else {
        if (size < 5 || bytes[p] !== 0x2f) return false;
        const bits = view.getUint32(p + 1, true);
        if (bits >>> 29) return false;
        dims = [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
      }
      if (!fits(...dims)) return false;
    }
    offset = end;
  }
  return offset === bytes.length && !!dims && (!ext || (ext[0] === dims[0] && ext[1] === dims[1]));
}
const rules: readonly FormatRule[] = [
  { mime: "image/png", ext: "png", verify: checkPng },
  { mime: "image/jpeg", ext: "jpg", verify: checkJpeg },
  { mime: "image/webp", ext: "webp", verify: checkWebp },
];

export function classifyStillImage(bytes: Uint8Array, mime: string): ImageKind | null {
  if (bytes.length === 0 || bytes.length > MAX_POST_IMAGE_BYTES) return null;
  const rule = rules.find((candidate) => candidate.mime === mime);
  return rule?.verify(bytes) ? { mime: rule.mime, ext: rule.ext } : null;
}

async function readImageBody(request: Request): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > MAX_POST_IMAGE_BYTES) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(next.value);
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } finally {
    reader.releaseLock();
  }
}

export type Decision = "allow" | "reject" | "unavailable";
const CHILD = "omni-moderation-csam-latest";
const GENERAL = "omni-moderation-latest";
type ModerationSettings = { childSafetyKey: string; generalKey: string };

function record(input: unknown): Record<string, unknown> | null {
  return input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : null;
}
function parseDecision(input: unknown, model: string, required: readonly string[]): Decision {
  const body = record(input);
  if (!body || typeof body.model !== "string" ||
      (model === CHILD ? body.model !== CHILD : !/^omni-moderation(?:-latest|-\d{4}-\d{2}-\d{2})?$/.test(body.model)) ||
      !Array.isArray(body.results) || body.results.length !== 1) return "unavailable";
  const payload = record(body.results[0]);
  if (!payload || typeof payload.flagged !== "boolean") return "unavailable";
  if (payload.flagged) return "reject";
  const flags = record(payload.categories);
  const types = record(payload.category_applied_input_types);
  if (!flags || !types || required.some((key) => typeof flags[key] !== "boolean" ||
      !Array.isArray(types[key]) || !(types[key] as unknown[]).includes("image"))) return "unavailable";
  return required.some((key) => flags[key] === true) ? "reject" : "allow";
}

/** The specialized child-safety gate is mandatory; no risky input reaches general moderation. */
export async function screenStillImage(
  bytes: Uint8Array,
  kind: ImageKind,
  settings: ModerationSettings,
  transport: typeof fetch = fetch,
): Promise<Decision> {
  if (!settings.childSafetyKey.trim() || !settings.generalKey.trim()) return "unavailable";
  const dataUrl = "data:" + kind.mime + ";base64," + Buffer.from(bytes).toString("base64");
  async function classify(model: string, key: string, required: readonly string[]) {
    try {
      const response = await transport("https://api.openai.com/v1/moderations", {
        method: "POST",
        redirect: "error",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ model, input: [{ type: "image_url", image_url: { url: dataUrl } }] }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) return "unavailable";
      return parseDecision(await response.json(), model, required);
    } catch {
      return "unavailable";
    }
  }
  const childDecision = await classify(CHILD, settings.childSafetyKey, ["likely-csam", "likely-csam/gen-ai"]);
  return childDecision === "allow"
    ? classify(GENERAL, settings.generalKey, ["sexual", "violence", "violence/graphic"])
    : childDecision;
}

type Principal = { id: string; isActive: boolean };
export type ApprovedMedia = {
  ownerId: string;
  objectPath: string;
  mediaUrl: string;
  mimeType: ImageKind["mime"];
  sha256: string;
};
export type ApprovalAdapters = {
  validPrincipalId?: (id: string) => boolean;
  authenticate: (request: Request) => Promise<Principal | null>;
  consumeAllowance: (userId: string) => Promise<boolean>;
  screen: (bytes: Uint8Array, kind: ImageKind) => Promise<Decision>;
  upload: (record: ApprovedMedia, bytes: Uint8Array) => Promise<void>;
  register: (record: ApprovedMedia) => Promise<void>;
  remove: (objectPath: string) => Promise<void>;
  randomId?: () => string;
};
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/;
export function isMediaUuid(value: string) { return UUID.test(value); }
export const mediaResponseHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const unavailable: Problem = { status: 503, code: "MODERATION_UNAVAILABLE", error: "Verificação de imagens indisponível. Tente novamente mais tarde." };
export function mediaUnavailable() { return errorReply(unavailable); }
function errorReply({ status, code, error }: Problem) {
  return Response.json({ ok: false, code, error }, { status, headers: mediaResponseHeaders });
}
const tooBig: Problem = { status: 413, code: "IMAGE_TOO_LARGE", error: "Use uma imagem de até 4 MB." };
const invalid: Problem = { status: 415, code: "IMAGE_UNSUPPORTED", error: "Use uma imagem estática PNG, JPEG ou WebP válida." };

export async function approvePostImage(request: Request, adapters: ApprovalAdapters) {
  try {
    const principal = await adapters.authenticate(request);
    if (!principal || !(adapters.validPrincipalId?.(principal.id) ?? UUID.test(principal.id))) {
      return errorReply({ status: 401, code: "SIGN_IN", error: "Entre na sua conta para publicar imagens." });
    }
    if (!principal.isActive) {
      return errorReply({ status: 403, code: "ACCOUNT_RESTRICTED", error: "Esta conta não pode publicar imagens." });
    }
    const mime = request.headers.get("content-type")?.trim().toLowerCase() || "";
    const encoding = request.headers.get("content-encoding")?.trim().toLowerCase();
    if ((encoding && encoding !== "identity") || !rules.some((rule) => rule.mime === mime)) return errorReply(invalid);
    const length = request.headers.get("content-length");
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_POST_IMAGE_BYTES)) return errorReply(tooBig);
    if (!(await adapters.consumeAllowance(principal.id))) return errorReply({
      status: 429, code: "MODERATION_RATE_LIMIT", error: "Muitas imagens em pouco tempo. Aguarde um minuto.",
    });
    const bytes = await readImageBody(request);
    if (!bytes) return errorReply(tooBig);
    const image = classifyStillImage(bytes, mime);
    if (!image) return errorReply(invalid);
    const decision = await adapters.screen(bytes, image);
    if (decision === "reject") return errorReply({ status: 422, code: "IMAGE_REJECTED", error: "Esta imagem não pode ser publicada." });
    if (decision !== "allow" || request.signal.aborted) return mediaUnavailable();

    const id = adapters.randomId?.() ?? crypto.randomUUID();
    if (!UUID.test(id)) return mediaUnavailable();
    const digest = await crypto.subtle.digest("SHA-256", Uint8Array.from(bytes));
    const approval: ApprovedMedia = {
      ownerId: principal.id,
      objectPath: principal.id + "/moderated/" + id + "." + image.ext,
      mediaUrl: "/api/moderation/media/" + id,
      mimeType: image.mime,
      sha256: Buffer.from(digest).toString("hex"),
    };
    await adapters.upload(approval, bytes);
    try {
      await adapters.register(approval);
    } catch (error) {
      // The database outcome may be ambiguous after a disconnect; fail closed
      // for the caller and remove the private object if possible.
      await adapters.remove(approval.objectPath).catch(() => {});
      throw error;
    }
    return Response.json({ ok: true, imageUrl: approval.mediaUrl }, { headers: mediaResponseHeaders });
  } catch {
    return mediaUnavailable();
  }
}

type ReadingAdapters = {
  authenticate: (request: Request) => Promise<Principal | null>;
  getApproval: (url: string) => Promise<ApprovedMedia | null>;
  canReadPost: (url: string) => Promise<boolean>;
  download: (objectPath: string) => Promise<Blob>;
};
export async function readApprovedPostImage(request: Request, id: string, adapters: ReadingAdapters) {
  const hidden = () => new Response(null, { status: 404, headers: mediaResponseHeaders });
  if (!UUID.test(id)) return hidden();
  try {
    const principal = await adapters.authenticate(request);
    if (!principal?.isActive || !UUID.test(principal.id)) return hidden();
    const imageUrl = "/api/moderation/media/" + id;
    const approval = await adapters.getApproval(imageUrl);
    if (!approval || approval.mediaUrl !== imageUrl || !UUID.test(approval.ownerId)) return hidden();
    const rule = rules.find((candidate) => candidate.mime === approval.mimeType);
    if (!rule || approval.objectPath !== approval.ownerId + "/moderated/" + id + "." + rule.ext) return hidden();
    if (approval.ownerId !== principal.id && !(await adapters.canReadPost(imageUrl))) return hidden();
    const body = await adapters.download(approval.objectPath);
    if (!body.size || body.size > MAX_POST_IMAGE_BYTES || !/^[a-f\d]{64}$/.test(approval.sha256)) return hidden();
    const bytes = await body.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    if (Buffer.from(digest).toString("hex") !== approval.sha256) return hidden();
    return new Response(bytes, {
      headers: {
        ...mediaResponseHeaders, "Cross-Origin-Resource-Policy": "same-origin",
        "Content-Type": rule.mime,
        "Content-Length": String(body.size),
      },
    });
  } catch {
    return hidden();
  }
}
