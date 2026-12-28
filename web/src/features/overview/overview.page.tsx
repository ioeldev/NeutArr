import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { Button } from "../../shared/ui/button";
import { Picker } from "../../shared/ui/picker";
import { Skeleton } from "../../shared/ui/skeleton";
import { Activity } from "./activity";
import { AppStatus } from "./app-status";
import { ProfileSchedules } from "./profile-schedules";
import { activityQuery, connectionQuery } from "./overview.api";

export function OverviewPage() {
  const connections = useQuery(connectionQuery);
  const client = useQueryClient();
  const isRefreshing = useIsFetching() > 0;
  const [parameters] = useSearchParams();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const instances = connections.data?.filter((connection) => connection.app === "radarr") ?? [];
  const selected =
    instances.find((connection) => connection.instance === parameters.get("instance")) ?? instances[0];
  const days = parameters.get("days") === "7" ? 7 : 1;
  const activity = useQuery({ ...activityQuery(selected?.instance ?? "", days), enabled: Boolean(selected) });
  const updatedAt = selected ? activity.dataUpdatedAt : connections.dataUpdatedAt;

  function selectWindow(instance: string, days: number) {
    const search = new URLSearchParams({ instance, days: String(days) });
    void navigate({ search: search.toString(), hash });
  }

  return (
    <div className="overview">
      <div className="refresh">
        <span>
          {updatedAt
            ? "Updated " +
              new Date(updatedAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })
            : "Awaiting data"}
        </span>
        <Button
          variant="outline"
          disabled={isRefreshing}
          aria-label="Refresh overview"
          onClick={() => void client.invalidateQueries()}
        >
          <RefreshCw className={isRefreshing ? "motion-safe:animate-spin" : ""} />
          <span className="max-sm:hidden">Refresh</span>
        </Button>
      </div>
      {connections.isError ? (
        <p className="notice" role="alert">
          Connections unavailable. Refresh to try again.
        </p>
      ) : null}
      {connections.isPending ? <Skeleton /> : null}
      {selected ? (
        <div className="filters">
          <Picker
            label="Radarr connection"
            icon={<img src="/static/arrs/48-radarr.png" width="21" alt="Radarr" />}
            options={instances.map((connection) => connection.instance)}
            value={selected.instance}
            onChange={(name) => selectWindow(name, days)}
          />
          <div className="segments" role="group" aria-label="Time window">
            <button aria-pressed={days === 1} onClick={() => selectWindow(selected.instance, 1)}>
              24 hours
            </button>
            <button aria-pressed={days === 7} onClick={() => selectWindow(selected.instance, 7)}>
              7 days
            </button>
          </div>
        </div>
      ) : null}
      {connections.isSuccess && !selected ? (
        <p className="panel">
          No Radarr connection yet.{" "}
          <a className="link" href="/#apps">
            Configure Radarr in Apps
          </a>
        </p>
      ) : null}
      {selected && !selected.enabled ? (
        <p className="notice">This connection is disabled. Past activity is still available.</p>
      ) : null}
      {selected ? (
        <Activity
          instance={selected.instance}
          key={JSON.stringify([selected.instance, days])}
          query={activity}
          days={days}
        />
      ) : null}
      <AppStatus />
      {selected ? <ProfileSchedules instance={selected.instance} /> : null}
    </div>
  );
}
