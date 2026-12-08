/**
 * Admin: altera account_status e notifica Nullysh Pay (ban sync).
 */

import { notifyPayUserStatus } from "@/lib/nullysh-pay/notify-status";
import { logSecurityEvent } from "@/lib/security-log";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getSupabaseFromRequest } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";

const USER_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (req.headers.get("sec-fetch-site") === "cross-site" ||
      (origin !== null && origin !== req.nextUrl.origin)) {
    return NextResponse.json({ error: "Origem não autorizada" }, { status: 403 });
  }
  const contentType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    return NextResponse.json({ error: "Envie application/json" }, { status: 415 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase não configurado" }, { status: 503 });
  }

  const supabase = getSupabaseFromRequest(req);
  if (!supabase) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  const { data: me, error: profileError } = await supabase
    .from("profiles")
    .select("role,account_status")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || me?.role !== "admin" || me?.account_status !== "active") {
    return NextResponse.json({ error: "Acesso reservado a admins ativos" }, { status: 403 });
  }

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400 });
  }
  const { userId, status, reason: rawReason } = body as Record<string, unknown>;
  if (typeof userId !== "string" || !USER_ID.test(userId.trim())) {
    return NextResponse.json({ error: "userId inválido" }, { status: 400 });
  }
  if (status !== "active" && status !== "suspended" && status !== "banned") {
    return NextResponse.json(
      { error: "status: active | suspended | banned" },
      { status: 400 }
    );
  }
  if (rawReason != null && (typeof rawReason !== "string" || rawReason.length > 500)) {
    return NextResponse.json({ error: "Motivo inválido (máximo de 500 caracteres)" }, { status: 400 });
  }
  const targetUserId = userId.trim();
  const reason = typeof rawReason === "string" ? rawReason.trim() || undefined : undefined;

  const { data: updated, error: updateError } = await supabase
    .from("profiles")
    .update({
      account_status: status,
      status_reason: reason ?? null,
      status_updated_at: new Date().toISOString(),
    })
    .eq("id", targetUserId)
    .select("id")
    .maybeSingle();

  if (updateError) {
    return NextResponse.json({ error: "Não foi possível atualizar a conta" }, { status: 503 });
  }
  if (!updated) {
    return NextResponse.json({ error: "Conta não encontrada ou indisponível" }, { status: 404 });
  }

  const pay = await notifyPayUserStatus({
    forumUserId: updated.id,
    status,
    reason,
  }).catch(() => ({ ok: false }));

  logSecurityEvent("account_status_changed", {
    adminId: user.id,
    targetUserId: updated.id,
    status,
    profileUpdated: true,
    payNotified: pay.ok,
  });

  return NextResponse.json({
    ok: true,
    profileUpdated: true,
    payNotified: pay.ok,
    payError: pay.ok ? null : "Falha ao sincronizar com Nullysh Pay",
  });
}
