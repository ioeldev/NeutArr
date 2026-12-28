import { ArrowUpRight, CheckCircle2, Download, Film, Search, TriangleAlert } from "lucide-react";
import { Panel } from "../../shared/ui/panel";
import type { Attempt, WindowDays } from "./overview.api";

const timestamp = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function RecentMovies({
  rows,
  instance,
  days,
}: {
  rows: Attempt[];
  instance: string;
  days: WindowDays;
}) {
  const activityPath = "/?" + new URLSearchParams({ instance, days: String(days) });
  return (
    <Panel
      title="Recent movies"
      action={
        <a className="link" href={activityPath + "#activity"}>
          Search activity <ArrowUpRight />
        </a>
      }
    >
      <div className="movies">
        <div className="movie headings">
          <span>Movie</span>
          <span>Profile</span>
          <span>Status</span>
          <span>Attempted</span>
        </div>
        {rows.slice(0, 5).map((row) => {
          const { Icon, color } = statusStyle(row.status);
          return (
            <div key={row.id} className="movie">
              <a href={activityPath + "&attempt=" + row.id + "#activity"}>
                <Film size={17} className="text-muted" />
                <span>
                  {row.title} {row.year ? <small>({row.year})</small> : null}
                </span>
              </a>
              <div className="source">
                {row.profile}
                <small>{sources(row)}</small>
              </div>
              <span className={"badge " + color}>
                <Icon size={13} />
                {row.status}
              </span>
              <time dateTime={new Date(row.at * 1000).toISOString()}>{timestamp.format(row.at * 1000)}</time>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function sources(row: Attempt) {
  if (!row.lists || !row.tags) return "Sources not recorded";

  return [...row.lists, ...row.tags.map((tag) => "#" + tag)].join(" · ") || "No lists or tags";
}

function statusStyle(status: string) {
  if (status === "Imported") return { Icon: CheckCircle2, color: "text-success" };
  if (status === "Grabbed" || status === "In progress") return { Icon: Download, color: "text-grab" };
  if (status === "Failed") return { Icon: TriangleAlert, color: "text-danger" };
  if (status === "Searched") return { Icon: Search, color: "text-accent" };

  return { Icon: TriangleAlert, color: "text-warning" };
}
