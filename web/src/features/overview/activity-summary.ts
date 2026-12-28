import type { Attempt, WindowDays } from "./overview.api";

export type Counts = { attempts: number; grabs: number; imports: number };
export type Bucket = Counts & { start: number; end: number };

export function summarizeActivity({
  rows,
  days,
  requestedAt,
}: {
  rows: Attempt[];
  days: WindowDays;
  requestedAt: number;
}) {
  const totals = emptyCounts();
  const profiles = new Map<string, Counts & { name: string }>();
  const durationMs = days * 86_400_000;
  const start = requestedAt - durationMs;
  const bucketCount = days === 1 ? 24 : 28;
  const intervalMs = durationMs / bucketCount;
  const buckets = Array.from({ length: bucketCount }, (_, index) => ({
    ...emptyCounts(),
    start: start + index * intervalMs,
    end: start + (index + 1) * intervalMs,
  }));

  for (const row of rows) {
    const profile = profiles.get(row.profileId) ?? { ...emptyCounts(), name: row.profile };
    profiles.set(row.profileId, profile);
    const index = Math.floor((row.at * 1000 - start) / intervalMs);
    const bucket = buckets[Math.max(0, Math.min(index, bucketCount - 1))];

    increment(totals, row);
    increment(profile, row);
    if (bucket) increment(bucket, row);
  }

  return {
    totals,
    buckets,
    profiles: [...profiles.entries()].sort(([, first], [, second]) => second.attempts - first.attempts),
  };
}

export function importRate({ imports, attempts }: Counts): string {
  return attempts ? ((100 * imports) / attempts).toFixed(1) + "%" : "—";
}

function emptyCounts(): Counts {
  return { attempts: 0, grabs: 0, imports: 0 };
}

function increment(counts: Counts, row: Attempt) {
  counts.attempts++;
  if (row.grab) counts.grabs++;
  if (row.status === "Imported") counts.imports++;
}
