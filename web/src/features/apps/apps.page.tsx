import { useNavigate, useSearchParams } from "react-router";
import { apps } from "../../shared/apps";
import { Button } from "../../shared/ui/button";
import { ConfirmedAction } from "../../shared/ui/confirmed-action";
import { Panel } from "../../shared/ui/panel";
import { Skeleton } from "../../shared/ui/skeleton";
import { useSettings } from "../settings/use-settings";
import { ConnectionEditor } from "./connection-editor";
import { SearchSettings } from "./search-settings";
import { Swaparr } from "./swaparr";

export function AppsPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const app = Object.keys(apps).find((key) => key === params.get("app")) ?? "radarr";
  const { settings, save, query, dirty, update } = useSettings(app);
  const instances = settings?.instances ?? [];
  const names = instances.map((item) => item.name.trim().toLowerCase());
  const invalidNames = names.includes("") || new Set(names).size !== names.length;
  const renamed = query.data?.instances?.some((item, index) => item.name !== instances[index]?.name);
  return (
    <form
      className="workspace"
      onSubmit={(event) => {
        event.preventDefault();
        if (!dirty || invalidNames || save.isPending) return;
        if (
          renamed &&
          !window.confirm(
            "Changing a connection name or order can orphan profiles and history or redirect scheduled actions. Save changes?",
          )
        )
          return;
        save.mutate();
      }}
    >
      <div className="toolbar">
        <select
          aria-label="App integration"
          disabled={save.isPending}
          value={app}
          onChange={(event) => void navigate("/?app=" + event.target.value + "#apps")}
        >
          {Object.entries(apps).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <span role="status" className="hint mr-auto">
          {dirty ? "Unsaved changes" : save.isSuccess ? "Changes saved" : ""}
        </span>
        <Button type="submit" disabled={!dirty || save.isPending || invalidNames}>
          Save changes
        </Button>
      </div>
      {query.isPending ? <Skeleton /> : null}
      {query.isError ? (
        <p role="alert" className="notice">
          Settings unavailable.{" "}
          <button type="button" onClick={() => void query.refetch()}>
            Retry
          </button>
        </p>
      ) : null}
      {save.isError ? (
        <p role="alert" className="notice">
          {save.error.message}
        </p>
      ) : null}
      {settings ? (
        <fieldset className="grid gap-3.5 min-w-0" disabled={save.isPending}>
          {app === "swaparr" ? (
            <Swaparr settings={settings} update={update} />
          ) : (
            <>
              <Panel
                title="Connections"
                action={
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      update({
                        instances: [...instances, { name: "", api_url: "", api_key: "", enabled: false }],
                      })
                    }
                  >
                    Add connection
                  </Button>
                }
              >
                {typeof settings.enabled === "boolean" ? (
                  <label className="toolbar mt-3">
                    <input
                      type="checkbox"
                      checked={settings.enabled}
                      onChange={(event) => update({ enabled: event.target.checked })}
                    />
                    Enable app
                  </label>
                ) : null}
                {invalidNames ? (
                  <p className="hint">Use a unique, non-empty name for each connection.</p>
                ) : null}
                {instances.map((connection, index) => (
                  <ConnectionEditor
                    key={app + index}
                    app={app}
                    connection={connection}
                    change={(value) =>
                      update({
                        instances: instances.map((item, position) => (index === position ? value : item)),
                      })
                    }
                    remove={() =>
                      update({ instances: instances.filter((_, position) => position !== index) })
                    }
                  />
                ))}
              </Panel>
              <SearchSettings app={app} settings={settings} update={update} />
              {instances.some((item) => item.enabled) && !dirty ? (
                <ConfirmedAction
                  label="Run cycle now"
                  path={"/api/cycle/reset/" + app}
                  warning="Start a cycle using saved settings? This may trigger searches and downloads."
                />
              ) : null}
            </>
          )}
        </fieldset>
      ) : null}
    </form>
  );
}
