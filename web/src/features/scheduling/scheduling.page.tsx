import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { readJson, writeJson } from "../../api/client";
import { integrations, targetsQuery } from "../../shared/apps";
import { Button } from "../../shared/ui/button";
import { Panel } from "../../shared/ui/panel";
import { Skeleton } from "../../shared/ui/skeleton";
import { useUnsavedChanges } from "../../shared/use-unsaved-changes";

const weekdays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const rule = z.object({
  id: z.string(),
  app: z.string(),
  appType: z.string(),
  enabled: z.boolean(),
  action: z.string(),
  days: z.array(z.string()),
  time: z.object({ hour: z.number(), minute: z.number() }),
});
const schedules = z.record(z.string(), z.array(rule));
type Rule = z.infer<typeof rule>;
const readSchedules = () => readJson("/api/scheduler/load", schedules);

function formatTime({ hour, minute }: Rule["time"]) {
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

export function SchedulingPage() {
  const client = useQueryClient();
  const targets = useQuery(targetsQuery);
  const query = useQuery({ queryKey: ["schedule"], queryFn: readSchedules, staleTime: 0 });
  const [draft, setDraft] = useState<Rule[]>();
  const [editing, setEditing] = useState<Rule>();
  const [changed, setChanged] = useState(false);
  const rules = draft ?? Object.values(query.data ?? {}).flat();
  useUnsavedChanges(Boolean(draft) || changed);
  const save = useMutation({
    mutationFn: async () => {
      if (!query.data || !draft) return;
      if (JSON.stringify(await readSchedules()) !== JSON.stringify(query.data))
        throw new Error("Schedules have changed. Reload before saving.");
      const groups = Object.fromEntries(
        Object.keys(query.data).map((group) => [group, draft.filter((item) => item.appType === group)]),
      );
      await writeJson("/api/scheduler/save", groups);
      await client.invalidateQueries({ queryKey: ["schedule"] });
      setDraft(undefined);
    },
  });
  if (query.isPending) return <Skeleton />;
  if (!query.data)
    return (
      <p role="alert" className="notice">
        Unable to load schedules. <button onClick={() => void query.refetch()}>Retry</button>
      </p>
    );

  const options = new Map([
    ["global", "All apps"],
    ...Object.entries(integrations).map(([id, label]): [string, string] => [id, label + " · All"]),
  ]);
  for (const target of targets.data ?? [])
    options.set(target.app + "-" + target.index, integrations[target.app] + " · " + target.name);
  for (const item of rules) if (!options.has(item.app)) options.set(item.app, item.app);
  const actions = new Map([
    ["enable", "Enable"],
    ["disable", "Disable"],
    ["pause", "Pause"],
    ["resume", "Resume"],
    ...[5, 10, 20, 30, 50, 100].map((limit): [string, string] => ["api-" + limit, "Hourly cap · " + limit]),
  ]);
  for (const item of rules) if (!actions.has(item.action)) actions.set(item.action, item.action);

  function update(next: Rule[]) {
    setDraft(next);
    save.reset();
  }
  function closeEditor() {
    setChanged(false);
    setEditing(undefined);
  }
  return (
    <div className="workspace">
      <div className="toolbar">
        <p className="hint mr-auto">
          Schedules run in server time. Hourly limits apply to all connections of an app.
        </p>
        <Button
          variant="outline"
          disabled={Boolean(editing) || save.isPending}
          onClick={() =>
            setEditing({
              id: "",
              time: { hour: 9, minute: 0 },
              appType: "global",
              app: "global",
              days: weekdays,
              action: "disable",
              enabled: true,
            })
          }
        >
          Add schedule
        </Button>
        <Button disabled={!draft || Boolean(editing) || save.isPending} onClick={() => save.mutate()}>
          Save schedules
        </Button>
      </div>
      {save.isError ? (
        <p role="alert" className="notice">
          {save.error.message}
        </p>
      ) : null}
      {save.isSuccess ? (
        <p role="status" className="text-success">
          Schedules saved
        </p>
      ) : null}
      {targets.isError ? <p className="notice">Connection names unavailable.</p> : null}
      {editing ? (
        <Panel title={editing.id ? "Edit schedule" : "New schedule"}>
          <form
            onChange={() => setChanged(true)}
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const time = String(data.get("time"));
              const app = String(data.get("app"));
              const action = String(data.get("action"));
              const days = data.getAll("day").map(String);
              if (!days.length) {
                window.alert("Select at least one weekday.");
                return;
              }
              const group = app === editing.app ? editing.appType : (app.split("-")[0] ?? "global");
              const next = {
                ...editing,
                app,
                action,
                days,
                id: editing.id || Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),
                appType: group,
                time: { hour: Number(time.slice(0, 2)), minute: Number(time.slice(3, 5)) },
              };
              update(
                editing.id ? rules.map((item) => (item.id === editing.id ? next : item)) : [...rules, next],
              );
              closeEditor();
            }}
          >
            <div className="fields">
              <label>
                Target
                <select name="app" defaultValue={editing.app}>
                  {Array.from(options, ([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Action
                <select name="action" defaultValue={editing.action}>
                  {Array.from(actions, ([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Time
                <input required type="time" name="time" defaultValue={formatTime(editing.time)} />
              </label>
            </div>
            <div className="toolbar">
              {weekdays.map((day) => (
                <label key={day} className="capitalize">
                  <input name="day" type="checkbox" value={day} defaultChecked={editing.days.includes(day)} />
                  {day.slice(0, 3)}
                </label>
              ))}
            </div>
            <div className="toolbar mt-4">
              <Button type="submit">Apply</Button>
              <Button type="button" variant="ghost" onClick={closeEditor}>
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      ) : null}
      <Panel
        title="Weekly schedules"
        action={<span className="hint">{draft ? "Unsaved changes" : rules.length + " schedules"}</span>}
      >
        {!rules.length ? <p className="hint">No recurring actions configured.</p> : null}
        {rules.map((item) => (
          <div key={item.id} className="record toolbar">
            <input
              type="checkbox"
              aria-label={"Enabled at " + formatTime(item.time)}
              checked={item.enabled}
              disabled={Boolean(editing) || save.isPending}
              onChange={() =>
                update(rules.map((row) => (row.id === item.id ? { ...row, enabled: !row.enabled } : row)))
              }
            />
            <b>{formatTime(item.time)}</b>
            <span className="capitalize">
              {item.days.length === 7 ? "Daily" : item.days.map((day) => day.slice(0, 3)).join(", ")}
            </span>
            <span className="badge text-accent">{actions.get(item.action)}</span>
            <span className="mr-auto">{options.get(item.app)}</span>
            <Button
              variant="outline"
              disabled={Boolean(editing) || save.isPending}
              onClick={() => setEditing(item)}
            >
              Edit
            </Button>
            <Button
              variant="ghost"
              className="text-danger"
              disabled={Boolean(editing) || save.isPending}
              onClick={() => {
                if (window.confirm("Remove this schedule?"))
                  update(rules.filter((row) => row.id !== item.id));
              }}
            >
              Remove
            </Button>
          </div>
        ))}
      </Panel>
    </div>
  );
}
