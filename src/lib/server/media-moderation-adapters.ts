import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { isSupabaseConfigured, SUPABASE_URL } from "@/lib/supabase/config";
import { getSupabaseServer, getSupabaseWithAccessToken } from "@/lib/supabase/server";

export function getMediaStorageAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key || !isSupabaseConfigured()) return null;
  return createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function getModerationSettings() {
  if (process.env.NULLYSH_ENABLE_APPROVED_IMAGE_MODERATION !== "true") return null;
  const childSafetyKey = process.env.NULLYSH_OPENAI_CHILD_SAFETY_API_KEY?.trim();
  const generalKey = process.env.OPENAI_API_KEY?.trim();
  return childSafetyKey && generalKey ? { childSafetyKey, generalKey } : null;
}

export async function authenticateMediaRequest(request: NextRequest, allowCookie: boolean) {
  const auth = request.headers.get("authorization");
  const token = auth?.match(/^Bearer ([A-Za-z0-9_.-]{20,8192})$/i)?.[1];
  if (!token && (!allowCookie || auth !== null)) return null;
  const client = token ? getSupabaseWithAccessToken(token) : await getSupabaseServer();
  if (!client) return null;
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user?.id) return null;
  const id = data.user.id;
  const profile = await client.from("profiles").select("account_status").eq("id", id).maybeSingle();
  if (profile.error || !profile.data) return null;
  return { client, principal: { id, isActive: profile.data.account_status === "active" } };
}
