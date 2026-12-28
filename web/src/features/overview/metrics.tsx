import { CirclePercent, Download, FolderCheck, Search } from "lucide-react";
import { type Counts, importRate } from "./activity-summary";

export function Metrics({ totals, historyAvailable }: { totals: Counts; historyAvailable: boolean }) {
  const metrics = [
    { label: "Attempts", value: totals.attempts, Icon: Search, color: "text-accent" },
    {
      label: "Observed grabs",
      value: historyAvailable ? totals.grabs : "—",
      Icon: Download,
      color: "text-grab",
    },
    { label: "Observed imports", value: totals.imports, Icon: FolderCheck, color: "text-success" },
    { label: "Import rate", value: importRate(totals), Icon: CirclePercent, color: "text-warning" },
  ];

  return (
    <dl className="metrics">
      {metrics.map(({ label, value, Icon, color }) => (
        <div key={label} className="panel">
          <dt>
            <span className={color}>
              <Icon />
            </span>
            {label}
          </dt>
          <dd>{value.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}
