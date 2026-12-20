import { NextResponse } from "next/server";
import { requireAdmin, tableMissing } from "@/lib/server/admin";

/**
 * Admin read/write for the app's default free OpenRouter AI model, optional
 * shared OpenRouter API key, and AI dollar/cent credit pricing, stored in
 * `public.app_config`.
 *
 * Keys used in `app_config`:
 * - `openrouter_default_model`: one of FREE_OPENROUTER_MODELS
 * - `openrouter_api_key`: optional free-tier OpenRouter key (`sk-or-v1-...`)
 * - `ai_credit_initial_usd`: initial free credits in USD (e.g. "5.00")
 * - `ai_credit_question_cost_usd`: cost per normal question in USD (e.g. "1.00")
 * - `ai_credit_greeting_cost_usd`: cost per short greeting in USD (e.g. "0.50")
 * - `ai_credit_per_ad_usd`: reward per watched ad in USD (e.g. "1.00")
 * - `ai_credit_max_ads_per_batch`: max rewarded ads per 30-min batch (e.g. "10")
 */

const CREDIT_DEFAULTS = {
  initial_usd: 5.0,
  question_cost_usd: 1.0,
  greeting_cost_usd: 0.5,
  credit_per_ad_usd: 1.0,
  max_ads_per_batch: 10,
} as const;

const CONFIG_KEYS = [
  "openrouter_default_model",
  "openrouter_api_key",
  "ai_credit_initial_usd",
  "ai_credit_question_cost_usd",
  "ai_credit_greeting_cost_usd",
  "ai_credit_per_ad_usd",
  "ai_credit_max_ads_per_batch",
] as const;

function parseUsd(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.round(n * 100) / 100;
}

function parseIntClamped(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function validateUsdInput(
  value: unknown,
  label: string,
  min: number,
  max: number,
): { ok: true; formatted: string } | { ok: false; error: string } {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    return {
      ok: false,
      error: `${label} must be between $${min.toFixed(2)} and $${max.toFixed(2)}.`,
    };
  }
  const rounded = Math.round(n * 100) / 100;
  return { ok: true, formatted: rounded.toFixed(2) };
}

const FREE_OPENROUTER_MODELS = [
  {
    id: "meta-llama/llama-3.3-70b-instruct:free",
    name: "Llama 3.3 70B Instruct (Free)",
    provider: "Meta via OpenRouter",
    summary: "Fast, reliable all-rounder for CTEVT notes, PYQs, and general study.",
  },
  {
    id: "google/gemma-3-27b-it:free",
    name: "Gemma 3 27B IT (Free)",
    provider: "Google via OpenRouter",
    summary: "Strong multilingual support for simple Nepali and Nepanglish explanations.",
  },
  {
    id: "deepseek/deepseek-r1:free",
    name: "DeepSeek R1 (Free)",
    provider: "DeepSeek via OpenRouter",
    summary: "Deep step-by-step reasoning for math, physics, and engineering numericals.",
  },
] as const;

const ALLOWED_MODEL_IDS = new Set<string>(
  FREE_OPENROUTER_MODELS.map((m) => m.id),
);
const DEFAULT_MODEL_ID = FREE_OPENROUTER_MODELS[0].id;

function maskKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 10) return "••••••••";
  return `${trimmed.slice(0, 8)}••••••••${trimmed.slice(-4)}`;
}

export async function GET(request: Request) {
  const check = await requireAdmin(request);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const { data, error } = await check.supabase
    .from("app_config")
    .select("key, value, updated_at")
    .in("key", [...CONFIG_KEYS]);

  if (error && !tableMissing(error)) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (data ?? []) as Array<{
    key: string;
    value: string;
    updated_at: string;
  }>;
  const byKey = new Map(rows.map((r) => [r.key, r]));

  const storedModel = byKey.get("openrouter_default_model")?.value?.trim() ?? "";
  const defaultModel = ALLOWED_MODEL_IDS.has(storedModel)
    ? storedModel
    : DEFAULT_MODEL_ID;
  const storedKey = byKey.get("openrouter_api_key")?.value?.trim() ?? "";

  const credits = {
    initial_usd: parseUsd(
      byKey.get("ai_credit_initial_usd")?.value,
      CREDIT_DEFAULTS.initial_usd,
    ),
    question_cost_usd: parseUsd(
      byKey.get("ai_credit_question_cost_usd")?.value,
      CREDIT_DEFAULTS.question_cost_usd,
    ),
    greeting_cost_usd: parseUsd(
      byKey.get("ai_credit_greeting_cost_usd")?.value,
      CREDIT_DEFAULTS.greeting_cost_usd,
    ),
    credit_per_ad_usd: parseUsd(
      byKey.get("ai_credit_per_ad_usd")?.value,
      CREDIT_DEFAULTS.credit_per_ad_usd,
    ),
    max_ads_per_batch: parseIntClamped(
      byKey.get("ai_credit_max_ads_per_batch")?.value,
      CREDIT_DEFAULTS.max_ads_per_batch,
      1,
      50,
    ),
  };

  return NextResponse.json({
    default_model: defaultModel,
    available_models: FREE_OPENROUTER_MODELS,
    has_openrouter_key: storedKey.length > 0,
    masked_openrouter_key: maskKey(storedKey),
    credits,
    updated_at: byKey.get("openrouter_default_model")?.updated_at ?? null,
  });
}

export async function POST(request: Request) {
  const check = await requireAdmin(request);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const body = (await request.json().catch(() => ({}))) as {
    default_model?: unknown;
    openrouter_api_key?: unknown;
    clear_openrouter_key?: unknown;
    credits?: {
      initial_usd?: unknown;
      question_cost_usd?: unknown;
      greeting_cost_usd?: unknown;
      credit_per_ad_usd?: unknown;
      max_ads_per_batch?: unknown;
    };
  };

  const now = new Date().toISOString();
  const upserts: Array<{ key: string; value: string; updated_at: string }> = [];

  if (typeof body.default_model === "string") {
    const candidate = body.default_model.trim();
    if (!ALLOWED_MODEL_IDS.has(candidate)) {
      return NextResponse.json(
        { error: "Unsupported model. Choose one of the listed free OpenRouter models." },
        { status: 400 },
      );
    }
    upserts.push({
      key: "openrouter_default_model",
      value: candidate,
      updated_at: now,
    });
  }

  if (body.clear_openrouter_key === true) {
    upserts.push({
      key: "openrouter_api_key",
      value: "",
      updated_at: now,
    });
  } else if (
    typeof body.openrouter_api_key === "string" &&
    body.openrouter_api_key.trim().length > 0
  ) {
    upserts.push({
      key: "openrouter_api_key",
      value: body.openrouter_api_key.trim(),
      updated_at: now,
    });
  }

  if (body.credits && typeof body.credits === "object") {
    const c = body.credits;
    if (c.initial_usd !== undefined) {
      const r = validateUsdInput(c.initial_usd, "Initial credits", 0, 100);
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      upserts.push({ key: "ai_credit_initial_usd", value: r.formatted, updated_at: now });
    }
    if (c.question_cost_usd !== undefined) {
      const r = validateUsdInput(c.question_cost_usd, "Question cost", 0, 50);
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      upserts.push({ key: "ai_credit_question_cost_usd", value: r.formatted, updated_at: now });
    }
    if (c.greeting_cost_usd !== undefined) {
      const r = validateUsdInput(c.greeting_cost_usd, "Greeting cost", 0, 50);
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      upserts.push({ key: "ai_credit_greeting_cost_usd", value: r.formatted, updated_at: now });
    }
    if (c.credit_per_ad_usd !== undefined) {
      const r = validateUsdInput(c.credit_per_ad_usd, "Reward per ad", 0.01, 50);
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      upserts.push({ key: "ai_credit_per_ad_usd", value: r.formatted, updated_at: now });
    }
    if (c.max_ads_per_batch !== undefined) {
      const maxAds = Number.parseInt(String(c.max_ads_per_batch), 10);
      if (!Number.isFinite(maxAds) || maxAds < 1 || maxAds > 50) {
        return NextResponse.json(
          { error: "Max ads per batch must be an integer between 1 and 50." },
          { status: 400 },
        );
      }
      upserts.push({
        key: "ai_credit_max_ads_per_batch",
        value: String(maxAds),
        updated_at: now,
      });
    }
  }

  if (upserts.length === 0) {
    return NextResponse.json(
      { error: "No valid fields to update." },
      { status: 400 },
    );
  }

  const { error } = await check.supabase
    .from("app_config")
    .upsert(upserts, { onConflict: "key" });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
