import { useEffect, useRef, useState } from "react";
import { AppFilter } from "../../shared/ui/app-filter";
import { Button } from "../../shared/ui/button";
import { Panel } from "../../shared/ui/panel";

export function LogsPage() {
  const [app, setApp] = useState("all");
  const [filter, setFilter] = useState("");
  const [follow, setFollow] = useState(true);
  const [status, setStatus] = useState("Connecting");
  const [lines, setLines] = useState<string[]>([]);
  const viewport = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLines([]);
    setStatus("Connecting");
    const stream = new EventSource("/logs?app=" + encodeURIComponent(app));
    stream.onopen = () => setStatus("Live");
    stream.onmessage = (event) => {
      const line = String(event.data);
      setLines((previous) => [...previous.slice(-999), line]);
    };
    stream.onerror = () =>
      setStatus(stream.readyState === EventSource.CLOSED ? "Disconnected" : "Reconnecting");
    return () => stream.close();
  }, [app]);

  useEffect(() => {
    const log = viewport.current;
    if (follow && log) log.scrollTop = log.scrollHeight;
  }, [follow, lines, filter]);

  const query = filter.trim().toLowerCase();
  const matches = lines.filter((line) => line.toLowerCase().includes(query));
  return (
    <div className="workspace">
      <div className="toolbar">
        <AppFilter system value={app} onChange={setApp} />
        <input
          type="search"
          aria-label="Search logs"
          placeholder="Search logs"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
        <label>
          <input type="checkbox" checked={follow} onChange={(event) => setFollow(event.target.checked)} />{" "}
          Auto-scroll
        </label>
        <Button variant="outline" onClick={() => setLines([])}>
          Clear view
        </Button>
      </div>
      <Panel
        title="Live logs"
        action={
          <span role="status" className={status === "Live" ? "text-success" : "text-warning"}>
            {status} · {matches.length} lines
          </span>
        }
      >
        <div
          ref={viewport}
          tabIndex={0}
          role="log"
          aria-live="off"
          className="mt-3 h-[calc(100dvh-17rem)] min-h-60 overflow-auto whitespace-pre-wrap wrap-anywhere rounded-lg bg-canvas p-3 font-mono text-xs leading-5 text-secondary"
        >
          {matches.length === 0 ? (query ? "No matching lines." : "Waiting for log messages…") : null}
          {matches.map((line, index) => (
            <div key={index} className={severity(line)}>
              {line}
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function severity(line: string) {
  if (/\b(ERROR|CRITICAL)\b/.test(line)) return "text-danger";
  if (/\b(WARN|WARNING)\b/.test(line)) return "text-warning";
  return "";
}
