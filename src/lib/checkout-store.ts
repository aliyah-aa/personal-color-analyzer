import type { AnalysisResult } from "@/types/analysis";

const TTL_MS = 2 * 60 * 60 * 1000;
const MAX_ENTRIES = 500;

const store = new Map<string, { analysis: AnalysisResult; expires: number }>();

function prune() {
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
  prune();
  const id = crypto.randomUUID();
  store.set(id, { analysis, expires: Date.now() + TTL_MS });
  return id;
}

export function peekPendingAnalysis(id: string): AnalysisResult | null {
  prune();
  const row = store.get(id);
  if (!row || row.expires <= Date.now()) return null;
  return row.analysis;
}
