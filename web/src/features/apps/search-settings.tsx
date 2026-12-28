import { Panel } from "../../shared/ui/panel";
import { Fields } from "../settings/fields";
import type { Settings } from "../settings/use-settings";

const episodeModes = { episodes: "Episodes", seasons_packs: "Season packs" };

export function SearchSettings({
  app,
  settings,
  update,
}: {
  app: string;
  settings: Settings;
  update: (changes: Settings) => void;
}) {
  let unit = "items";
  if (app === "radarr") unit = "movies";
  if (app === "readarr") unit = "books";
  const types = settings.release_types ?? [String(settings.release_type ?? "physical")];
  return (
    <Panel title="Search rules">
      <Fields
        settings={settings}
        update={update}
        fields={[
          ["hunt_missing_" + unit, "Missing per cycle", "number", 0],
          ["hunt_upgrade_" + unit, "Upgrades per cycle", "number", 0],
          ["hourly_cap", "Hourly cap", "number", 1, 500],
          ["sleep_duration", "Sleep duration (seconds)", "number", 60],
          ["monitored_only", "Monitored only", "boolean"],
          [
            app === "sonarr" ? "skip_future_episodes" : "skip_future_releases",
            "Skip future releases",
            "boolean",
          ],
        ]}
      />
      {app === "radarr" || app === "sonarr" ? (
        <>
          <Fields
            settings={settings}
            update={update}
            fields={[
              ["missing_search_interval", "Missing interval (seconds)", "interval", 60],
              ["upgrade_search_interval", "Upgrade interval (seconds)", "interval", 60],
            ]}
          />
          <p className="hint">
            Leave intervals blank to use sleep duration. Managed profiles set their own missing search
            cadence.
          </p>
        </>
      ) : null}
      {app === "radarr" ? (
        <>
          <Fields
            settings={settings}
            update={update}
            fields={[["respect_minimum_availability", "Respect minimum availability", "boolean"]]}
          />
          <div className="toolbar">
            <b>Release types</b>
            {["digital", "physical", "cinema"].map((type) => (
              <label key={type} className="capitalize">
                <input
                  type="checkbox"
                  checked={types.includes(type)}
                  disabled={types.length === 1 && types.includes(type)}
                  onChange={(event) => {
                    const next = event.target.checked
                      ? [...types, type]
                      : types.filter((value) => value !== type);
                    update({ release_types: next, release_type: next[0] });
                  }}
                />
                {type}
              </label>
            ))}
          </div>
        </>
      ) : null}
      {app === "sonarr" ? (
        <Fields
          settings={settings}
          update={update}
          fields={[
            ["hunt_missing_mode", "Missing search mode", "choice", { ...episodeModes, shows: "Shows" }],
            ["upgrade_mode", "Upgrade mode", "choice", episodeModes],
          ]}
        />
      ) : null}
      {app === "lidarr" ? (
        <Fields
          settings={settings}
          update={update}
          fields={[
            ["hunt_missing_mode", "Missing search mode", "choice", { artist: "Artist", album: "Album" }],
          ]}
        />
      ) : null}
      {app === "eros" ? (
        <Fields
          settings={settings}
          update={update}
          fields={[["search_mode", "Search mode", "choice", { movie: "Movie", scene: "Scene" }]]}
        />
      ) : null}
    </Panel>
  );
}
