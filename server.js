import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const distRoot = path.resolve(process.env.DIST_DIR || path.join(root, "dist"));
const port = Number(process.env.HTTP_PORT || 3000);
const requestTimeout = Number(process.env.REQUEST_TIMEOUT_MS || 60_000);
const upstreamValue = process.env.AUTH_UPSTREAM_URL?.trim();

if (!upstreamValue) {
  console.error("ERROR: AUTH_UPSTREAM_URL is required.");
  process.exit(1);
}

let authUpstream;
try {
  authUpstream = new URL(upstreamValue);
} catch {
  console.error("ERROR: AUTH_UPSTREAM_URL is invalid.");
  process.exit(1);
}

if (authUpstream.protocol !== "http:" && authUpstream.protocol !== "https:") {
  console.error("ERROR: AUTH_UPSTREAM_URL must use http or https.");
  process.exit(1);
}

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function sendJson(response, status, body) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
  });
  response.end(payload);
}

function upstreamPath(requestUrl) {
  const base = authUpstream.pathname.replace(/\/$/, "");
  return `${base}${requestUrl.startsWith("/") ? requestUrl : `/${requestUrl}`}`;
}

function proxyAuth(request, response) {
  const transport = authUpstream.protocol === "https:" ? https : http;
  const headers = {
    ...request.headers,
    host: authUpstream.host,
    "x-forwarded-host": request.headers.host || "",
    "x-forwarded-proto": request.headers["x-forwarded-proto"] || "http",
  };
  delete headers.connection;

  const proxy = transport.request(
    {
      protocol: authUpstream.protocol,
      hostname: authUpstream.hostname,
      port: authUpstream.port || undefined,
      method: request.method,
      path: upstreamPath(request.url || "/"),
      headers,
      timeout: requestTimeout,
    },
    (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode || 502, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    },
  );

  proxy.on("timeout", () => proxy.destroy(new Error("auth upstream timeout")));
  proxy.on("error", (error) => {
    console.error(`Auth proxy error: ${error.message}`);
    if (!response.headersSent) {
      sendJson(response, 502, { error: "Auth service is unavailable" });
    } else {
      response.destroy();
    }
  });
  request.pipe(proxy);
}

function safeFilePath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const candidate = path.resolve(distRoot, decoded.replace(/^\/+/, ""));
  if (candidate !== distRoot && !candidate.startsWith(`${distRoot}${path.sep}`)) return null;
  return candidate;
}

function serveFile(request, response, filePath) {
  fs.stat(filePath, (error, stats) => {
    if (error || !stats.isFile()) {
      if (path.extname(filePath)) {
        response.writeHead(404);
        response.end("Not found");
        return;
      }
      serveFile(request, response, path.join(distRoot, "index.html"));
      return;
    }

    const headers = {
      "content-type": mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "content-length": stats.size,
      "cache-control": filePath.includes(`${path.sep}assets${path.sep}`)
        ? "public, max-age=31536000, immutable"
        : "no-cache",
      "x-content-type-options": "nosniff",
    };
    response.writeHead(200, headers);
    if (request.method === "HEAD") response.end();
    else fs.createReadStream(filePath).pipe(response);
  });
}

const server = http.createServer((request, response) => {
  const requestUrl = new URL(request.url || "/", "http://localhost");
  const pathname = requestUrl.pathname;

  if (pathname === "/__health") {
    sendJson(response, 200, { ok: true });
    return;
  }

  if (pathname === "/login" || pathname === "/auth" || pathname.startsWith("/auth/")) {
    proxyAuth(request, response);
    return;
  }

  if (pathname === "/__portal/catalog") {
    sendJson(response, 501, {
      message: "Изменение исходного каталога доступно только в режиме разработки.",
    });
    return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { allow: "GET, HEAD" });
    response.end("Method not allowed");
    return;
  }

  const filePath = safeFilePath(pathname);
  if (!filePath) {
    response.writeHead(400);
    response.end("Bad request");
    return;
  }
  serveFile(request, response, filePath);
});

server.requestTimeout = requestTimeout;
server.listen(port, "0.0.0.0", () => {
  console.log(`new_dBase frontend listening on :${port}`);
  console.log(`Auth upstream: ${authUpstream.origin}${authUpstream.pathname}`);
});
