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
  const response = await requestWithSession(path);
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response;
}

export async function requestWithSession(path: string, options?: RequestInit): Promise<Response> {
  const generation = sessionGeneration;
  let response = await fetch(path, { cache: "no-store", ...options });

  if (response.status === 401 && response.headers.get("X-NeutArr-Auth-Required") === "1") {
    // Another request may have already renewed the same expired cookie.
    if (generation !== sessionGeneration || (await refreshSession())) {
      response = await fetch(path, { cache: "no-store", ...options });
    }
  }

  if (
    response.status === 401 &&
    (response.headers.get("X-NeutArr-Auth-Required") === "1" || !path.startsWith("/api/auth/"))
  ) {
    const error: unknown = await response.clone().json();
    const needsSetup =
      typeof error === "object" &&
      error !== null &&
      "setup_required" in error &&
      error.setup_required === true;
    window.location.assign(needsSetup ? "/setup" : "/login");
  }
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

export async function writeJson(
  path: string,
  body: unknown,
  method: "POST" | "DELETE" = "POST",
): Promise<void> {
  const response = await requestWithSession(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result: unknown = await response.json();
  if (
    response.ok &&
    typeof result === "object" &&
    result !== null &&
    !("success" in result && result.success === false)
  )
    return;
  if (typeof result === "object" && result !== null && "error" in result && typeof result.error === "string")
    throw new Error(result.error);
  throw new Error("Request failed. Check the current state before retrying.");
}
