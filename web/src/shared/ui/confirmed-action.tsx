import { useMutation } from "@tanstack/react-query";
import { writeJson } from "../../api/client";
import { Button } from "./button";

export function ConfirmedAction({
  label,
  warning,
  path,
  refresh,
}: {
  label: string;
  warning: string;
  path: string;
  refresh?: () => void;
}) {
  const action = useMutation({ mutationFn: () => writeJson(path, {}), onSuccess: () => refresh?.() });
  return (
    <div className="toolbar">
      <Button
        type="button"
        variant="outline"
        disabled={action.isPending}
        onClick={() => {
          if (window.confirm(warning)) action.mutate();
        }}
      >
        {label}
      </Button>
      {action.isError ? (
        <span role="alert" className="text-danger">
          {action.error.message}
        </span>
      ) : null}
      {action.isSuccess ? (
        <span role="status" className="text-success">
          Request accepted
        </span>
      ) : null}
    </div>
  );
}
