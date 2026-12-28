import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { readJson, writeJson } from "../../api/client";
import { useUnsavedChanges } from "../../shared/use-unsaved-changes";

export const connection = z.looseObject({
  name: z.string(),
  api_url: z.string(),
  api_key: z.string(),
  enabled: z.boolean(),
});
export type Connection = z.infer<typeof connection>;
const config = z.looseObject({
  instances: z.array(connection).optional(),
  release_types: z.array(z.string()).optional(),
  app_instances: z.record(z.string(), z.record(z.string(), z.boolean())).optional(),
  app_enabled: z.record(z.string(), z.boolean()).optional(),
});
export type Settings = z.infer<typeof config>;

export function useSettings(app: string) {
  const client = useQueryClient();
  const path = "/api/settings/" + app;
  const queryKey = ["settings", app];
  const load = () => readJson(path, config);
  const query = useQuery({ queryKey, queryFn: load, staleTime: 0, gcTime: 0 });
  const [draft, setDraft] = useState<Settings>();
  const settings = draft ?? query.data;
  useUnsavedChanges(Boolean(draft));
  const save = useMutation({
    mutationFn: async () => {
      if (!draft || !query.data) return;
      if (JSON.stringify(await load()) !== JSON.stringify(query.data))
        throw new Error("Settings changed elsewhere. Reload before saving.");
      await writeJson(path, draft);
      await client.invalidateQueries();
      setDraft(undefined);
    },
  });
  function update(changes: Settings) {
    save.reset();
    setDraft((previous) => ({ ...(previous ?? query.data), ...changes }));
  }
  return { settings, update, save, query, dirty: Boolean(draft) };
}
