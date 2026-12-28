import type { Settings } from "./use-settings";
type Field =
  | [key: string, label: string, kind: "number" | "interval", min: number, max?: number]
  | [key: string, label: string, kind: "boolean" | "text"]
  | [key: string, label: string, kind: "choice", choices: Record<string, string>];

export function Fields({
  settings,
  update,
  fields,
}: {
  settings: Settings;
  update: (changes: Settings) => void;
  fields: Field[];
}) {
  return (
    <div className="fields">
      {fields.map(([key, label, kind, config, max]) => {
        const value = settings[key];
        if (kind === "boolean")
          return (
            <label key={key}>
              <input
                type="checkbox"
                checked={value === true}
                onChange={(event) => update({ [key]: event.target.checked })}
              />
              {label}
            </label>
          );
        if (kind === "choice")
          return (
            <label key={key}>
              {label}
              <select value={String(value ?? "")} onChange={(event) => update({ [key]: event.target.value })}>
                {Object.entries(config).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          );
        if (kind === "text")
          return (
            <label key={key}>
              {label}
              <input
                required
                value={String(value ?? "")}
                onChange={(event) => update({ [key]: event.target.value })}
              />
            </label>
          );
        return (
          <label key={key}>
            {label}
            <input
              type="number"
              step={1}
              min={config}
              max={max}
              required={kind === "number"}
              placeholder={kind === "interval" ? "Inherit " + settings.sleep_duration + " s" : undefined}
              value={String(value ?? "")}
              onChange={(event) => update({ [key]: event.target.value ? event.target.valueAsNumber : null })}
            />
          </label>
        );
      })}
    </div>
  );
}
