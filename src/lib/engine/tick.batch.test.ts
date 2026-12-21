import { afterEach, describe, expect, it, vi } from "vitest";

// Câblage du mode Batch dans le tick : qui est soumis, qui est relevé, qui
// part par l'appel direct. Les deux étapes elles-mêmes sont testées dans
// batch.test.ts.

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ gte: () => ({ order: async () => ({ data: [], error: null }) }) }),
    }),
  }),
}));
vi.mock("@/lib/abuse/report", () => ({ purgeOldFlags: vi.fn(async () => 0) }));
vi.mock("./config", () => ({
  loadActiveSubscriptions: vi.fn(async () => [{ id: "sub-radar", frequency_cron: "0 7 * * 1,4" }]),
}));
vi.mock("./run", () => ({ runSubscription: vi.fn(async (id: string) => ({ subscriptionId: id, status: "success" })) }));
vi.mock("./batch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./batch")>()),
  loadBatchRows: vi.fn(async () => new Map()),
  submitBatchEdition: vi.fn(async (id: string) => ({ subscriptionId: id, status: "queued" })),
  collectBatchEdition: vi.fn(async (row: { subscription_id: string }) => ({ subscriptionId: row.subscription_id, status: "success" })),
}));

import { batchKey, collectBatchEdition, loadBatchRows, submitBatchEdition, type BatchRow } from "./batch";
import { runSubscription } from "./run";
import { runTick } from "./tick";

// Lundi 7 décembre 2026, envoi prévu à 7h (Paris) = 6h UTC.
const SEND_AT = new Date("2026-12-07T06:00:00Z");

function row(status: BatchRow["status"]): Map<string, BatchRow> {
  return new Map([
    [
      batchKey("sub-radar", SEND_AT),
      { id: "row-1", subscription_id: "sub-radar", occurrence: SEND_AT.toISOString(), status, batch_id: "msgbatch_01" },
    ],
  ]);
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("runTick : mode Batch", () => {
  it("à 4h05, l'envoi de 7h est soumis en batch, rien n'est envoyé", async () => {
    const report = await runTick(new Date("2026-12-07T03:05:00Z"));

    expect(submitBatchEdition).toHaveBeenCalledWith("sub-radar", SEND_AT, expect.any(Date));
    expect(runSubscription).not.toHaveBeenCalled();
    expect(report).toMatchObject({ due: 0, submitted: 1 });
  });

  it("un envoi déjà réservé n'est pas resoumis au tick suivant", async () => {
    vi.mocked(loadBatchRows).mockResolvedValueOnce(row("submitted"));

    await runTick(new Date("2026-12-07T03:10:00Z"));

    expect(submitBatchEdition).not.toHaveBeenCalled();
  });

  it("à 7h02, un batch soumis est relevé au lieu de rappeler le modèle", async () => {
    vi.mocked(loadBatchRows).mockResolvedValueOnce(row("submitted"));

    const report = await runTick(new Date("2026-12-07T06:02:00Z"));

    expect(collectBatchEdition).toHaveBeenCalledWith(expect.objectContaining({ batch_id: "msgbatch_01" }), expect.any(Date));
    expect(runSubscription).not.toHaveBeenCalled();
    expect(report.due).toBe(1);
  });

  it("à 7h02, un envoi marqué « sync » part par l'appel direct", async () => {
    vi.mocked(loadBatchRows).mockResolvedValueOnce(row("sync"));

    await runTick(new Date("2026-12-07T06:02:00Z"));

    expect(runSubscription).toHaveBeenCalledWith("sub-radar", expect.any(Date));
    expect(collectBatchEdition).not.toHaveBeenCalled();
  });

  it("table illisible : aucune soumission, l'envoi partira par l'appel direct", async () => {
    vi.mocked(loadBatchRows).mockResolvedValueOnce(null);
    await runTick(new Date("2026-12-07T03:05:00Z"));
    expect(submitBatchEdition).not.toHaveBeenCalled();

    vi.mocked(loadBatchRows).mockResolvedValueOnce(null);
    await runTick(new Date("2026-12-07T06:02:00Z"));
    expect(runSubscription).toHaveBeenCalledOnce();
  });

  it("ENGINE_BATCH_LEAD_MINUTES=0 coupe le mode : ni lecture ni soumission", async () => {
    vi.stubEnv("ENGINE_BATCH_LEAD_MINUTES", "0");

    await runTick(new Date("2026-12-07T03:05:00Z"));

    expect(loadBatchRows).not.toHaveBeenCalled();
    expect(submitBatchEdition).not.toHaveBeenCalled();
  });
});
