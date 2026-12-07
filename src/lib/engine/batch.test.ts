import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { classicFixtureEdition } from "@/lib/templates/fixtures";
import type { SubscriptionConfig } from "./types";

// Le mode Batch est testé de bout en bout sur ses deux étapes, avec une base
// en mémoire (table `batch_editions` seulement) et l'API Anthropic simulée.

type Row = Record<string, unknown> & { id: string; subscription_id: string; occurrence: string };
const table: Row[] = [];

/** Sous-ensemble du client Supabase utilisé par `./batch`, sur `table`. */
function fakeDb() {
  return {
    from: () => ({
      insert: (values: Record<string, unknown>) => ({
        select: () => ({
          single: async () => {
            const clash = table.some(
              (r) => r.subscription_id === values.subscription_id && r.occurrence === values.occurrence
            );
            if (clash) return { data: null, error: { code: "23505", message: "duplicate key" } };
            const row = { id: `row-${table.length + 1}`, ...values } as Row;
            table.push(row);
            return { data: { id: row.id }, error: null };
          },
        }),
      }),
      update: (fields: Record<string, unknown>) => ({
        eq: async (_col: string, id: string) => {
          const row = table.find((r) => r.id === id);
          if (row) Object.assign(row, fields);
          return { error: null };
        },
      }),
      select: () => ({
        eq: (_col: string, id: string) => ({
          single: async () => ({ data: table.find((r) => r.id === id) ?? null, error: null }),
        }),
        gte: () => ({ order: async () => ({ data: [...table], error: null }) }),
      }),
    }),
  };
}

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => fakeDb() }));
vi.mock("@/lib/crypto", () => ({ decryptSecret: () => "sk-ant-test-key-0000000000" }));
vi.mock("@/lib/tools/safe-fetch", () => ({ safeFetchText: vi.fn() }));
vi.mock("./config", () => ({
  loadConfig: vi.fn(),
  loadHistory: vi.fn(async () => []),
  logDelivery: vi.fn(async () => {}),
}));
vi.mock("./alert", () => ({ alertFailure: vi.fn(async () => {}) }));
vi.mock("./images", () => ({ enrichImages: vi.fn(async () => {}) }));
vi.mock("./llm", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./llm")>()),
  generateDigestText: vi.fn(),
  submitAnthropicBatch: vi.fn(),
  retrieveAnthropicBatch: vi.fn(),
  cancelAnthropicBatch: vi.fn(async () => {}),
}));
vi.mock("./send", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./send")>()),
  sendEmail: vi.fn(async () => ({ ok: true })),
  sendSlack: vi.fn(async () => ({ ok: true })),
  sendBrevoCampaign: vi.fn(async () => ({ ok: true })),
}));

import { safeFetchText } from "@/lib/tools/safe-fetch";
import { batchKey, batchLeadMinutes, collectBatchEdition, loadBatchRows, submitBatchEdition } from "./batch";
import { alertFailure } from "./alert";
import { loadConfig, logDelivery } from "./config";
import { upcomingOccurrence } from "./due";
import {
  cancelAnthropicBatch,
  generateDigestText,
  readBatchEntry,
  retrieveAnthropicBatch,
  submitAnthropicBatch,
} from "./llm";
import { sendEmail } from "./send";

// Lundi 7 décembre 2026 : soumission à 4h05 (Paris), envoi prévu à 7h.
const SUBMIT_AT = new Date("2026-12-07T03:05:00Z");
const SEND_AT = new Date("2026-12-07T06:00:00Z");
const COLLECT_AT = new Date("2026-12-07T06:02:00Z");

const MODEL_TEXT = JSON.stringify({
  subject: classicFixtureEdition.subject,
  intro: classicFixtureEdition.intro,
  items: classicFixtureEdition.items,
  memory_update: "mémoire du batch",
});

function radarConfig(overrides: Partial<SubscriptionConfig> = {}): SubscriptionConfig {
  return {
    id: "sub-radar",
    user_id: "user-theo",
    name: "Radar Défense",
    profile_prompt: "Marché de la défense.",
    frequency_cron: "0 7 * * 1,4",
    channel: "email",
    destination: null,
    tone: null,
    language: "fr",
    status: "active",
    design: { template: "classic", title: "Radar Défense" },
    model: "claude-opus-5-5",
    effort: "high",
    brevo_list_id: null,
    sources: [
      { id: "s1", url: "https://example.com/feed.xml", feed_url: null, title: "Exemple", type: "rss", validation_status: "valid" },
    ],
    delivered_items: [],
    profiles: { email: "theo@example.com", full_name: null, job_role: null, llm_provider: "anthropic", llm_key_encrypted: "chiffre" },
    ...overrides,
  };
}

beforeEach(() => {
  table.length = 0;
  vi.mocked(loadConfig).mockResolvedValue(radarConfig());
  vi.mocked(safeFetchText).mockResolvedValue({
    ok: true,
    text:
      `<?xml version="1.0"?><rss version="2.0"><channel><title>Exemple</title>` +
      `<item><title>Un article frais</title><link>https://example.com/a</link>` +
      `<pubDate>${SUBMIT_AT.toUTCString()}</pubDate><description>Résumé.</description></item>` +
      `</channel></rss>`,
  } as Awaited<ReturnType<typeof safeFetchText>>);
  vi.mocked(submitAnthropicBatch).mockResolvedValue("msgbatch_01");
  vi.mocked(generateDigestText).mockResolvedValue({ text: MODEL_TEXT, inputTokens: 1000, outputTokens: 800, model: "claude-opus-5-5" });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("upcomingOccurrence et batchLeadMinutes", () => {
  it("l'envoi de 7h entre dans la fenêtre à 4h, pas avant", () => {
    expect(upcomingOccurrence("0 7 * * 1,4", SUBMIT_AT, 180)?.toISOString()).toBe(SEND_AT.toISOString());
    expect(upcomingOccurrence("0 7 * * 1,4", new Date("2026-12-07T02:55:00Z"), 180)).toBeNull();
    // Passé l'heure d'envoi, ce n'est plus « à venir » : c'est le chemin `isDue`.
    expect(upcomingOccurrence("0 7 * * 1,4", COLLECT_AT, 180)).toBeNull();
    expect(upcomingOccurrence("0 7 * * 1,4", SUBMIT_AT, 0)).toBeNull();
  });

  it("180 min par défaut, 0 coupe le mode, plafond à 12 h", () => {
    expect(batchLeadMinutes(undefined)).toBe(180);
    expect(batchLeadMinutes("")).toBe(180);
    expect(batchLeadMinutes("0")).toBe(0);
    expect(batchLeadMinutes("non")).toBe(0);
    expect(batchLeadMinutes("60")).toBe(60);
    expect(batchLeadMinutes("5000")).toBe(720);
  });
});

describe("readBatchEntry", () => {
  it("lit le texte et l'usage d'une réponse réussie, réflexion ignorée", () => {
    const result = readBatchEntry(
      {
        result: {
          type: "succeeded",
          message: {
            model: "claude-opus-5-5",
            stop_reason: "end_turn",
            usage: { input_tokens: 15000, output_tokens: 30000 },
            content: [{ type: "thinking", thinking: "" }, { type: "text", text: "{\"subject\":\"x\"}" }],
          },
        },
      },
      "claude-opus-5-5"
    );
    expect(result).toEqual({ text: "{\"subject\":\"x\"}", inputTokens: 15000, outputTokens: 30000, model: "claude-opus-5-5" });
  });

  it("lève sur une erreur, une expiration ou une réponse tronquée", () => {
    expect(() =>
      readBatchEntry({ result: { type: "errored", error: { error: { message: "overloaded" } } } }, "m")
    ).toThrow(/overloaded/);
    expect(() => readBatchEntry({ result: { type: "expired" } }, "m")).toThrow(/expiré/);
    expect(() =>
      readBatchEntry(
        { result: { type: "succeeded", message: { stop_reason: "max_tokens", usage: { output_tokens: 42000 }, content: [] } } },
        "m"
      )
    ).toThrow(/max_tokens/);
  });
});

describe("submitBatchEdition", () => {
  it("prépare, soumet, et garde design et articles pour la relève", async () => {
    const outcome = await submitBatchEdition("sub-radar", SEND_AT, SUBMIT_AT);

    expect(outcome.status).toBe("queued");
    expect(submitAnthropicBatch).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "anthropic", model: "claude-opus-5-5", effort: "high" }),
      expect.any(String),
      expect.stringContaining("Un article frais"),
      expect.objectContaining({ maxTokens: expect.any(Number) })
    );
    expect(table).toHaveLength(1);
    expect(table[0]).toMatchObject({ status: "submitted", batch_id: "msgbatch_01", occurrence: SEND_AT.toISOString() });
    expect(table[0].articles).toEqual([expect.objectContaining({ title: "Un article frais" })]);
    // Rien d'envoyé ni de journalisé à la soumission.
    expect(generateDigestText).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(logDelivery).not.toHaveBeenCalled();
  });

  it("le même envoi n'est jamais soumis deux fois", async () => {
    await submitBatchEdition("sub-radar", SEND_AT, SUBMIT_AT);
    const second = await submitBatchEdition("sub-radar", SEND_AT, new Date("2026-12-07T03:10:00Z"));

    expect(second.status).toBe("skipped");
    expect(submitAnthropicBatch).toHaveBeenCalledOnce();
  });

  it("fournisseur compatible OpenAI : pas de batch, appel direct à l'heure d'envoi", async () => {
    vi.mocked(loadConfig).mockResolvedValue(
      radarConfig({ profiles: { email: "theo@example.com", full_name: null, job_role: null, llm_provider: "openai", llm_key_encrypted: "chiffre" } })
    );

    const outcome = await submitBatchEdition("sub-radar", SEND_AT, SUBMIT_AT);

    expect(outcome.status).toBe("skipped");
    expect(submitAnthropicBatch).not.toHaveBeenCalled();
    expect(table[0]).toMatchObject({ status: "sync", reason: "fournisseur non Anthropic" });
  });

  it("une soumission refusée ne journalise rien et n'alerte pas", async () => {
    vi.mocked(submitAnthropicBatch).mockRejectedValueOnce(new Error("Anthropic 529"));

    const outcome = await submitBatchEdition("sub-radar", SEND_AT, SUBMIT_AT);

    expect(outcome.status).toBe("skipped");
    expect(table[0]).toMatchObject({ status: "sync", reason: "Anthropic 529" });
    expect(logDelivery).not.toHaveBeenCalled();
    expect(alertFailure).not.toHaveBeenCalled();
  });
});

describe("collectBatchEdition", () => {
  async function submitted() {
    await submitBatchEdition("sub-radar", SEND_AT, SUBMIT_AT);
    const rows = await loadBatchRows(new Date(0));
    const row = rows?.get(batchKey("sub-radar", SEND_AT));
    if (!row) throw new Error("ligne de batch absente");
    return row;
  }

  it("batch terminé : livre sa réponse sans rappeler le modèle", async () => {
    const row = await submitted();
    vi.mocked(retrieveAnthropicBatch).mockResolvedValue({
      state: "done",
      result: { text: MODEL_TEXT, inputTokens: 15000, outputTokens: 30000, model: "claude-opus-5-5" },
    });

    const outcome = await collectBatchEdition(row, COLLECT_AT);

    expect(outcome).toMatchObject({ status: "success", inputTokens: 15000, outputTokens: 30000 });
    expect(generateDigestText).not.toHaveBeenCalled();
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ subject: classicFixtureEdition.subject }), "theo@example.com");
    expect(logDelivery).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "success",
        memory: "mémoire du batch",
        articles: [expect.objectContaining({ title: "Un article frais" })],
      })
    );
    expect(table[0].status).toBe("collected");
  });

  it("batch pas fini à l'heure : annulé, puis appel direct au plein tarif", async () => {
    const row = await submitted();
    vi.mocked(retrieveAnthropicBatch).mockResolvedValue({ state: "running" });

    const outcome = await collectBatchEdition(row, COLLECT_AT);

    expect(cancelAnthropicBatch).toHaveBeenCalledWith(expect.objectContaining({ provider: "anthropic" }), "msgbatch_01");
    expect(generateDigestText).toHaveBeenCalledOnce();
    expect(outcome.status).toBe("success");
    expect(sendEmail).toHaveBeenCalledOnce();
    expect(table[0]).toMatchObject({ status: "fallback" });
  });

  it("batch en erreur ou expiré : appel direct, sans annulation", async () => {
    const row = await submitted();
    vi.mocked(retrieveAnthropicBatch).mockResolvedValue({ state: "failed", reason: "Batch expiré." });

    const outcome = await collectBatchEdition(row, COLLECT_AT);

    expect(cancelAnthropicBatch).not.toHaveBeenCalled();
    expect(generateDigestText).toHaveBeenCalledOnce();
    expect(outcome.status).toBe("success");
    expect(table[0]).toMatchObject({ status: "fallback", reason: expect.stringMatching(/expiré/) });
  });

  it("relève impossible (API injoignable) : appel direct plutôt qu'une édition perdue", async () => {
    const row = await submitted();
    vi.mocked(retrieveAnthropicBatch).mockRejectedValue(new Error("fetch failed"));

    const outcome = await collectBatchEdition(row, COLLECT_AT);

    expect(generateDigestText).toHaveBeenCalledOnce();
    expect(outcome.status).toBe("success");
  });
});
