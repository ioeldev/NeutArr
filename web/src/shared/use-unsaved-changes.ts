import { useBeforeUnload, useBlocker } from "react-router";

export function useUnsavedChanges(isDirty: boolean) {
  useBeforeUnload((event) => {
    if (isDirty) event.preventDefault();
  });
  useBlocker(() => isDirty && !window.confirm("Discard unsaved changes?"));
}
