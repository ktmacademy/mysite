"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Sparkles,
  Save,
  RefreshCw,
  KeyRound,
  CheckCircle2,
  Trash2,
  Coins,
} from "lucide-react";
import { adminGet, adminFetch } from "@/lib/admin-api";
import PageHeader from "@/components/page-header";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface FreeModelOption {
  id: string;
  name: string;
  provider: string;
  summary: string;
}

interface AiCreditsConfig {
  initial_usd: number;
  question_cost_usd: number;
  greeting_cost_usd: number;
  credit_per_ad_usd: number;
  max_ads_per_batch: number;
}

interface AiModelsResponse {
  default_model: string;
  available_models: FreeModelOption[];
  has_openrouter_key: boolean;
  masked_openrouter_key: string;
  credits?: AiCreditsConfig;
  updated_at: string | null;
}

export default function AiModelsAdminPage() {
  const [models, setModels] = useState<FreeModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>(
    "meta-llama/llama-3.3-70b-instruct:free",
  );
  const [hasKey, setHasKey] = useState(false);
  const [maskedKey, setMaskedKey] = useState("");
  const [newApiKey, setNewApiKey] = useState("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const [initialUsd, setInitialUsd] = useState("5.00");
  const [questionCostUsd, setQuestionCostUsd] = useState("1.00");
  const [greetingCostUsd, setGreetingCostUsd] = useState("0.50");
  const [creditPerAdUsd, setCreditPerAdUsd] = useState("1.00");
  const [maxAdsPerBatch, setMaxAdsPerBatch] = useState("10");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminGet<AiModelsResponse>("/api/admin/ai-models");
      setModels(data.available_models ?? []);
      setSelectedModel(data.default_model);
      setHasKey(Boolean(data.has_openrouter_key));
      setMaskedKey(data.masked_openrouter_key ?? "");
      setUpdatedAt(data.updated_at);
      if (data.credits) {
        setInitialUsd(data.credits.initial_usd.toFixed(2));
        setQuestionCostUsd(data.credits.question_cost_usd.toFixed(2));
        setGreetingCostUsd(data.credits.greeting_cost_usd.toFixed(2));
        setCreditPerAdUsd(data.credits.credit_per_ad_usd.toFixed(2));
        setMaxAdsPerBatch(String(data.credits.max_ads_per_batch));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load AI model config.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      await adminFetch("/api/admin/ai-models", {
        default_model: selectedModel,
        ...(newApiKey.trim() ? { openrouter_api_key: newApiKey.trim() } : {}),
        credits: {
          initial_usd: Number(initialUsd),
          question_cost_usd: Number(questionCostUsd),
          greeting_cost_usd: Number(greetingCostUsd),
          credit_per_ad_usd: Number(creditPerAdUsd),
          max_ads_per_batch: Number.parseInt(maxAdsPerBatch, 10),
        },
      });
      setNewApiKey("");
      setMessage(
        "Saved. The Flutter app will pick up the updated default model and AI credit pricing.",
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      await adminFetch("/api/admin/ai-models", {
        clear_openrouter_key: true,
      });
      setMessage("Cleared shared OpenRouter API key.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to clear key.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Models (OpenRouter Free)"
        subtitle="Choose the default free OpenRouter model used by the KTM Academy app. If the primary model is rate-limited, the app automatically fails over to the remaining free models."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={cn("mr-2 size-4", loading && "animate-spin")} />
              Refresh
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving || loading}>
              <Save className="mr-2 size-4" />
              {saving ? "Saving..." : "Save Default"}
            </Button>
          </div>
        }
      />

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {message && (
        <Alert>
          <CheckCircle2 className="size-4" />
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-primary" />
            Default Free Model
          </CardTitle>
          <CardDescription>
            Students using Free Built-in AI automatically use whichever model is selected below.
            {updatedAt ? ` Last updated: ${new Date(updatedAt).toLocaleString()}.` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : (
            models.map((model) => {
              const active = selectedModel === model.id;
              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => setSelectedModel(model.id)}
                  className={cn(
                    "w-full rounded-lg border p-4 text-left transition-colors",
                    active
                      ? "border-primary bg-primary/5 ring-1 ring-primary"
                      : "border-border hover:bg-muted/40",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-sm">{model.name}</div>
                    <div className="flex items-center gap-2">
                      <Badge variant={active ? "default" : "secondary"}>
                        {active ? "Default" : "Backup"}
                      </Badge>
                    </div>
                  </div>
                  <div className="mt-1 font-mono text-xs text-muted-foreground">
                    {model.id}
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {model.summary}
                  </p>
                </button>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Coins className="size-4 text-primary" />
            AI Credits Pricing &amp; Rewarded Ads (Dollars / Cents)
          </CardTitle>
          <CardDescription>
            Control starting credits, cost per study question, cost per short
            greeting, and rewarded ad payouts in dollars or cents (for example
            1.00, 0.50, or 0.25).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="credit-initial">Initial Free Credits ($)</Label>
              <Input
                id="credit-initial"
                type="number"
                step="0.05"
                min="0"
                max="100"
                value={initialUsd}
                onChange={(e) => setInitialUsd(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Default $5.00 lets new users ask 5 questions before ads.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="credit-question">Cost per Question ($)</Label>
              <Input
                id="credit-question"
                type="number"
                step="0.05"
                min="0"
                max="50"
                value={questionCostUsd}
                onChange={(e) => setQuestionCostUsd(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Supports dollars or cents (e.g. 1.00 or 0.50).
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="credit-greeting">Cost per Short Greeting ($)</Label>
              <Input
                id="credit-greeting"
                type="number"
                step="0.05"
                min="0"
                max="50"
                value={greetingCostUsd}
                onChange={(e) => setGreetingCostUsd(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                For hi / hello / ok messages (e.g. 0.50 or 0.25).
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="credit-per-ad">Earned per Rewarded Ad ($)</Label>
              <Input
                id="credit-per-ad"
                type="number"
                step="0.05"
                min="0.01"
                max="50"
                value={creditPerAdUsd}
                onChange={(e) => setCreditPerAdUsd(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Credits granted after one completed rewarded ad.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="credit-max-ads">Max Ads per 30-min Batch</Label>
              <Input
                id="credit-max-ads"
                type="number"
                step="1"
                min="1"
                max="50"
                value={maxAdsPerBatch}
                onChange={(e) => setMaxAdsPerBatch(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Protects AdMob health by capping consecutive ads.
              </p>
            </div>
          </div>

          {(() => {
            const init = Math.max(0, Number(initialUsd) || 0);
            const qCost = Math.max(0, Number(questionCostUsd) || 0);
            const gCost = Math.max(0, Number(greetingCostUsd) || 0);
            const perAd = Math.max(0.01, Number(creditPerAdUsd) || 0.01);
            const freeQuestions = qCost > 0 ? Math.floor(init / qCost) : 0;
            const adsPerQuestion = qCost > 0 ? Math.ceil(qCost / perAd) : 0;
            const adsPerGreeting = gCost > 0 ? Math.ceil(gCost / perAd) : 0;
            return (
              <div className="rounded-md border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                Live preview:{" "}
                <span className="font-medium text-foreground">
                  {qCost > 0
                    ? `${freeQuestions} free study questions at start`
                    : "Unlimited free study questions"}
                </span>
                {" · "}
                <span className="font-medium text-foreground">
                  {qCost > 0
                    ? `${adsPerQuestion} ad${adsPerQuestion === 1 ? "" : "s"} per question ($${qCost.toFixed(2)})`
                    : "Free questions ($0.00)"}
                </span>
                {" · "}
                <span className="font-medium text-foreground">
                  {gCost > 0
                    ? `${adsPerGreeting} ad${adsPerGreeting === 1 ? "" : "s"} per greeting ($${gCost.toFixed(2)})`
                    : "Free greetings ($0.00)"}
                </span>
              </div>
            );
          })()}

          <div>
            <Button onClick={handleSave} disabled={saving || loading}>
              <Save className="mr-2 size-4" />
              {saving ? "Saving..." : "Save Credit Controls"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4 text-primary" />
            Shared OpenRouter API Key
          </CardTitle>
          <CardDescription>
            Get a free API key at{" "}
            <a
              href="https://openrouter.ai/keys"
              target="_blank"
              rel="noreferrer"
              className="underline text-primary"
            >
              openrouter.ai/keys
            </a>{" "}
            so all students can use the free models above with zero setup.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
            <span className="text-muted-foreground">Current status</span>
            <div className="flex items-center gap-2">
              {hasKey ? (
                <>
                  <Badge variant="default">Configured</Badge>
                  <span className="font-mono text-xs text-muted-foreground">
                    {maskedKey}
                  </span>
                </>
              ) : (
                <Badge variant="secondary">Not set</Badge>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="openrouter-key">
              {hasKey ? "Replace OpenRouter API Key" : "Set OpenRouter API Key"}
            </Label>
            <Input
              id="openrouter-key"
              type="password"
              placeholder="sk-or-v1-..."
              value={newApiKey}
              onChange={(e) => setNewApiKey(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-2">
            <Button onClick={handleSave} disabled={saving || loading}>
              <Save className="mr-2 size-4" />
              {saving ? "Saving..." : "Save Settings"}
            </Button>
            {hasKey && (
              <Button
                variant="outline"
                onClick={handleClearKey}
                disabled={saving || loading}
              >
                <Trash2 className="mr-2 size-4" />
                Clear Key
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
