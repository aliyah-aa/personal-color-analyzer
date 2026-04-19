import type { AnalysisResult } from "@/types/analysis";

const TTL_MS = 2 * 60 * 60 * 1000;
const MAX_ENTRIES = 500;

type StoreRow = { analysis: AnalysisResult; expires: number };

/** Next can instantiate route modules separately; a module-level Map is not always shared. */
const globalForCheckout = globalThis as typeof globalThis & {
  __chromaticPendingAnalysis?: Map<string, StoreRow>;
};

function getStore(): Map<string, StoreRow> {
  if (!globalForCheckout.__chromaticPendingAnalysis) {
    globalForCheckout.__chromaticPendingAnalysis = new Map();
  }
  return globalForCheckout.__chromaticPendingAnalysis;
}

function prune() {
  const store = getStore();
  const now = Date.now();
  for (const [key, val] of store) {
    if (val.expires <= now) store.delete(key);
  }
  while (store.size > MAX_ENTRIES) {
    const first = store.keys().next().value as string | undefined;
    if (first) store.delete(first);
    else break;
  }
}

export function savePendingAnalysis(analysis: AnalysisResult): string {
  const store = getStore();
  prune();
  const id = crypto.randomUUID();
  store.set(id, { analysis, expires: Date.now() + TTL_MS });
  return id;
}

export function peekPendingAnalysis(id: string): AnalysisResult | null {
  const store = getStore();
  prune();
  const row = store.get(id);
  if (!row || row.expires <= Date.now()) return null;
  return row.analysis;
}
