import type { UseQueryResult } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { Panel } from "../../shared/ui/panel";
import { Skeleton } from "../../shared/ui/skeleton";
import type { Attempt, WindowDays } from "./overview.api";
import { summarizeActivity } from "./activity-summary";
import { Metrics } from "./metrics";
import { Trend } from "./trend";
import { RecentMovies } from "./recent-movies";

type ActivityData = { rows: Attempt[]; warnings: string[]; truncated: boolean; requestedAt: number };

export function Activity({
  query,
  days,
  instance,
}: {
  instance: string;
  query: UseQueryResult<ActivityData>;
  days: WindowDays;
}) {
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <p role="alert" className="notice">
        Radarr activity unavailable. Refresh to try again.
      </p>
    );

  const { rows, warnings, truncated, requestedAt } = query.data;
  const { totals, buckets, profiles } = summarizeActivity({ rows, days, requestedAt });
  const historyAvailable = !warnings.some((warning) => warning.startsWith("Radarr history unavailable"));

  return (
    <>
      {truncated ? (
        <p className="notice">
          Only the latest 5,000 attempts are included. Earlier intervals may be incomplete.
        </p>
      ) : null}
      {warnings.map((warning) => (
        <p className="notice" key={warning}>
          {warning}
        </p>
      ))}
      <Metrics historyAvailable={historyAvailable} totals={totals} />
      {rows.length === 0 ? (
        <p className="panel">No attempts recorded in the last {days === 1 ? "24 hours" : "7 days"}.</p>
      ) : (
        <>
          <div className="charts">
            <Trend historyAvailable={historyAvailable} buckets={buckets} days={days} truncated={truncated} />
            <Panel
              title="Attempts by profile"
              action={
                <a className="link" href="/#profiles">
                  Profiles <ArrowUpRight />
                </a>
              }
            >
              <div className="breakdown">
                {profiles.map(([id, profile]) => (
                  <div key={id}>
                    <div className="flex items-center justify-between gap-3">
                      <span className="wrap-anywhere">{profile.name}</span>
                      <b>{profile.attempts.toLocaleString()}</b>
                    </div>
                    <div className="track">
                      <span style={{ width: (profile.attempts / totals.attempts) * 100 + "%" }} />
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
          <RecentMovies rows={rows} instance={instance} days={days} />
        </>
      )}
    </>
  );
}
