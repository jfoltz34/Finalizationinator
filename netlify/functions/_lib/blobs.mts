// Netlify Blobs access with deploy-context key prefixes (docs/13 v2 §6, L-12, docs/07 SEC-CTX-01).
// Blobs stores are site-wide and shared by production, Deploy Previews and branch deploys, so every key
// starts with "${ctx}:" and reads never cross prefixes. State stores use strong consistency.
import { getStore } from "@netlify/blobs";
import { deployContext as rawContext } from "./config.mts";

export type StoreName = "jobs" | "proposals" | "audit" | "ratelimit";

/** CONTEXT (via the config module) or "dev"; restricted to [a-z0-9-] so it can never inject a separator. */
export function deployContext(): string {
  const c = String(rawContext() ?? "").toLowerCase();
  return /^[a-z0-9-]{1,40}$/.test(c) ? c : "dev";
}

/** "${ctx}:<rest>". `rest` is built by the caller from validated parts (ids, kinds), e.g. "rl:chat:<uuid>:1765550400". */
export function ctxKey(rest: string): string {
  if (!rest || rest.includes("..") || /[\s\u0000]/.test(rest)) throw new Error("invalid blob key");
  return `${deployContext()}:${rest}`;
}

export function stateStore(name: StoreName) {
  return getStore({ name, consistency: "strong" });
}
