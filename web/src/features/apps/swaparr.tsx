import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { readJson } from "../../api/client";
import { integrations, targetsQuery } from "../../shared/apps";
import { ConfirmedAction } from "../../shared/ui/confirmed-action";
import { Panel } from "../../shared/ui/panel";
import { Fields } from "../settings/fields";
import type { Settings } from "../settings/use-settings";

const statusSchema = z.object({
  statistics: z.record(
    z.string(),
    z
      .object({ currently_striked: z.number(), removed: z.number(), total_tracked: z.number() })
      .or(z.object({ error: z.string() })),
  ),
});

export function Swaparr({ settings, update }: { settings: Settings; update: (changes: Settings) => void }) {
  const targets = useQuery(targetsQuery);
  const status = useQuery({
    queryKey: ["swaparr"],
    queryFn: () => readJson("/api/swaparr/status", statusSchema),
  });
  const available = targets.data?.filter((item) => item.enabled);
  return (
    <>
      <Panel title="Download monitoring">
        <Fields
          settings={settings}
          update={update}
          fields={[
            ["enabled", "Enable Swaparr", "boolean"],
            ["dry_run", "Dry run", "boolean"],
            ["remove_from_client", "Remove from download client", "boolean"],
            ["max_strikes", "Strike limit", "number", 1],
            ["max_download_time", "Maximum download time", "text"],
            ["ignore_above_size", "Ignore above size", "text"],
          ]}
        />
        <div className="toolbar">
          {available?.map(({ app, name, index }) => {
            const instances = settings.app_instances?.[app] ?? {};
            return (
              <label key={app + index}>
                <input
                  type="checkbox"
                  disabled={!settings.enabled}
                  checked={instances[name] === true}
                  onChange={(event) => {
                    const next = { ...instances, [name]: event.target.checked };
                    update({
                      app_instances: { ...settings.app_instances, [app]: next },
                      app_enabled: { ...settings.app_enabled, [app]: Object.values(next).some(Boolean) },
                    });
                  }}
                />
                {integrations[app]} · {name}
              </label>
            );
          })}
        </div>
        {targets.isError ? <p role="alert">Connections unavailable.</p> : null}
        {available?.length === 0 ? <p className="hint">No active connections.</p> : null}
      </Panel>
      <Panel
        title="Strike history"
        action={
          <ConfirmedAction
            label="Reset strikes"
            path="/api/swaparr/reset"
            warning="Clear all saved Swaparr strikes?"
            refresh={() => void status.refetch()}
          />
        }
      >
        {status.isError ? <p role="alert">Statistics unavailable.</p> : null}
        {status.data && !Object.keys(status.data.statistics).length ? (
          <p className="hint">No strikes recorded.</p>
        ) : null}
        {Object.entries(status.data?.statistics ?? {}).map(([app, stats]) => (
          <p className="record" key={app}>
            {app} ·{" "}
            {"error" in stats
              ? stats.error
              : stats.currently_striked +
                " flagged · " +
                stats.removed +
                " removed · " +
                stats.total_tracked +
                " tracked"}
          </p>
        ))}
      </Panel>
    </>
  );
}
