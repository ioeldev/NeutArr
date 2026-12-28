import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown, Search } from "lucide-react";
import type { ReactNode } from "react";

type Props = {
  label: string;
  icon?: ReactNode;
  options: string[];
  value: string;
  onChange: (value: string) => void;
};

export function Picker({ label, icon, options, value, onChange }: Props) {
  return (
    <Combobox.Root
      items={options}
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next);
      }}
      autoHighlight
    >
      <Combobox.Trigger
        aria-label={label + " · " + value}
        className="control outline-button min-w-0 max-w-full"
      >
        {icon}
        <span className="truncate">{value}</span>
        <ChevronDown size={16} className="text-muted" />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={6} align="start" className="z-50">
          <Combobox.Popup className="w-72 max-w-(--available-width) max-h-(--available-height) overflow-auto rounded-xl border bg-raised shadow-xl">
            <div className="flex items-center gap-2 px-3 border-b">
              <Search size={16} />
              <Combobox.Input
                className="w-full min-w-0 py-3"
                aria-label={"Search " + label}
                placeholder="Search…"
              />
            </div>
            <Combobox.Empty className="p-3 text-muted empty:hidden">No matches</Combobox.Empty>
            <Combobox.List className="p-1">
              {(option: string) => (
                <Combobox.Item
                  key={option}
                  value={option}
                  className="flex justify-between gap-2 rounded-lg p-3 wrap-anywhere cursor-pointer data-highlighted:bg-soft data-selected:text-accent"
                >
                  {option}
                  <Combobox.ItemIndicator>
                    <Check size={16} />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
