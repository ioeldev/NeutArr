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
      <table className="overview-table apps" aria-label="App status across all connections">
        <thead>
          <tr>
            <th scope="col">App</th>
            <th scope="col">Connections</th>
            <th scope="col">Cycle</th>
            <th scope="col" className="numeric">
              Hourly usage
            </th>
          </tr>
        </thead>
        <tbody>
          {Object.entries({ radarr, sonarr }).map(([app, query]) => {
            const used = budgets.isSuccess ? budgets.data.caps[app]?.api_hits : undefined;
            const limit = budgets.data?.limits[app];
            const cycle = cycles.isSuccess ? cycles.data.cycles[app]?.state : undefined;
            const usage = used !== undefined && limit !== undefined ? used + " / " + limit : "Unavailable";

            return (
              <tr key={app}>
                <th scope="row">
                  <span className="flex items-center gap-2 capitalize">
                    <img width="18" alt="" src={"/static/arrs/48-" + app + ".png"} />
                    {app}
                  </span>
                </th>
                <td>{query.isPending ? "Checking…" : health(query.isSuccess ? query.data : undefined)}</td>
                <td className="capitalize">{cycles.isPending ? "Loading…" : (cycle ?? "Unavailable")}</td>
                <td className="numeric">
                  <div className="flex items-center justify-end gap-3">
                    {used !== undefined && limit !== undefined && limit > 0 ? (
                      <div className="track">
                        <span style={{ width: Math.min(100, (100 * used) / limit) + "%" }} />
                      </div>
                    ) : null}
                    <span>{budgets.isPending ? "Loading…" : usage}</span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

function health(status?: { connected_count: number; total_configured: number }) {
  if (!status) return "Status unavailable";
  if (!status.total_configured) return "No active connections";

  return status.connected_count + " of " + status.total_configured + " connected";
}
