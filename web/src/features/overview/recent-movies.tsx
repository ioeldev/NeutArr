import { Link } from "react-router";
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
        <Link className="link" to={activityPath + "#activity"}>
          Search activity <ArrowUpRight />
        </Link>
      }
    >
      <table className="overview-table movies" aria-label="Recent movies">
        <thead>
          <tr>
            <th scope="col">Movie</th>
            <th scope="col">Profile</th>
            <th scope="col">Lists &amp; tags</th>
            <th scope="col">Status</th>
            <th scope="col" className="numeric">
              Attempted
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 5).map((row) => {
            const { Icon, color } = statusStyle(row.status);
            const attemptedAt = new Date(row.at * 1000);

            return (
              <tr key={row.id}>
                <th scope="row">
                  <Link to={activityPath + "&attempt=" + row.id + "#activity"}>
                    <Film size={15} className="text-muted" />
                    <span>
                      {row.title} {row.year ? <small>({row.year})</small> : null}
                    </span>
                  </Link>
                </th>
                <td className="movie-profile">{row.profile}</td>
                <td className="movie-sources">{sources(row)}</td>
                <td className="movie-status">
                  <span className={"badge " + color}>
                    <Icon size={13} />
                    {row.status}
                  </span>
                </td>
                <td className="movie-time numeric">
                  <time dateTime={attemptedAt.toISOString()}>{timestamp.format(attemptedAt)}</time>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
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
