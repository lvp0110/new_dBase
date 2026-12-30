import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const distRoot = path.resolve(process.env.DIST_DIR || path.join(root, "dist"));
const dataDir = path.resolve(process.env.PORTAL_DATA_DIR || path.join(root, "data"));
const seedFile = path.resolve(process.env.CATALOG_SEED_FILE || path.join(root, "catalog.seed.json"));
const port = Number(process.env.HTTP_PORT || 3000);
const requestTimeout = Number(process.env.REQUEST_TIMEOUT_MS || 60_000);
const upstreamValue = process.env.AUTH_UPSTREAM_URL?.trim();
const BUILTIN_IDS = new Set(["sound-calc", "acoustic-calc", "vibro-compare", "co-worker"]);
const ACCESS_KEYS = ["acoustic", "hr", "sales", "others"];
const LOGO_EXTENSIONS = ["png", "jpg", "webp", "gif", "svg"];
const ID_PATTERN = /^[A-Za-z0-9-]{1,80}$/;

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
    "cache-control": "no-cache",
  });
  response.end(payload);
}

function upstreamPath(requestUrl) {
  const base = authUpstream.pathname.replace(/\/$/, "");
  return `${base}${requestUrl.startsWith("/") ? requestUrl : `/${requestUrl}`}`;
}

function rewriteAuthCookies(headers) {
  const cookies = headers["set-cookie"];
  if (!cookies) return headers;
  const next = { ...headers };
  next["set-cookie"] = cookies.map((cookie) =>
    cookie.replace(/;\s*Domain=[^;]*/gi, ""),
  );
  return next;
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
  delete headers.origin;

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
      response.writeHead(
        upstreamResponse.statusCode || 502,
        rewriteAuthCookies(upstreamResponse.headers),
      );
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

function catalogFile() {
  return path.join(dataDir, "catalog.json");
}

function logosDir() {
  return path.join(dataDir, "app-logos");
}

function isCatalogAccess(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return ACCESS_KEYS.every((key) => typeof value[key] === "boolean");
}

function isCatalogApp(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.url === "string" &&
    isCatalogAccess(value.access)
  );
}

function isCatalogDocument(value) {
  return (
    value != null &&
    typeof value === "object" &&
    value.version === 1 &&
    Array.isArray(value.apps) &&
    value.apps.every(isCatalogApp)
  );
}

function readSeedCatalog() {
  const parsed = JSON.parse(fs.readFileSync(seedFile, "utf8"));
  if (!isCatalogDocument(parsed)) throw new Error("Некорректный стартовый каталог.");
  return parsed;
}

function writeCatalog(catalog) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = catalogFile();
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(catalog, null, 2)}\n`);
  fs.renameSync(temp, file);
}

function ensureCatalog() {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(logosDir(), { recursive: true });
  const file = catalogFile();
  if (!fs.existsSync(file)) {
    const seeded = readSeedCatalog();
    writeCatalog(seeded);
    return seeded;
  }
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!isCatalogDocument(parsed)) throw new Error("Некорректный каталог.");
  return parsed;
}

function isCatalogAppId(value) {
  return ID_PATTERN.test(value);
}

function isCatalogUrl(value) {
  if (value === "about:blank") return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function readCookie(header, name) {
  const prefix = `${name}=`;
  for (const part of header ? header.split("; ") : []) {
    if (part.startsWith(prefix)) return decodeURIComponent(part.slice(prefix.length));
  }
  return "";
}

function asRecord(value) {
  return value != null && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function isAdminPayload(payload) {
  const record = asRecord(payload);
  if (!record) return false;
  const data = asRecord(record.data) ?? record;
  const user = asRecord(data.user) ?? data;
  const raw = user.role_type ?? user.role ?? user.roleType ?? "";
  const role = asRecord(raw) ? String(raw.type ?? raw.name ?? raw.role_type ?? "") : String(raw);
  const normalized = role.toLowerCase().trim();
  return normalized === "admin" || normalized === "administrator" || normalized === "администратор";
}

async function requireAdmin(request) {
  const csrfCookie = readCookie(request.headers.cookie, "csrf_token");
  const csrfHeader = String(request.headers["x-csrf-token"] || "");
  if (!csrfCookie || csrfCookie !== csrfHeader) {
    return { ok: false, status: 403, message: "Нужен CSRF-токен администратора." };
  }
  try {
    const response = await fetch(new URL("/auth/session", authUpstream), {
      headers: {
        accept: "application/json",
        cookie: request.headers.cookie || "",
      },
    });
    if (!response.ok) {
      return { ok: false, status: 401, message: "Нужна сессия администратора." };
    }
    const payload = await response.json();
    if (!isAdminPayload(payload)) {
      return { ok: false, status: 403, message: "Недостаточно прав для изменения каталога." };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 503, message: "Сервис авторизации недоступен." };
  }
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      size += buffer.length;
      if (size > 3_000_000) {
        reject(new Error("body too large"));
        request.destroy();
        return;
      }
      chunks.push(buffer);
    });
    request.on("end", () => {
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
          reject(new Error("invalid json"));
          return;
        }
        resolve(parsed);
      } catch (error) {
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

function imageExtension(bytes) {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return "gif";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  const sample = bytes.subarray(0, Math.min(bytes.length, 400)).toString("utf8").trimStart().toLowerCase();
  const looksSvg = sample.startsWith("<svg") || (sample.startsWith("<?xml") && sample.includes("<svg"));
  if (!looksSvg) return null;
  const text = bytes.toString("utf8").toLowerCase();
  if (text.includes("<script") || text.includes("javascript:")) return null;
  return "svg";
}

function readLogo(value) {
  if (value == null) return undefined;
  if (typeof value !== "object" || Array.isArray(value) || typeof value.data !== "string" || !value.data.trim()) {
    return { ok: false, message: "Некорректный логотип." };
  }
  let bytes;
  try {
    bytes = Buffer.from(value.data, "base64");
  } catch {
    return { ok: false, message: "Некорректный логотип." };
  }
  if (!bytes.length || bytes.length > 1_500_000) {
    return { ok: false, message: "Логотип должен быть меньше 1,5 МБ." };
  }
  const extension = imageExtension(bytes);
  if (!extension) {
    return { ok: false, message: "Нужен логотип в формате PNG, JPEG, WEBP, GIF или SVG." };
  }
  return { ok: true, bytes, extension };
}

function removeStoredLogos(id) {
  const directory = logosDir();
  for (const extension of LOGO_EXTENSIONS) {
    const file = path.join(directory, `${id}.${extension}`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
}

function writeStoredLogo(id, bytes, extension) {
  fs.mkdirSync(logosDir(), { recursive: true });
  removeStoredLogos(id);
  const logoPath = `app-logos/${id}.${extension}`;
  fs.writeFileSync(path.join(dataDir, logoPath), bytes);
  return logoPath;
}

function upsertCatalogEntry(input) {
  const catalog = ensureCatalog();
  const current = catalog.apps.find((app) => app.id === input.id);
  const next = {
    id: input.id,
    title: input.title,
    url: input.url,
    logo: input.logo ?? current?.logo,
    custom: input.custom ?? current?.custom ?? (BUILTIN_IDS.has(input.id) ? undefined : true),
    access: input.access ?? current?.access ?? {
      acoustic: false,
      hr: false,
      sales: false,
      others: false,
    },
  };
  if (!next.logo) delete next.logo;
  if (!next.custom) delete next.custom;
  if (current) catalog.apps = catalog.apps.map((app) => (app.id === input.id ? next : app));
  else catalog.apps.push(next);
  writeCatalog(catalog);
  return next;
}

function removeCatalogEntry(id) {
  const catalog = ensureCatalog();
  const current = catalog.apps.find((app) => app.id === id);
  if (!current?.custom) return false;
  catalog.apps = catalog.apps.filter((app) => app.id !== id);
  writeCatalog(catalog);
  removeStoredLogos(id);
  return true;
}

function serveLogo(request, response, pathname) {
  const name = path.basename(pathname);
  if (!/^[A-Za-z0-9._-]+$/.test(name)) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }
  const stored = path.join(logosDir(), name);
  const built = path.join(distRoot, "app-logos", name);
  const file = fs.existsSync(stored) ? stored : built;
  serveFile(request, response, file);
}

async function handleCatalog(request, response) {
  if (request.method === "GET" || request.method === "HEAD") {
    const catalog = ensureCatalog();
    if (request.method === "HEAD") {
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-cache",
      });
      response.end();
      return;
    }
    sendJson(response, 200, catalog);
    return;
  }
  if (request.method !== "POST" && request.method !== "DELETE") {
    sendJson(response, 405, { message: "Метод не поддерживается." });
    return;
  }
  const admin = await requireAdmin(request);
  if (!admin.ok) {
    sendJson(response, admin.status, { message: admin.message });
    return;
  }
  const body = await readJson(request);
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!isCatalogAppId(id)) {
    sendJson(response, 400, { message: "Некорректный идентификатор приложения." });
    return;
  }
  if (request.method === "DELETE") {
    if (!removeCatalogEntry(id)) {
      sendJson(response, 400, { message: "Это приложение нельзя удалить." });
      return;
    }
    sendJson(response, 200, { ok: true });
    return;
  }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const address = typeof body.url === "string" ? body.url.trim() : "";
  if (!title || title.length > 200) {
    sendJson(response, 400, { message: "Введите название." });
    return;
  }
  if (!isCatalogUrl(address)) {
    sendJson(response, 400, { message: "Введите адрес, который начинается с http:// или https://." });
    return;
  }
  if (body.access != null && !isCatalogAccess(body.access)) {
    sendJson(response, 400, { message: "Некорректные права доступа." });
    return;
  }
  const logo = readLogo(body.logo);
  if (logo && !logo.ok) {
    sendJson(response, 400, { message: logo.message });
    return;
  }
  const logoPath = logo?.ok ? writeStoredLogo(id, logo.bytes, logo.extension) : undefined;
  const saved = upsertCatalogEntry({
    id,
    title,
    url: address,
    logo: logoPath,
    custom: body.custom === true ? true : undefined,
    access: body.access ?? undefined,
  });
  sendJson(response, 200, { ok: true, logo: saved.logo, app: saved });
}

async function handle(request, response) {
  const requestUrl = new URL(request.url || "/", "http://localhost");
  const pathname = requestUrl.pathname;

  try {
    if (pathname === "/__health") {
      sendJson(response, 200, { ok: true });
      return;
    }

    if (pathname === "/login" || pathname === "/auth" || pathname.startsWith("/auth/")) {
      proxyAuth(request, response);
      return;
    }

    if (pathname === "/__portal/catalog") {
      await handleCatalog(request, response);
      return;
    }

    if (pathname.startsWith("/app-logos/")) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405, { allow: "GET, HEAD" });
        response.end("Method not allowed");
        return;
      }
      serveLogo(request, response, pathname);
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
  } catch (error) {
    console.error(error);
    if (!response.headersSent) sendJson(response, 500, { message: "Не удалось обработать запрос портала." });
    else response.destroy();
  }
}

try {
  ensureCatalog();
} catch (error) {
  console.error(`Catalog init failed: ${error instanceof Error ? error.message : error}`);
}

const server = http.createServer((request, response) => {
  void handle(request, response);
});

server.requestTimeout = requestTimeout;
server.listen(port, "0.0.0.0", () => {
  console.log(`new_dBase frontend listening on :${port}`);
  console.log(`Auth upstream: ${authUpstream.origin}${authUpstream.pathname}`);
  console.log(`Catalog data: ${dataDir}`);
});
