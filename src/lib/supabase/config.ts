/**
 * Configuração pública do Supabase (Nullysh Forum).
 *
 * Workers / OpenNext: usar SOMENTE a API REST via @supabase/supabase-js
 * (HTTPS em *.supabase.co). NUNCA connection string Postgres porta 5432
 * no Worker (esgota conexões e não é suportado de forma estável no edge).
 *
 * Se no futuro houver ORM/SQL direto: usar Supavisor pooler porta **6543**
 * (transaction mode), nunca 5432 direto.
 */

// Local development is offline by default, even with an older .env.local.
export const LOCAL_DEV_MODE =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_NULLYSH_ENABLE_SUPABASE_DEV !== "true";

export const SUPABASE_URL = LOCAL_DEV_MODE
  ? ""
  : process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    (process.env.NODE_ENV === "development"
      ? ""
      : "https://rijnjymmivsftkjnhnup.supabase.co");

export const SUPABASE_ANON_KEY = LOCAL_DEV_MODE
  ? ""
  : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";

/** true quando a anon key está configurada no ambiente */
export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_ANON_KEY.length > 20);
}

export const SUPABASE_PROJECT_REF = "rijnjymmivsftkjnhnup";
