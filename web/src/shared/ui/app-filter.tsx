import { apps } from "../apps";

export function AppFilter({
  value,
  onChange,
  system = false,
}: {
  value: string;
  onChange: (value: string) => void;
  system?: boolean;
}) {
  return (
    <select value={value} aria-label="Filter by app" onChange={(event) => onChange(event.target.value)}>
      <option value="all">All apps</option>
      {system ? <option value="system">System</option> : null}
      {Object.entries(apps).map(([id, label]) => (
        <option key={id} value={id}>
          {label}
        </option>
      ))}
    </select>
  );
}
