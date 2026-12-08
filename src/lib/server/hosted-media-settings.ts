import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";

type MediaSettings = {
  NULLYSH_ENABLE_APPROVED_IMAGE_MODERATION?: string;
  NULLYSH_OPENAI_CHILD_SAFETY_API_KEY?: string;
  OPENAI_API_KEY?: string;
  NULLYSH_ENABLE_GIF_CATALOG?: string;
  GIPHY_API_KEY?: string;
};

/** Production credentials belong to this Worker's bindings, never the build host. */
export async function readHostedMediaSettings(): Promise<MediaSettings> {
  if (process.env.NODE_ENV === "development") return process.env as MediaSettings;
  try {
    const { env } = await getCloudflareContext({ async: true });
    return env as MediaSettings;
  } catch {
    return {};
  }
}

export async function readHostedModerationSettings() {
  const settings = await readHostedMediaSettings();
  if (settings.NULLYSH_ENABLE_APPROVED_IMAGE_MODERATION !== "true") return null;
  const childSafetyKey = settings.NULLYSH_OPENAI_CHILD_SAFETY_API_KEY?.trim();
  const generalKey = settings.OPENAI_API_KEY?.trim();
  return childSafetyKey && generalKey ? { childSafetyKey, generalKey } : null;
}
