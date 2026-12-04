// Visual Plan Studio: local HTTP+SSE collab server for visual-explainer HTML plans.
// Usage: node plan-studio.mjs serve <store-dir> [--port 0] [--host 127.0.0.1] [--lan] [--no-open] [--wait]
//        node plan-studio.mjs summary <store-dir> | stop <store-dir>
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, watch, writeFileSync } from "node:fs";
import http from "node:http";
import { basename, join } from "node:path";
import { PATHS, ROOT } from "./store.mjs";

const [cmd, storeDir, ...rest] = process.argv.slice(2);
if (!cmd || !storeDir) {
  console.error("Usage: plan-studio.mjs <serve|summary|stop> <store-dir> [flags]");
  process.exit(1);
}

const reviewPath = join(storeDir, "review.json");
const feedbackPath = join(storeDir, "feedback.md");
const planPath = join(storeDir, "plan.html");
const studioPath = join(storeDir, "studio.json");

function defaultReview() {
  return {
    version: 1,
    planId: basename(storeDir),
    revision: 1,
    status: "in_review",
    summaryNote: "",
    submittedAt: null,
    submittedBy: null,
    decisions: {},
    threads: [],
  };
}

function loadReview() {
  if (!existsSync(reviewPath)) return defaultReview();
  const parsed = JSON.parse(readFileSync(reviewPath, "utf8"));
  return { ...defaultReview(), ...parsed, decisions: parsed.decisions ?? {} };
}

function compileFeedback(review) {
  const open = review.threads.filter((t) => !t.resolved);
  const resolved = review.threads.filter((t) => t.resolved);
  const decisions = Object.values(review.decisions || {});
  const lines = [
    `# Plan Review: ${review.planId} (rev ${review.revision})`,
    `Status: ${review.status.toUpperCase()}`,
  ];
  if (review.submittedBy && review.submittedAt) {
    lines.push(`Submitted by ${review.submittedBy} at ${review.submittedAt}`);
  }
  if (review.summaryNote?.trim()) lines.push(`Summary: ${review.summaryNote.trim()}`);
  lines.push("", `## Open Question Decisions (${decisions.length})`);
  if (!decisions.length) lines.push("_No open questions answered yet._");
  for (const d of decisions) {
    const val = d.custom ? `Custom: ${d.choice}` : d.choice;
    lines.push(`- **${d.question || d.qid}** → ${val} _(${d.author || "Reviewer"})_`);
  }
  lines.push("", `## Open Threads (${open.length})`);
  if (!open.length) lines.push("_No open threads._");
  open.forEach((t, i) => {
    lines.push(`${i + 1}. **[${t.tag || "note"}] #${t.number} · ${t.anchorLabel || t.anchorId} (${t.kind || "block"})**`);
    if (t.quote?.trim()) lines.push(`   > ${t.quote.trim().replace(/\n+/g, " ")}`);
    if (t.suggestion?.trim()) {
      lines.push("   ```suggestion", ...t.suggestion.split("\n").map((l) => `   ${l}`), "   ```");
    }
    for (const m of t.messages ?? []) {
      lines.push(`   - **${m.author || "reviewer"}**: ${m.body}`);
    }
  });
  lines.push("", `## Resolved Threads (${resolved.length})`);
  if (!resolved.length) lines.push("_None._");
  for (const t of resolved) {
    lines.push(`- ~~#${t.number} · ${t.anchorLabel || t.anchorId}~~ (resolved)`);
  }
  return `${lines.join("\n")}\n`;
}

function saveReview(review) {
  mkdirSync(storeDir, { recursive: true });
  const tmp = `${reviewPath}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(review, null, 2)}\n`);
  renameSync(tmp, reviewPath);
  const md = compileFeedback(review);
  const mdTmp = `${feedbackPath}.${process.pid}.tmp`;
  writeFileSync(mdTmp, md);
  renameSync(mdTmp, feedbackPath);
  return md;
}

if (cmd === "summary") {
  const md = saveReview(loadReview());
  process.stdout.write(md);
  process.exit(0);
}

if (cmd === "stop") {
  if (!existsSync(studioPath)) {
    console.log(`plan-studio: not running (${studioPath} missing).`);
    process.exit(0);
  }
  const info = JSON.parse(readFileSync(studioPath, "utf8"));
  try {
    process.kill(info.pid, "SIGTERM");
  } catch {
    // Already exited; clean up stale state below.
  }
  rmSync(studioPath, { force: true });
  console.log(`plan-studio: stopped pid ${info.pid} (${info.url}).`);
  process.exit(0);
}

if (cmd !== "serve") {
  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}

const argVal = (flag, fallback) => {
  const i = rest.indexOf(flag);
  return i >= 0 && rest[i + 1] ? rest[i + 1] : fallback;
};
const lan = rest.includes("--lan");
const host = lan ? "0.0.0.0" : argVal("--host", "127.0.0.1");
const port = Number(argVal("--port", "0"));
const noOpen = rest.includes("--no-open");
const noNotify = rest.includes("--no-notify");
const waitSubmit = rest.includes("--wait");

function notify(text) {
  if (process.platform !== "darwin" || noNotify) return;
  const safe = String(text).replace(/["\\]/g, "'").slice(0, 180);
  spawnSync("osascript", ["-e", `display notification "${safe}" with title "shiploop plan" sound name "Glass"`]);
}

mkdirSync(storeDir, { recursive: true });
let review = loadReview();
saveReview(review);

const clients = new Map(); // clientId -> { res, name, color, xPctDoc, yY }
const peerList = () =>
  [...clients.entries()].map(([clientId, c]) => ({
    clientId,
    name: c.name,
    color: c.color,
    xPctDoc: c.xPctDoc,
    yY: c.yY,
  }));

function broadcast(event, data, exceptId = null) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const [id, c] of clients) {
    if (id !== exceptId) c.res.write(payload);
  }
}

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) reject(new Error("Payload too large"));
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });

const escHtml = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const json = (res, status, data) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
};

function injectOverlay(html) {
  const tags = `<link rel="stylesheet" href="/__studio.css">\n<script defer src="/__studio.js"></script>`;
  if (html.includes("/__studio.js")) return html;
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, `${tags}\n</body>`);
  if (/<\/html>/i.test(html)) return html.replace(/<\/html>/i, `${tags}\n</html>`);
  return `${html}\n${tags}\n`;
}

// Returns true when a waiting shiploop run consumed the verdict (so no session hook should act on it).
function bridgeShiploopAnswer(rev) {
  const qFile = PATHS.question;
  if (!existsSync(qFile)) return false;
  const q = readFileSync(qFile, "utf8");
  if (!/\bplan(\.md)?\b/i.test(q)) return false;
  if (rev.status === "approved") {
    writeFileSync(PATHS.answer, "y\n");
  } else if (rev.status === "changes_requested") {
    const parts = [];
    if (rev.summaryNote?.trim()) parts.push(rev.summaryNote.trim());
    for (const d of Object.values(rev.decisions || {})) {
      if (d?.choice) parts.push(`${d.qid}: ${d.choice}`);
    }
    for (const t of rev.threads.filter((x) => !x.resolved)) {
      if (t.messages?.[0]?.body) parts.push(`#${t.number} ${t.messages[0].body}`);
    }
    const summary = (parts.join(" | ") || "Review comments saved").replace(/\s+/g, " ").trim().slice(0, 180);
    writeFileSync(PATHS.answer, `${summary} (see ${feedbackPath})\n`);
  }
  return true;
}

const cssAsset = new URL("./studio.css", import.meta.url);
const jsAsset = new URL("./studio.js", import.meta.url);

// Same-origin guard: a submit can wake the loop and start a build, so reject foreign pages (CSRF)
// and, unless --lan, any Host other than loopback (DNS rebinding).
const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
function trustedRequest(req) {
  const hostHdr = req.headers.host || "";
  if (!lan && !LOOPBACK.test(hostHdr)) return false;
  if (req.method === "GET" || req.method === "HEAD") return true;
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser clients (curl, scripts)
  try {
    return new URL(origin).host === hostHdr;
  } catch {
    return false;
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);
  const path = url.pathname;
  if (!trustedRequest(req)) return json(res, 403, { error: "Forbidden origin" });
  try {
    if (req.method === "GET" && path === "/") {
      const raw = existsSync(planPath)
        ? readFileSync(planPath, "utf8")
        : `<!doctype html><meta charset="utf-8"><title>${escHtml(review.planId)}</title><h1>Waiting for plan.html in ${escHtml(storeDir)}</h1>`;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(injectOverlay(raw));
    }
    if (req.method === "GET" && path === "/__studio.css") {
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(readFileSync(cssAsset, "utf8"));
    }
    if (req.method === "GET" && path === "/__studio.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(readFileSync(jsAsset, "utf8"));
    }
    if (req.method === "GET" && path === "/loop-status") {
      if (existsSync(PATHS.status)) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        return res.end(readFileSync(PATHS.status, "utf8"));
      }
      res.writeHead(302, { Location: "/" });
      return res.end();
    }
    if (req.method === "GET" && path === "/api/state") {
      return json(res, 200, { review, peers: peerList(), storeDir, hasLoopStatus: existsSync(PATHS.status) });
    }
    if (req.method === "GET" && path === "/api/events") {
      const clientId = url.searchParams.get("clientId") || randomUUID().slice(0, 8);
      const name = (url.searchParams.get("name") || "Reviewer").slice(0, 32);
      const color = url.searchParams.get("color") || "#0a6cff";
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write(`retry: 2000\n\n`);
      clients.set(clientId, { res, name, color, xPctDoc: null, yY: null });
      broadcast("peers", { peers: peerList() });
      req.on("close", () => {
        clients.delete(clientId);
        broadcast("peers", { peers: peerList() });
      });
      return;
    }
    if (req.method === "POST" && path === "/api/cursor") {
      const b = await readBody(req);
      const c = clients.get(b.clientId);
      if (c) {
        c.name = (b.name || c.name).slice(0, 32);
        c.color = b.color || c.color;
        c.xPctDoc = b.xPctDoc;
        c.yY = b.yY;
        broadcast("cursor", { clientId: b.clientId, name: c.name, color: c.color, xPctDoc: c.xPctDoc, yY: c.yY }, b.clientId);
      }
      return json(res, 200, { ok: true });
    }
    if (req.method === "PUT" && path === "/api/decision") {
      const b = await readBody(req);
      if (!b.qid) return json(res, 400, { error: "qid required" });
      review.decisions ??= {};
      if (!b.choice?.trim()) {
        delete review.decisions[b.qid];
      } else {
        review.decisions[b.qid] = {
          qid: b.qid,
          question: b.question || b.qid,
          choice: b.choice.trim(),
          custom: Boolean(b.custom),
          author: b.author || "Reviewer",
          updatedAt: new Date().toISOString(),
        };
      }
      saveReview(review);
      broadcast("review", { review });
      return json(res, 200, { ok: true, review });
    }
    if (req.method === "POST" && path === "/api/thread") {
      const b = await readBody(req);
      if (!b.body?.trim()) return json(res, 400, { error: "Thread body required" });
      const now = new Date().toISOString();
      const number = review.threads.reduce((m, t) => Math.max(m, t.number || 0), 0) + 1;
      const thread = {
        id: randomUUID().slice(0, 8),
        number,
        kind: b.kind || "block",
        anchorId: b.anchorId || "doc",
        anchorLabel: b.anchorLabel || "Document",
        xPct: typeof b.xPct === "number" ? Number(b.xPct.toFixed(2)) : null,
        yPct: typeof b.yPct === "number" ? Number(b.yPct.toFixed(2)) : null,
        quote: b.quote || "",
        suggestion: b.suggestion || "",
        tag: b.tag || "change",
        resolved: false,
        createdAt: now,
        messages: [
          {
            id: randomUUID().slice(0, 8),
            author: b.author || "Reviewer",
            color: b.color || "#0a6cff",
            body: b.body.trim(),
            createdAt: now,
          },
        ],
      };
      review.threads.push(thread);
      saveReview(review);
      broadcast("review", { review });
      return json(res, 201, { ok: true, thread, review });
    }
    const replyMatch = path.match(/^\/api\/thread\/([^/]+)\/reply$/);
    if (req.method === "POST" && replyMatch) {
      const b = await readBody(req);
      const t = review.threads.find((x) => x.id === replyMatch[1]);
      if (!t) return json(res, 404, { error: "Thread not found" });
      if (!b.body?.trim()) return json(res, 400, { error: "Reply body required" });
      t.messages.push({
        id: randomUUID().slice(0, 8),
        author: b.author || "Reviewer",
        color: b.color || "#0a6cff",
        body: b.body.trim(),
        createdAt: new Date().toISOString(),
      });
      saveReview(review);
      broadcast("review", { review });
      return json(res, 200, { ok: true, thread: t, review });
    }
    const threadMatch = path.match(/^\/api\/thread\/([^/]+)$/);
    if (req.method === "PATCH" && threadMatch) {
      const b = await readBody(req);
      const t = review.threads.find((x) => x.id === threadMatch[1]);
      if (!t) return json(res, 404, { error: "Thread not found" });
      if (typeof b.resolved === "boolean") t.resolved = b.resolved;
      if (typeof b.tag === "string" && b.tag) t.tag = b.tag;
      if (typeof b.body === "string" && b.body.trim() && t.messages[0]) t.messages[0].body = b.body.trim();
      saveReview(review);
      broadcast("review", { review });
      return json(res, 200, { ok: true, thread: t, review });
    }
    if (req.method === "DELETE" && threadMatch) {
      const idx = review.threads.findIndex((x) => x.id === threadMatch[1]);
      if (idx < 0) return json(res, 404, { error: "Thread not found" });
      review.threads.splice(idx, 1);
      saveReview(review);
      broadcast("review", { review });
      return json(res, 200, { ok: true, review });
    }
    if (req.method === "POST" && path === "/api/submit") {
      const b = await readBody(req);
      const nextStatus = b.status || "commented";
      if (nextStatus === "in_review") {
        review.status = "in_review";
        review.submittedAt = null;
        review.submittedBy = null;
        rmSync(PATHS.planSubmitted, { force: true });
        saveReview(review);
        broadcast("submitted", { review });
        return json(res, 200, { ok: true, review });
      }
      review.status = nextStatus;
      review.summaryNote = b.summaryNote ?? review.summaryNote;
      review.submittedAt = new Date().toISOString();
      review.submittedBy = b.author || "Reviewer";
      const md = saveReview(review);
      broadcast("submitted", { review });
      if (review.status === "approved" || review.status === "changes_requested") {
        mkdirSync(ROOT, { recursive: true });
        // A running loop acts on the verdict itself; only hand it to the Claude session when no loop is waiting.
        if (!bridgeShiploopAnswer(review)) {
          writeFileSync(
            PATHS.planSubmitted,
            `${JSON.stringify({ planId: review.planId, status: review.status, storeDir, feedbackPath, submittedAt: review.submittedAt })}\n`,
          );
        }
        notify(review.status === "approved" ? `✓ ${review.planId} approved` : `↺ ${review.planId}: changes requested`);
      }
      json(res, 200, { ok: true, review });
      if (waitSubmit && (review.status === "approved" || review.status === "changes_requested")) {
        process.stdout.write(md);
        setTimeout(() => shutdown(0), 650);
      }
      return;
    }
    json(res, 404, { error: "Not found" });
  } catch (err) {
    json(res, 500, { error: err.message });
  }
});

let watchTimer;
let watcher;
if (existsSync(storeDir)) {
  watcher = watch(storeDir, (_ev, fname) => {
    if (fname !== "plan.html") return;
    clearTimeout(watchTimer);
    watchTimer = setTimeout(() => {
      review.revision = (review.revision || 1) + 1;
      // A new revision needs a fresh verdict; keep threads and decisions for context.
      review.status = "in_review";
      review.submittedAt = null;
      review.submittedBy = null;
      saveReview(review);
      broadcast("plan_updated", { revision: review.revision, review });
    }, 150);
  });
}

function shutdown(code = 0) {
  watcher?.close();
  rmSync(studioPath, { force: true });
  server.close(() => process.exit(code));
  setTimeout(() => process.exit(code), 300).unref();
}
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

server.listen(port, host, () => {
  const addr = server.address();
  const displayHost = host === "0.0.0.0" ? "127.0.0.1" : host;
  const url = `http://${displayHost}:${addr.port}`;
  writeFileSync(
    studioPath,
    `${JSON.stringify({ pid: process.pid, host, port: addr.port, url, storeDir, startedAt: new Date().toISOString() }, null, 2)}\n`,
  );
  console.log(`plan-studio: ${url} -> ${reviewPath}`);
  if (!noOpen) spawnSync("open", [url]);
});
