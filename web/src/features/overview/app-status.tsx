import { useQuery } from "@tanstack/react-query";
import { Panel } from "../../shared/ui/panel";
import { budgetQuery, cyclesQuery, statusQuery } from "./overview.api";

export function AppStatus() {
  const budgets = useQuery(budgetQuery);
  const cycles = useQuery(cyclesQuery);
  const radarr = useQuery(statusQuery("radarr"));
  const sonarr = useQuery(statusQuery("sonarr"));

  return (
    <Panel title="App status" action={<span className="text-muted text-xs">Across all connections</span>}>
      <div className="grid gap-6 sm:grid-cols-2 mt-5">
        {Object.entries({ radarr, sonarr }).map(([app, query]) => {
          const used = budgets.isSuccess ? budgets.data.caps[app]?.api_hits : undefined;
          const limit = budgets.data?.limits[app];
          const cycle = cycles.isSuccess ? cycles.data.cycles[app]?.state : undefined;
          const usage = used !== undefined && limit !== undefined ? used + " / " + limit : "Unavailable";

          return (
            <div key={app} className="grid gap-2 text-secondary">
              <div className="flex items-center gap-2">
                <img width="22" alt="" src={"/static/arrs/48-" + app + ".png"} />
                <b className="capitalize text-main">{app}</b>
                <span className="ml-auto">
                  {query.isPending ? "Checking…" : health(query.isSuccess ? query.data : undefined)}
                </span>
              </div>
              <div className="flex justify-between">
                Cycle{" "}
                <span className="capitalize">{cycles.isPending ? "Loading…" : (cycle ?? "Unavailable")}</span>
              </div>
              <div className="flex justify-between">
                Hourly usage <span>{budgets.isPending ? "Loading…" : usage}</span>
              </div>
              {used !== undefined && limit !== undefined && limit > 0 ? (
                <div className="track">
                  <span style={{ width: Math.min(100, (100 * used) / limit) + "%" }} />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function health(status?: { connected_count: number; total_configured: number }) {
  if (!status) return "Status unavailable";
  if (!status.total_configured) return "No active connections";

  return status.connected_count + " of " + status.total_configured + " connected";
}
