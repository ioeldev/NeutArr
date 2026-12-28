import { useQuery } from "@tanstack/react-query";
import { profileQuery } from "./overview.api";
import { Skeleton } from "../../shared/ui/skeleton";

export function ProfileSchedules({ instance }: { instance: string }) {
  const report = useQuery(profileQuery(instance));
  if (report.isPending) return <Skeleton />;
  if (report.isError) return <p className="notice">Profile run history unavailable.</p>;

  const { plan, runs, stats } = report.data;
  return (
    <details className="panel">
      <summary className="cursor-pointer font-semibold">Profile runs · All time</summary>
      <p className="text-muted my-3 wrap-anywhere">
        {instance} · {plan.managed ? "Managed profiles" : "Legacy scheduling"}
      </p>
      {plan.profiles.length === 0 ? (
        <p>No profiles saved.</p>
      ) : (
        <table className="overview-table runs" aria-label="Profile runs, all time">
          <thead>
            <tr>
              <th scope="col">Profile</th>
              <th scope="col">Last run</th>
              <th scope="col" className="numeric">
                Attempts
              </th>
              <th scope="col" className="numeric">
                Imports
              </th>
            </tr>
          </thead>
          <tbody>
            {plan.profiles.map((profile) => {
              const lastRun = runs[profile.id]?.at;
              const totals = stats[profile.id];

              return (
                <tr key={profile.id}>
                  <th scope="row">
                    {profile.name}
                    {profile.enabled ? null : " · Off"}
                  </th>
                  <td>{lastRun ? new Date(lastRun * 1000).toLocaleString() : "No runs recorded"}</td>
                  <td className="numeric">{(totals?.attempts ?? 0).toLocaleString()}</td>
                  <td className="numeric">{(totals?.imported ?? 0).toLocaleString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </details>
  );
}
