import { useMutation } from "@tanstack/react-query";
import { writeJson } from "../../api/client";
import { Button } from "../../shared/ui/button";
import type { Connection } from "../settings/use-settings";

export function ConnectionEditor({
  app,
  connection,
  change,
  remove,
}: {
  app: string;
  connection: Connection;
  change: (value: Connection) => void;
  remove: () => void;
}) {
  const test = useMutation({
    mutationFn: () =>
      writeJson("/api/" + app + "/test-connection", {
        api_url: connection.api_url,
        api_key: connection.api_key,
      }),
  });
  function edit(values: Partial<Connection>) {
    test.reset();
    change({ ...connection, ...values });
  }
  return (
    <div className="record">
      <div className="fields">
        <label>
          Name
          <input required value={connection.name} onChange={(event) => edit({ name: event.target.value })} />
        </label>
        <label>
          Server URL
          <input
            type="url"
            required={connection.enabled}
            placeholder="http://server:port"
            value={connection.api_url}
            onChange={(event) => edit({ api_url: event.target.value })}
          />
        </label>
        <label>
          API key
          <input
            type="password"
            autoComplete="new-password"
            required={connection.enabled}
            value={connection.api_key}
            onChange={(event) => edit({ api_key: event.target.value })}
          />
        </label>
      </div>
      <div className="toolbar">
        <label className="mr-auto">
          <input
            type="checkbox"
            checked={connection.enabled}
            onChange={(event) => edit({ enabled: event.target.checked })}
          />{" "}
          Enabled
        </label>
        {test.isSuccess ? (
          <span className="text-success" role="status">
            Connected
          </span>
        ) : null}
        {test.isError ? (
          <span className="text-danger" role="alert">
            Connection failed
          </span>
        ) : null}
        <Button
          type="button"
          variant="outline"
          disabled={test.isPending || !connection.api_url || !connection.api_key}
          onClick={() => test.mutate()}
        >
          Test connection
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="text-danger"
          onClick={() => {
            if (
              window.confirm(
                "Remove this connection? This may orphan search profiles and history or change schedule targets.",
              )
            )
              remove();
          }}
        >
          Remove
        </Button>
      </div>
    </div>
  );
}
