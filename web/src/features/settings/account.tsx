import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { readJson, writeJson } from "../../api/client";
import { Button } from "../../shared/ui/button";
import { Panel } from "../../shared/ui/panel";

export function Account() {
  const [mode, setMode] = useState("password");
  const user = useQuery({
    queryKey: ["user"],
    queryFn: () => readJson("/api/auth/user", z.object({ username: z.string() })),
    gcTime: 0,
  });
  const [message, setMessage] = useState("");
  const change = useMutation({
    gcTime: 0,
    mutationFn: async (form: HTMLFormElement) => {
      const data = new FormData(form);
      if (mode === "password") {
        if (data.get("new_password") !== data.get("confirm")) throw new Error("New passwords do not match.");
        await writeJson("/api/auth/change-password", {
          current_password: data.get("current"),
          new_password: data.get("new_password"),
        });
      } else {
        await writeJson("/api/auth/change-username", {
          password: data.get("current"),
          username: data.get("username"),
        });
      }
      form.reset();
      await user.refetch();
    },
  });
  const [key, setKey] = useState("");
  async function reveal() {
    const data = await readJson("/api/auth/apikey", z.object({ api_key: z.string() }));
    setKey(data.api_key);
  }
  const access = useMutation({
    mutationFn: async (action: "show" | "copy" | "rotate") => {
      setMessage("");
      if (action === "rotate") {
        setKey("");
        await writeJson("/api/auth/apikey/rotate", {});
        setMessage("New key generated.");
        return;
      }
      if (action === "show") return reveal();
      await navigator.clipboard.writeText(key);
      setMessage("Copied");
    },
  });
  return (
    <>
      <Panel title="Account" action={<span className="hint">{user.data?.username}</span>}>
        {user.data ? (
          <form
            key={mode}
            onSubmit={(event) => {
              event.preventDefault();
              change.mutate(event.currentTarget);
            }}
          >
            <fieldset disabled={change.isPending}>
              <div className="fields">
                <label>
                  Change
                  <select
                    value={mode}
                    onChange={(event) => {
                      change.reset();
                      setMode(event.target.value);
                    }}
                  >
                    <option value="password">Password</option>
                    <option value="username">Username</option>
                  </select>
                </label>
                <label>
                  Current password
                  <input type="password" name="current" required autoComplete="current-password" />
                </label>
                {mode === "username" ? (
                  <label>
                    New username
                    <input name="username" required autoComplete="username" />
                  </label>
                ) : (
                  <>
                    <label>
                      New password
                      <input type="password" name="new_password" required autoComplete="new-password" />
                    </label>
                    <label>
                      Confirm password
                      <input type="password" name="confirm" required autoComplete="new-password" />
                    </label>
                  </>
                )}
              </div>
              <div className="toolbar">
                <Button type="submit" variant="outline">
                  Update {mode}
                </Button>
                {change.isError ? (
                  <span role="alert" className="text-danger">
                    {change.error.message}
                  </span>
                ) : null}
                {change.isSuccess ? (
                  <span role="status" className="text-success">
                    Account updated
                  </span>
                ) : null}
              </div>
            </fieldset>
          </form>
        ) : (
          <p className="hint">Account controls require a signed-in user.</p>
        )}
      </Panel>
      <Panel title="API access">
        <div className="toolbar mt-3">
          {key ? <input aria-label="API key" readOnly value={key} /> : null}
          <Button
            variant="outline"
            disabled={access.isPending}
            onClick={() => (key ? setKey("") : access.mutate("show"))}
          >
            {key ? "Hide" : "Show API key"}
          </Button>
          {key ? (
            <Button variant="outline" disabled={access.isPending} onClick={() => access.mutate("copy")}>
              Copy
            </Button>
          ) : null}
          <Button
            variant="ghost"
            className="text-danger"
            disabled={access.isPending}
            onClick={() => {
              if (
                window.confirm("Replace the API key? Existing integrations will stop working until updated.")
              )
                access.mutate("rotate");
            }}
          >
            Rotate key
          </Button>
          <span role="status" className="hint">
            {access.isError ? "Action failed. Check API access." : message}
          </span>
        </div>
      </Panel>
    </>
  );
}
