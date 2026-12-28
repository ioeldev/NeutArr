import { expect, test } from "bun:test";
import { importRate, summarizeActivity } from "./activity-summary";
import type { Attempt } from "./overview.api";

const requestedAt = 86400000;
const row: Attempt = {
  id: 1,
  profileId: "watch",
  profile: "Watchlist",
  title: "Arrival",
  status: "Searched",
  at: 3600,
  tags: [],
  lists: [],
};

test("repeated attempts, grabs and observed imports count independently", () => {
  const rows = [row, { ...row, id: 2, status: "Imported" }, { ...row, id: 3, grab: {}, status: "Failed" }];
  const summary = summarizeActivity({ rows, days: 1, requestedAt });
  expect(summary.totals).toEqual({ attempts: 3, grabs: 1, imports: 1 });
  expect(importRate(summary.totals)).toBe("33.3%");
  expect(summary.buckets[1]?.attempts).toBe(3);
});

test("empty activity has no import rate", () => {
  const summary = summarizeActivity({ rows: [], days: 7, requestedAt });
  expect(importRate(summary.totals)).toBe("—");
  expect(summary.profiles).toHaveLength(0);
});

test("profiles use stable IDs and boundary timestamps stay in the window", () => {
  const rows = [
    { ...row, at: 0 },
    { ...row, id: 2, at: 86400, profile: "Old label" },
    { ...row, id: 3, profileId: "other" },
  ];
  const summary = summarizeActivity({ rows, days: 1, requestedAt });
  expect(summary.profiles.map(([, profile]) => profile.attempts)).toEqual([2, 1]);
  expect(summary.buckets[0]?.attempts).toBe(1);
  expect(summary.buckets.at(-1)?.attempts).toBe(1);
});
