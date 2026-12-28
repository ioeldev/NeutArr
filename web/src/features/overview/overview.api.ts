import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { readJson } from "../../api/client";

const connections = z.array(z.object({ app: z.string(), instance: z.string(), enabled: z.boolean() }));
const attempt = z.object({
  id: z.number(),
  at: z.number(),
  title: z.string(),
  year: z.number().nullish(),
  profile: z.string(),
  profileId: z.string(),
  status: z.string(),
  grab: z.object({}).nullish(),
  lists: z.array(z.string()).nullable(),
  tags: z.array(z.string()).nullable(),
});
const feed = z.object({ rows: z.array(attempt), warnings: z.array(z.string()), truncated: z.boolean() });
const profileReport = z.object({
  plan: z.object({
    managed: z.boolean(),
    profiles: z.array(z.object({ id: z.string(), name: z.string(), enabled: z.boolean() })),
  }),
  runs: z.record(z.string(), z.object({ at: z.number() })),
  stats: z.record(z.string(), z.object({ attempts: z.number(), imported: z.number() })),
});
const status = z.object({ total_configured: z.number(), connected_count: z.number() });
const cycles = z.object({ cycles: z.record(z.string(), z.object({ state: z.string() })) });
const budgets = z.object({
  success: z.literal(true),
  caps: z.record(z.string(), z.object({ api_hits: z.number() })),
  limits: z.record(z.string(), z.number()),
});

export type Attempt = z.infer<typeof attempt>;
export type WindowDays = 1 | 7;

export const connectionQuery = queryOptions({
  queryKey: ["connections"],
  queryFn: () => readJson("/api/profiles", connections),
});
export const cyclesQuery = queryOptions({
  queryKey: ["cycles"],
  queryFn: () => readJson("/api/cycles", cycles),
});
export const budgetQuery = queryOptions({
  queryKey: ["hourly-caps"],
  queryFn: () => readJson("/api/hourly-caps", budgets),
});

export function statusQuery(app: string) {
  return queryOptions({ queryKey: ["status", app], queryFn: () => readJson("/api/status/" + app, status) });
}

export function profileQuery(instance: string) {
  return queryOptions({
    queryKey: ["profiles", "radarr", instance],
    queryFn: () => readJson("/api/profiles/radarr?" + new URLSearchParams({ instance }), profileReport),
  });
}

export function activityQuery(instance: string, days: WindowDays) {
  const parameters = new URLSearchParams({ instance, days: String(days) });
  return queryOptions({
    queryKey: ["activity", "radarr", instance, days],
    queryFn: async () => {
      const requestedAt = Date.now();
      const activity = await readJson("/api/activity/radarr?" + parameters, feed);
      return { ...activity, requestedAt };
    },
  });
}
