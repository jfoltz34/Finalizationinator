// In-memory GitHub Git Database API: just enough to test commit.mjs honestly.
// Enforces the documented rules: fast-forward on PATCH ref unless force; tree entries take sha OR
// content (both = 422); sha:null deletes and deleting a missing file is an error; base_tree merge.
import http from "node:http";
import { createHash } from "node:crypto";

const sha1 = (s) => createHash("sha1").update(s).digest("hex");

export async function startMockGitHub({ token, files = {} }) {
  const blobs = new Map(), trees = new Map(), commits = new Map();
  const putTree = (entries) => { const s = sha1("tree" + JSON.stringify([...entries].sort())); trees.set(s, new Map(entries)); return s; };
  const putBlob = (c) => { const s = sha1("blob " + c); blobs.set(s, c); return s; };
  const rootTree = putTree(Object.entries(files).map(([p, c]) => [p, putBlob(c)]));
  const root = sha1("commit root"); commits.set(root, { tree: rootTree, parents: [], message: "root" });
  const state = { main: root, requests: [], hooks: {}, rateLimited: false };

  const isAncestor = (anc, sha) => { const st = [sha]; while (st.length) { const s = st.pop(); if (s === anc) return true; st.push(...(commits.get(s)?.parents ?? [])); } return false; };
  const send = (res, status, body, headers = {}) => { res.writeHead(status, { "content-type": "application/json", ...headers }); res.end(JSON.stringify(body)); };

  const server = http.createServer(async (req, res) => {
    let raw = ""; for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : undefined;
    const url = new URL(req.url, "http://x");
    state.requests.push({ method: req.method, path: url.pathname, body, headers: req.headers });
    await state.hooks.beforeRequest?.(req.method, url.pathname);
    if (!req.headers["user-agent"]) return send(res, 403, { message: "Request forbidden by administrative rules. Please make sure your request has a User-Agent header" });
    if (req.headers.authorization !== `Bearer ${token}`) return send(res, 401, { message: "Bad credentials" });
    if (state.rateLimited) return send(res, 403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 120) });
    const m = url.pathname.match(/^\/repos\/acme\/qa-pwa\/git\/(.+)$/);
    if (!m) return send(res, 404, { message: "Not Found" });
    const p = m[1];
    if (req.method === "GET" && p === "ref/heads/main") return send(res, 200, { ref: "refs/heads/main", object: { sha: state.main, type: "commit" } });
    if (req.method === "GET" && p.startsWith("commits/")) {
      const c = commits.get(p.slice(8)); return c ? send(res, 200, { sha: p.slice(8), tree: { sha: c.tree }, parents: c.parents.map((sha) => ({ sha })) }) : send(res, 404, { message: "Not Found" });
    }
    if (req.method === "POST" && p === "trees") {
      const base = body.base_tree ? trees.get(body.base_tree) : new Map();
      if (!base) return send(res, 422, { message: "base_tree not found" });
      const next = new Map(base);
      for (const e of body.tree) {
        if ("sha" in e && "content" in e) return send(res, 422, { message: "Must supply either tree.sha or tree.content, not both" });
        if (e.sha === null) { if (!next.delete(e.path)) return send(res, 422, { message: `path ${e.path} does not exist` }); }
        else next.set(e.path, e.content !== undefined ? putBlob(e.content) : e.sha);
      }
      return send(res, 201, { sha: putTree(next) });
    }
    if (req.method === "POST" && p === "commits") {
      if (!trees.has(body.tree) || !body.message) return send(res, 422, { message: "Validation Failed" });
      const s = sha1("commit" + body.tree + body.parents.join() + body.message + commits.size);
      commits.set(s, { tree: body.tree, parents: body.parents, message: body.message });
      return send(res, 201, { sha: s });
    }
    if (req.method === "PATCH" && p === "refs/heads/main") {
      if (!commits.has(body.sha)) return send(res, 422, { message: "Object does not exist" });
      if (!body.force && !isAncestor(state.main, body.sha)) return send(res, 422, { message: "Update is not a fast forward" });
      state.main = body.sha;
      return send(res, 200, { ref: "refs/heads/main", object: { sha: body.sha } });
    }
    return send(res, 404, { message: "Not Found" });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    state,
    filesOnMain() { const t = trees.get(commits.get(state.main).tree); return Object.fromEntries([...t].map(([p, s]) => [p, blobs.get(s)])); },
    /** Someone else pushes to main (e.g. a developer in a reviewed session). */
    pushOther(path, content) {
      const t = new Map(trees.get(commits.get(state.main).tree)); t.set(path, putBlob(content));
      const s = sha1("other" + state.main + path); commits.set(s, { tree: putTree(t), parents: [state.main], message: "other" }); state.main = s;
    },
    close: () => new Promise((r) => server.close(r)),
  };
}
