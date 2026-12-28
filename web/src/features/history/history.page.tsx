import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { readJson, writeJson } from "../../api/client";
import { AppFilter } from "../../shared/ui/app-filter";
import { Button } from "../../shared/ui/button";
import { Panel } from "../../shared/ui/panel";
import { Skeleton } from "../../shared/ui/skeleton";

const historySchema = z.object({
  current_page: z.number(),
  total_pages: z.number(),
  total_entries: z.number(),
  entries: z.array(
    z.object({
      app_type: z.string().nullish(),
      instance_name: z.string().nullish(),
      processed_info: z.string().nullish(),
      operation_type: z.string().nullish(),
      how_long_ago: z.string().nullish(),
      date_time_readable: z.string().nullish(),
      id: z.union([z.number(), z.string()]).nullish(),
      details: z.record(z.string(), z.unknown()).nullish(),
    }),
  ),
});

export function HistoryPage() {
  const [app, setApp] = useState("all");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState("20");
  const [filter, setFilter] = useState("");
  const client = useQueryClient();
  const params = new URLSearchParams({ page: String(page), page_size: size, search: filter });
  const history = useQuery({
    queryKey: ["history", app, page, size, filter],
    queryFn: () => readJson("/api/history/" + app + "?" + params, historySchema),
  });
  const clear = useMutation({
    mutationFn: () => writeJson("/api/history/" + app, undefined, "DELETE"),
    onSuccess: async () => {
      setPage(1);
      await client.invalidateQueries({ queryKey: ["history"] });
    },
  });
  const result = history.data;
  return (
    <div className="workspace">
      <form
        className="toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          setFilter(String(new FormData(event.currentTarget).get("search") ?? "").trim());
          setPage(1);
        }}
      >
        <AppFilter
          value={app}
          onChange={(value) => {
            setApp(value);
            setPage(1);
          }}
        />
        <input
          name="search"
          type="search"
          placeholder="Search history"
          aria-label="Search history"
          onChange={(event) => {
            if (!event.target.value) {
              setFilter("");
              setPage(1);
            }
          }}
        />
        <Button type="submit" variant="outline">
          Search
        </Button>
        <select
          aria-label="Rows per page"
          value={size}
          onChange={(event) => {
            setSize(event.target.value);
            setPage(1);
          }}
        >
          {[10, 20, 30, 50, 100, 250, 1000].map((count) => (
            <option key={count} value={count}>
              {count} rows
            </option>
          ))}
        </select>
        <Button
          type="button"
          className="text-danger"
          variant="ghost"
          disabled={clear.isPending || !result?.total_entries}
          onClick={() => {
            const target = app === "all" ? "all apps" : app;
            if (
              window.confirm(
                "Permanently clear all history for " + target + ", including entries outside the filter?",
              )
            )
              clear.mutate();
          }}
        >
          Clear history
        </Button>
      </form>
      {clear.isError ? (
        <p role="alert" className="notice">
          Unable to clear history.
        </p>
      ) : null}
      {history.isError ? (
        <p role="alert" className="notice">
          History unavailable. <button onClick={() => void history.refetch()}>Retry</button>
        </p>
      ) : null}
      {history.isPending ? <Skeleton /> : null}
      {result ? (
        <Panel
          title={result.total_entries + " entries"}
          action={
            <div className="toolbar">
              <Button
                variant="outline"
                disabled={result.current_page <= 1}
                onClick={() => setPage(result.current_page - 1)}
              >
                Previous
              </Button>
              <span>
                {result.current_page} / {Math.max(1, result.total_pages)}
              </span>
              <Button
                variant="outline"
                disabled={result.current_page >= result.total_pages}
                onClick={() => setPage(result.current_page + 1)}
              >
                Next
              </Button>
            </div>
          }
        >
          {!result.entries.length ? <p className="hint">No history in this view.</p> : null}
          {result.entries.map((entry, index) => (
            <details
              className="record"
              key={[app, page, entry.id, index, entry.date_time_readable].join("-")}
            >
              <summary>
                <b>{entry.processed_info || "Unknown media"}</b>
                <span>
                  {entry.app_type} · {entry.instance_name}
                </span>
                <span>{entry.operation_type}</span>
                <time>{entry.how_long_ago}</time>
              </summary>
              <dl className="fields">
                <div>
                  <dt>Media ID</dt>
                  <dd>{entry.id}</dd>
                </div>
                <div>
                  <dt>Recorded</dt>
                  <dd>{entry.date_time_readable}</dd>
                </div>
                {Object.entries(entry.details ?? {}).map(([key, value]) => (
                  <div key={key}>
                    <dt>{key.replaceAll("_", " ")}</dt>
                    <dd>{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
        </Panel>
      ) : null}
    </div>
  );
}
