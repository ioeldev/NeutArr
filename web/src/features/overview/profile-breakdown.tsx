import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";
import { Panel } from "../../shared/ui/panel";
import { importRate, type Counts } from "./activity-summary";

type Props = {
  profiles: [string, Counts & { name: string }][];
  historyAvailable: boolean;
};

export function ProfileBreakdown({ profiles, historyAvailable }: Props) {
  return (
    <Panel
      title="Activity by profile"
      action={
        <Link className="link" to="/#profiles">
          Profiles <ArrowUpRight />
        </Link>
      }
    >
      <div className="breakdown">
        <table className="overview-table" aria-label="Activity by profile">
          <thead>
            <tr>
              <th scope="col">Profile</th>
              <th scope="col" className="numeric">
                Attempts
              </th>
              <th scope="col" className="numeric">
                Grabs
              </th>
              <th scope="col" className="numeric">
                Imports
              </th>
              <th scope="col" className="numeric" aria-label="Import rate">
                Rate
              </th>
            </tr>
          </thead>
          <tbody>
            {profiles.map(([id, profile]) => (
              <tr key={id}>
                <th scope="row">{profile.name}</th>
                <td className="numeric">{profile.attempts.toLocaleString()}</td>
                <td className="numeric">{historyAvailable ? profile.grabs.toLocaleString() : "—"}</td>
                <td className="numeric">{profile.imports.toLocaleString()}</td>
                <td className="numeric text-success">{importRate(profile)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
