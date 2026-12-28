import type { ZodType } from "zod";

let pendingRefresh: Promise<boolean> | undefined;
let sessionGeneration = 0;

export async function readJson<Result>(path: string, schema: ZodType<Result>): Promise<Result> {
  const response = await readResponse(path);
  const payload: unknown = await response.json();
  return schema.parse(payload);
}

export async function readVersion(): Promise<string> {
  const response = await readResponse("/api/version");
  return (await response.text()).trim();
}

async function readResponse(path: string): Promise<Response> {
  const generation = sessionGeneration;
  let response = await fetch(path, { cache: "no-store" });

  if (response.status === 401 && response.headers.get("X-NeutArr-Auth-Required") === "1") {
    // Another request may have already renewed the same expired cookie.
    if (generation !== sessionGeneration || (await refreshSession())) {
      response = await fetch(path, { cache: "no-store" });
    }
  }

  if (response.status === 401) {
    const error: unknown = await response.json();
    const needsSetup =
      typeof error === "object" &&
      error !== null &&
      "setup_required" in error &&
      error.setup_required === true;
    window.location.assign(needsSetup ? "/setup" : "/login");
  }
  if (!response.ok) throw new Error(`Request failed (${response.status})`);

  return response;
}

function refreshSession(): Promise<boolean> {
  pendingRefresh ??= fetch("/api/auth/refresh", { method: "POST" })
    .then((response) => {
      if (response.ok) sessionGeneration++;
      return response.ok;
    })
    .finally(() => {
      pendingRefresh = undefined;
    });

  return pendingRefresh;
}
