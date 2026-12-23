import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {extname} from "node:path";
import {fileURLToPath} from "node:url";
import {configureProvider} from "./provider.mjs";
import {createSession, step} from "./dist/engine.mjs";
import {validModelText} from "./dist/model-response.mjs";

const publicFiles = /^\/(?:index\.html|style\.css|[a-z-]+\.mjs|margaret\.jpg|voice\/[0-9a-f]{16}\.mp3)$/;
const mediaTypes = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".jpg": "image/jpeg", ".mp3": "audio/mpeg"};

async function readBody(request) {
  let body = "";
  request.setEncoding("utf8");
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 112000) return null;
  }
  try { return JSON.parse(body); } catch { return null; }
}

function modelContext(turns) {
  if (!Array.isArray(turns) || !turns.length || turns.length > 80) return null;
  let state = createSession();
  let result;
  for (const [index, turn] of turns.entries()) {
    if (typeof turn?.student !== "string" || !turn.student.trim() || turn.student.length > 1200) return null;
    result = step(state, turn.student);
    if (result.role !== "Margaret" || result.state.lastIntent === "off-topic") return null;
    state = result.state;
    if (index < turns.length - 1 && result.modelEligible) {
      state.history.at(-1).text = validModelText(turn.margaret) ?? result.text;
    }
  }
  if (!result.modelEligible) return null;
  return {
    student: turns.at(-1).student,
    recentDialogue: state.history.slice(0, -2).slice(-8).map(({role, text}) => ({role, text: text.slice(0, 420)})),
    memory: {...state.memory, commitments: state.memory.commitments.slice(-6), decisions: state.memory.decisions.slice(-3)},
    current: {concern: state.concern, consent: state.consent, trust: state.trust, comfort: state.comfort, reluctance: state.reluctance},
    dialogueIntent: state.lastIntent,
    fallback: result.text
  };
}

export function createPracticeServer({provider = null} = {}) {
  let inFlight = 0;
  return createServer({requestTimeout: 10000}, async (request, response) => {
    const send = (status, value) => {
      if (!response.destroyed) {
        response.writeHead(status, {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"});
        response.end(JSON.stringify(value));
      }
    };
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    const path = request.url.split("?")[0];
    if (request.method === "GET" && path === "/api/config") return send(200, {provider: provider?.label ?? null});
    if (request.method === "POST" && path === "/api/dialogue") {
      const origin = request.headers.origin;
      if (request.headers["sec-fetch-site"] === "cross-site" || (origin && URL.parse(origin)?.host !== request.headers.host)) return send(403, {});
      if (!request.headers["content-type"]?.startsWith("application/json")) return send(415, {});
      if (!provider) return send(200, {text: null});
      if (inFlight >= 6) return send(503, {text: null});
      inFlight++;
      const abort = new AbortController();
      response.once("close", () => abort.abort());
      try {
        const context = modelContext((await readBody(request))?.turns);
        const text = context ? validModelText(await provider.generate(context, abort.signal)) : null;
        send(200, {text});
      } catch {
        send(200, {text: null});
      } finally {
        inFlight--;
      }
      return;
    }
    const file = path === "/" ? "/index.html" : path;
    if (request.method !== "GET" || !publicFiles.test(file)) return send(404, {});
    try {
      const body = await readFile(new URL("./dist" + file, import.meta.url));
      response.writeHead(200, {
        "Content-Type": mediaTypes[extname(file)],
        "Cache-Control": /\.(?:jpg|mp3)$/.test(file) ? "public, max-age=3600" : "no-cache",
        "Content-Security-Policy": "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        "Permissions-Policy": "microphone=(self)"
      });
      response.end(body);
    } catch {
      send(404, {});
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT || 8000);
  const host = process.env.HOST || "127.0.0.1";
  createPracticeServer({provider: configureProvider()}).listen(port, host, () => {
    console.log("CarePractice is ready at http://" + host + ":" + port);
  });
}

