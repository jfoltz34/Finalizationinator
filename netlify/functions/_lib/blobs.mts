// Netlify Blobs access with deploy-context key prefixes (docs/13 §6, L-12, docs/07 SEC-CTX-01).
// Blobs stores are site-wide and shared by production, Deploy Previews and branch deploys, so every key
// starts with "<ctx>/" and reads never cross prefixes. State stores use strong consistency.
import { getStore } from "@netlify/blobs";

export type StoreName = "jobs" | "proposals" | "audit" | "ratelimit";

/** Deploy context for key prefixes: CONTEXT or "dev". Only [a-z0-9-] so it can't inject a "/". */
export function deployContext(env: Record<string, string | undefined> = process.env): string {
  const c = (env.CONTEXT ?? "").toLowerCase();
  return /^[a-z0-9-]{1,40}$/.test(c) ? c : "dev";
}

/** "<ctx>/<part>/<part>…". Parts must already be validated (ids, bucket names); "/" inside a part is refused. */
export function ctxKey(...parts: string[]): string {
  for (const p of parts) if (!p || p.includes("/") || p.includes("..")) throw new Error("invalid blob key part");
  return [deployContext(), ...parts].join("/");
}

export function stateStore(name: StoreName) {
  return getStore({ name, consistency: "strong" });
}
