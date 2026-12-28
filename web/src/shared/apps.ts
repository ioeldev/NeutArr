import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { readJson } from "../api/client";

export const integrations = {
  sonarr: "Sonarr",
  radarr: "Radarr",
  lidarr: "Lidarr",
  readarr: "Readarr",
  whisparr: "Whisparr V2",
  eros: "Whisparr V3",
};
export const apps = { ...integrations, swaparr: "Swaparr" };
const targets = z.array(
  z.object({
    app: z.enum(["sonarr", "radarr", "lidarr", "readarr", "whisparr", "eros"]),
    index: z.number().int().nonnegative(),
    name: z.string(),
    enabled: z.boolean(),
  }),
);
export const targetsQuery = queryOptions({
  queryKey: ["targets"],
  queryFn: () => readJson("/api/scheduler/targets", targets),
  staleTime: 0,
});
