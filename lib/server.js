/**
 * HTTP අධ්‍යයනය (routing) හා ආරක්ෂාව.
 * ලොග් වීමක් (sign-in) අවශ්‍ය නැත — සියලු පිටු පොදු ය.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AiError, resolveAiConfig } from "./ai.js";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy":
    "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
};

/** සරල in-memory rate limiter (IP එකකට නිශ්චිත කාලයකට ඉල්ලීම්) */
export function createRateLimiter({ windowMs, max }) {
  const hits = new Map();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, list] of hits) {
      const keep = list.filter((t) => now - t < windowMs);
      if (keep.length) hits.set(key, keep);
      else hits.delete(key);
    }
  }, windowMs);
  sweep.unref?.();
  return function check(key) {
    const now = Date.now();
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      hits.set(key, list);
      return { ok: false, retryAfter: Math.max(1, Math.ceil((windowMs - (now - list[0])) / 1000)) };
    }
    list.push(now);
    hits.set(key, list);
    return { ok: true };
  };
}

export function createApp({ env = process.env, askDharma, logger = console } = {}) {
  const aiConfig = resolveAiConfig(env);
  const maxLen = Math.min(4000, Math.max(50, Number(env.MAX_QUESTION_LENGTH) || 1200));
  const rateMax = Math.max(1, Number(env.RATE_MAX) || 15);
  const limiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: rateMax });

  function clientIp(req) {
    if (env.TRUST_PROXY === "1") {
      const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
      if (fwd) return fwd;
    }
    return req.socket?.remoteAddress || "unknown";
  }

  function send(res, status, body, headers = {}) {
    res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
    if (body === null || body === undefined || res.req?.method === "HEAD") res.end();
    else res.end(body);
  }

  /** සේවාදායකයේ සත්‍යතාව පරීක්ෂාව (deploy වීමෙන් පසු /api/health සමඟ බලන්න) */
  function health() {
    return {
      ok: true,
      ai: aiConfig.provider ? "ready" : "unconfigured",
      provider: aiConfig.provider || null,
      model: aiConfig.model || null,
      runtime: env.VERCEL === "1" ? "vercel" : "node",
    };
  }

  function json(res, status, obj, headers = {}) {
    send(res, status, JSON.stringify(obj), { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  }

  function readBody(req, limit = 16 * 1024) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > limit) {
          reject(Object.assign(new Error("payload-too-large"), { code: "TOO_LARGE" }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      req.on("error", reject);
    });
  }

  async function handleAsk(req, res) {
    const gate = limiter(clientIp(req));
    if (!gate.ok) {
      return json(
        res,
        429,
        { error: "ඉල්ලීම් ගණන ඉක්මවා ඇත. කරුණාකර මිනිත්තු කිහිපයකින් නැවත උත්සාහ කරන්න.", code: "rate_limited" },
        { "Retry-After": String(gate.retryAfter) }
      );
    }
    if (!aiConfig.provider) {
      return json(res, 503, {
        error: "ධර්ම පිළිතුරු සේවාව තවමත් සකසා නැත. කරුණාකර පසුව නැවත උත්සාහ කරන්න.",
        code: "not_configured",
      });
    }

    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch (err) {
      if (err?.code === "TOO_LARGE") return json(res, 413, { error: "ප්‍රශ්නය ඉතා දිගු ය.", code: "too_long" });
      return json(res, 400, { error: "ඉල්ලීම වලංගු නොවේ.", code: "bad_request" });
    }

    const question = typeof payload?.question === "string" ? payload.question.trim() : "";
    if (!question) return json(res, 400, { error: "කරුණාකර ඔබේ ප්‍රශ්නය ඇතුළත් කරන්න.", code: "empty" });
    if (question.length < 3) return json(res, 400, { error: "ප්‍රශ්නය තව ටිකක් විස්තර කරන්න.", code: "too_short" });
    if (question.length > maxLen) return json(res, 400, { error: "ප්‍රශ්නය අක්ෂර " + maxLen + "කට සීමා විය යුතුය.", code: "too_long" });
    if (question.includes("\u0000")) return json(res, 400, { error: "ඉල්ලීම වලංගු නොවේ.", code: "bad_request" });

    const started = Date.now();
    try {
      const answer = await askDharma(question, aiConfig);
      logger.log?.("[ask] inScope=" + answer.inScope + " " + (Date.now() - started) + "ms");
      return json(res, 200, { ok: true, answer, meta: { provider: aiConfig.provider, elapsedMs: Date.now() - started } });
    } catch (err) {
      if (err instanceof AiError) {
        logger.warn?.(
          "[ask] " +
            (err.code || "ai_error") +
            " status=" +
            err.status +
            (err.attempts?.length ? " attempts=" + err.attempts.join(",") : "") +
            " · " +
            (err.detail || err.message)
        );
        const status = [422, 429, 503, 504].includes(err.status) ? err.status : 502;
        const message =
          err.public || err.status === 504
            ? err.message
            : status === 429
              ? "AI සේවාව දැනට කාර්යබහුලය. මොහොතකින් නැවත උත්සාහ කරන්න."
              : status === 503
                ? "AI සේවාව සකසා නොමැත හෝ යතුර පිළිගැනීමට නොහැකි විය. කරුණාකර පසුව නැවත උත්සාහ කරන්න."
                : "පිළිතුරක් සකසමින් සිටියදී දෝෂයක් ඇති විය. කරුණාකර නැවත උත්සාහ කරන්න.";
        return json(res, status, { error: message, code: err.code || "ai_error" });
      }
      logger.error?.("[ask] unexpected", err);
      return json(res, 500, { error: "සේවාදායකයේ දෝෂයක් ඇති විය. නැවත උත්සාහ කරන්න.", code: "server_error" });
    }
  }

  function serveStatic(req, res, pathname) {
    const head = req.method === "HEAD";
    const deliver = (file) => {
      const isAsset = /^\/(assets|images|css|js)\//.test(pathname);
      let buf = null;
      if (!head) {
        try {
          buf = fs.readFileSync(file);
        } catch {
          return send(res, 404, "Not found");
        }
      }
      send(res, 200, buf, {
        "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
        "Cache-Control": isAsset ? "public, max-age=604800" : "no-cache",
      });
    };
    const filePath = path.resolve(PUBLIC_DIR, pathname === "/" ? "index.html" : decodeURIComponent(pathname).replace(/^\/+/, ""));
    if (!filePath.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, "Forbidden");
    fs.stat(filePath, (err, stat) => {
      if (!err && stat.isFile()) return deliver(filePath);
      if (!path.extname(filePath)) return deliver(path.join(PUBLIC_DIR, "index.html"));
      return send(res, 404, "Not found");
    });
  }

  return async function handler(req, res) {
    try {
      const url = new URL(req.url, "http://localhost");
      const method = req.method || "GET";
      if (url.pathname === "/api/ask") {
        if (method !== "POST") return json(res, 405, { error: "Method not allowed" }, { Allow: "POST" });
        return await handleAsk(req, res);
      }
      if (url.pathname === "/api/health") return json(res, 200, health());
      if (method !== "GET" && method !== "HEAD") return send(res, 405, "Method not allowed");
      if (url.pathname.includes("..")) return send(res, 400, "Bad request");
      return serveStatic(req, res, url.pathname);
    } catch (err) {
      logger.error?.("server error", err);
      if (!res.headersSent) send(res, 500, "Internal server error");
      else res.end();
    }
  };
}
