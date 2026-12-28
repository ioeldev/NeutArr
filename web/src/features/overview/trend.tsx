import { useState } from "react";
import { Panel } from "../../shared/ui/panel";
import type { Bucket, Counts } from "./activity-summary";
import type { WindowDays } from "./overview.api";

const series: { key: keyof Counts; label: string; color: string }[] = [
  { key: "attempts", label: "Attempts", color: "var(--color-accent)" },
  { key: "grabs", label: "Grabs", color: "var(--color-grab)" },
  { key: "imports", label: "Imports", color: "var(--color-success)" },
];

type Props = { buckets: Bucket[]; days: WindowDays; truncated: boolean; historyAvailable: boolean };

export function Trend({ buckets, days, truncated, historyAvailable }: Props) {
  const [active, setActive] = useState<number>();
  const visibleSeries = series.filter((line) => historyAvailable || line.key !== "grabs");
  const oldest = truncated ? buckets.findIndex((bucket) => bucket.attempts > 0) : 0;
  const peak = Math.max(1, ...buckets.map((bucket) => bucket.attempts));
  const step = Math.ceil(peak / 4);
  const x = (index: number) => (100 * index) / (buckets.length - 1);
  const y = (value: number) => 100 - (value * 25) / step;
  const selected = active === undefined ? undefined : buckets[active];
  const time = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
  const axis = days === 1 ? time : date;

  return (
    <Panel
      title="Activity trend"
      action={
        <div className="legend">
          {visibleSeries.map((line) => (
            <span key={line.key}>
              <i style={{ background: line.color }} />
              {line.label}
            </span>
          ))}
        </div>
      }
    >
      <div
        className="plot"
        onPointerLeave={() => setActive(undefined)}
        onPointerMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const index = Math.round(((event.clientX - bounds.left) / bounds.width) * (buckets.length - 1));
          setActive(Math.min(buckets.length - 1, Math.max(oldest, index)));
        }}
      >
        {[4, 3, 2, 1, 0].map((tick) => (
          <span className="gridline" key={tick} style={{ top: y(tick * step) + "%" }}>
            <span>{tick * step}</span>
          </span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="area" x2="0" y2="1">
              <stop stopColor="var(--color-accent)" stopOpacity=".25" />
              <stop offset="1" stopColor="var(--color-accent)" stopOpacity=".01" />
            </linearGradient>
          </defs>
          {visibleSeries.map(({ key, color }) => {
            const points = buckets
              .slice(oldest)
              .map((bucket, index) => x(index + oldest) + "," + y(bucket[key]))
              .join(" ");
            return (
              <g key={key}>
                {key === "attempts" ? (
                  <polygon points={x(oldest) + ",100 " + points + " 100,100"} fill="url(#area)" />
                ) : null}
                <polyline
                  points={points}
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                  stroke={color}
                  strokeLinejoin="round"
                  strokeWidth="2.25"
                />
              </g>
            );
          })}
        </svg>
        <input
          type="range"
          min={oldest}
          max={buckets.length - 1}
          value={active ?? oldest}
          aria-label="Inspect activity by interval"
          aria-valuetext={
            selected
              ? time.format(selected.start) +
                " " +
                visibleSeries.map((line) => line.label + " " + selected[line.key]).join(", ")
              : undefined
          }
          onFocus={() => setActive(active ?? oldest)}
          onBlur={() => setActive(undefined)}
          onChange={(event) => setActive(Number(event.target.value))}
        />
        {selected && active !== undefined ? (
          <div className="cursor-line" style={{ left: x(active) + "%" }}>
            <div className="readout" style={x(active) > 50 ? { right: 6 } : { left: 6 }}>
              {date.format(selected.start)} · {time.format(selected.start)}–{time.format(selected.end)}
              {visibleSeries.map((line) => (
                <div key={line.key} style={{ color: line.color }}>
                  {line.label} {selected[line.key]}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      <div className="axis">
        {[0, 1, 2, 3, 4].map((tick) => {
          const bucket = buckets[Math.round((tick * (buckets.length - 1)) / 4)];
          return <span key={tick}>{bucket ? axis.format(bucket.start) : null}</span>;
        })}
      </div>
    </Panel>
  );
}
