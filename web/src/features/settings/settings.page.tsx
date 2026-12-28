import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { readJson } from "../../api/client";
import { Button } from "../../shared/ui/button";
import { ConfirmedAction } from "../../shared/ui/confirmed-action";
import { Panel } from "../../shared/ui/panel";
import { Skeleton } from "../../shared/ui/skeleton";
import { Account } from "./account";
import { Fields } from "./fields";
import { useSettings, type Settings } from "./use-settings";

function authMode(settings: Settings) {
  if (typeof settings.auth_mode === "string") return settings.auth_mode;
  if (settings.proxy_auth_bypass) return "no_login";
  if (settings.local_access_bypass) return "local_bypass";
  return "login";
}

export function SettingsPage() {
  const { settings, update, dirty, save, query } = useSettings("general");
  const state = useQuery({
    queryKey: ["stateful"],
    queryFn: () => readJson("/api/stateful/info", z.object({ expires_at_ts: z.number().nullish() })),
  });
  if (query.isPending) return <Skeleton />;
  if (!settings)
    return (
      <p role="alert" className="notice">
        Settings unavailable. <button onClick={() => void query.refetch()}>Retry</button>
      </p>
    );
  const mode = authMode(settings);
  const cidrs = settings.local_bypass_cidrs;
  const expires = state.data?.expires_at_ts;
  return (
    <div className="workspace">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!dirty || save.isPending) return;
          if (
            query.data &&
            mode !== authMode(query.data) &&
            !window.confirm("Change who can access NeutArr? Verify network access before saving.")
          )
            return;
          save.mutate();
        }}
      >
        <fieldset className="grid gap-3.5 min-w-0" disabled={save.isPending}>
          <Panel
            title="General"
            action={
              <div className="toolbar">
                <span role="status" className="hint">
                  {dirty ? "Unsaved changes" : save.isSuccess ? "Changes saved" : ""}
                </span>
                <Button disabled={!dirty} type="submit">
                  Save settings
                </Button>
              </div>
            }
          >
            {save.isError ? (
              <p role="alert" className="notice">
                {save.error.message}
              </p>
            ) : null}
            <Fields
              settings={settings}
              update={update}
              fields={[
                ["api_timeout", "API timeout (seconds)", "number", 10],
                ["command_wait_delay", "Command wait (seconds)", "number", 1],
                ["command_wait_attempts", "Command attempts", "number", 1],
                ["minimum_download_queue_size", "Queue limit (−1 disables)", "number", -1],
                ["log_refresh_interval_seconds", "Log refresh (seconds)", "number", 1],
                ["stateful_management_hours", "Processed ID retention (hours)", "number", 1],
                ["check_for_updates", "Check for updates", "boolean"],
                ["ssl_verify", "Verify TLS certificates", "boolean"],
                ["debug_mode", "Debug logging", "boolean"],
              ]}
            />
          </Panel>
          <Panel title="Authentication">
            <div className="fields">
              <label>
                Access mode
                <select
                  value={mode}
                  onChange={(event) => {
                    const value = event.target.value;
                    update({
                      auth_mode: value,
                      local_access_bypass: value === "local_bypass",
                      proxy_auth_bypass: value === "no_login",
                    });
                  }}
                >
                  <option value="login">Require login</option>
                  <option value="local_bypass">Allow trusted networks</option>
                  <option value="no_login">Proxy authentication</option>
                </select>
              </label>
              {mode === "local_bypass" ? (
                <label>
                  Trusted networks (CIDR)
                  <textarea
                    rows={3}
                    required
                    value={Array.isArray(cidrs) ? cidrs.join("\n") : String(cidrs ?? "")}
                    onChange={(event) => update({ local_bypass_cidrs: event.target.value })}
                  />
                </label>
              ) : null}
            </div>
            {mode === "no_login" ? (
              <p className="notice">
                Configure TRUSTED_PROXIES and NEUTARR_PROXY_AUTH_HEADER. The proxy must strip client-supplied
                copies of the identity header and set it after authentication.
              </p>
            ) : null}
          </Panel>
        </fieldset>
      </form>
      <Account />
      <Panel title="Maintenance">
        <p className="hint">
          Processed IDs expire{" "}
          {expires ? new Date(expires * 1000).toLocaleString() : "at an unavailable time"}. Resetting them can
          make previously processed media eligible again.
        </p>
        <div className="toolbar">
          <ConfirmedAction
            label="Reset processed IDs"
            path="/api/stateful/reset"
            warning="Clear all processed IDs? Previously processed media may be searched again."
            refresh={() => void state.refetch()}
          />
          <ConfirmedAction
            label="Reset statistics"
            path="/api/stats/reset"
            warning="Clear all media hunt statistics?"
          />
        </div>
      </Panel>
    </div>
  );
}
