import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isCatalogAppId, isCatalogUrl } from "./catalog-file.ts";
import {
  ensureCatalog,
  isCatalogAccess,
  logosDir,
  removeCatalogEntry,
  upsertCatalogEntry,
  writeStoredLogo,
  type CatalogAccess,
} from "./catalog-store.ts";
import { imageExtension } from "../src/lib/logo.ts";

const root = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(root, "..");
const port = Number(process.env.PORT) || 4173;
const distDir = process.env.DIST_DIR || path.join(projectRoot, "dist");
const dataDir = process.env.PORTAL_DATA_DIR || path.join(projectRoot, "data");
const authTarget =
  process.env.UPSTREAM_TARGET ||
  process.env.AUTH_PROXY_TARGET ||
  process.env.UPSTREAM_URL ||
  process.env.AUTH_SERVICE_URL ||
  "http://localhost:3005";

ensureCatalog(dataDir);

const server = http.createServer((req, res) => {
  void handle(req, res);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[portal] http://127.0.0.1:${port} dist=${distDir} data=${dataDir} auth=${authTarget}`);
});

async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const url = req.url?.split("?")[0] || "/";
  try {
    if (url === "/health" || url === "/__front_health") {
      sendJson(res, 200, { ok: true });
      return;
    }
    if (url === "/__portal/catalog") {
      await handleCatalog(req, res);
      return;
    }
    if (url.startsWith("/app-logos/")) {
      serveLogo(url, res);
      return;
    }
    if (url === "/login" || url === "/auth" || url.startsWith("/auth/")) {
      proxyAuth(req, res);
      return;
    }
    serveStatic(url, res);
  } catch {
    sendJson(res, 500, { message: "Не удалось обработать запрос портала." });
  }
}

async function handleCatalog(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  if (req.method === "GET") {
    sendJson(res, 200, ensureCatalog(dataDir));
    return;
  }
  if (req.method !== "POST" && req.method !== "DELETE") {
    sendJson(res, 405, { message: "Метод не поддерживается." });
    return;
  }
  const admin = await requireAdmin(req);
  if (!admin.ok) {
    sendJson(res, admin.status, { message: admin.message });
    return;
  }
  const body = await readJson(req);
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!isCatalogAppId(id)) {
    sendJson(res, 400, { message: "Некорректный идентификатор приложения." });
    return;
  }
  if (req.method === "DELETE") {
    if (!removeCatalogEntry(dataDir, id)) {
      sendJson(res, 400, { message: "Это приложение нельзя удалить." });
      return;
    }
    sendJson(res, 200, { ok: true });
    return;
  }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const address = typeof body.url === "string" ? body.url.trim() : "";
  if (!title || title.length > 200) {
    sendJson(res, 400, { message: "Введите название." });
    return;
  }
  if (!isCatalogUrl(address)) {
    sendJson(res, 400, { message: "Введите адрес, который начинается с http:// или https://." });
    return;
  }
  const access = readAccess(body.access);
  if (body.access != null && !access) {
    sendJson(res, 400, { message: "Некорректные права доступа." });
    return;
  }
  const logo = readLogo(body.logo, id);
  if (logo && !logo.ok) {
    sendJson(res, 400, { message: logo.message });
    return;
  }
  const logoPath = logo?.ok ? writeStoredLogo(dataDir, id, logo.bytes, logo.extension) : undefined;
  const saved = upsertCatalogEntry(dataDir, {
    id,
    title,
    url: address,
    logo: logoPath,
    custom: body.custom === true ? true : undefined,
    access: access ?? undefined,
  });
  sendJson(res, 200, { ok: true, logo: saved.logo, app: saved });
}

async function requireAdmin(
  req: http.IncomingMessage,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const csrfCookie = readCookie(req.headers.cookie, "csrf_token");
  const csrfHeader = String(req.headers["x-csrf-token"] || "");
  if (!csrfCookie || csrfCookie !== csrfHeader) {
    return { ok: false, status: 403, message: "Нужен CSRF-токен администратора." };
  }
  try {
    const response = await fetch(new URL("/auth/session", authTarget), {
      headers: {
        accept: "application/json",
        cookie: req.headers.cookie || "",
      },
    });
    if (!response.ok) {
      return { ok: false, status: 401, message: "Нужна сессия администратора." };
    }
    const payload: unknown = await response.json();
    if (!isAdminPayload(payload)) {
      return { ok: false, status: 403, message: "Недостаточно прав для изменения каталога." };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 503, message: "Сервис авторизации недоступен." };
  }
}

function isAdminPayload(payload: unknown): boolean {
  const record = asRecord(payload);
  if (!record) return false;
  const data = asRecord(record.data) ?? record;
  const user = asRecord(data.user) ?? data;
  const raw = user.role_type ?? user.role ?? user.roleType ?? "";
  const role = asRecord(raw)
    ? String(raw.type ?? raw.name ?? raw.role_type ?? "")
    : String(raw);
  const normalized = role.toLowerCase().trim();
  return normalized === "admin" || normalized === "administrator" || normalized === "администратор";
}

function rewriteAuthCookies(headers: http.IncomingHttpHeaders): http.IncomingHttpHeaders {
  const cookies = headers["set-cookie"];
  if (!cookies) return headers;
  return {
    ...headers,
    "set-cookie": cookies.map((cookie) => cookie.replace(/;\s*Domain=[^;]*/gi, "")),
  };
}

function proxyAuth(req: http.IncomingMessage, res: http.ServerResponse): void {
  const target = new URL(req.url || "/", authTarget);
  const client = target.protocol === "https:" ? https : http;
  const headers = { ...req.headers, host: target.host };
  delete headers.origin;
  const upstream = client.request(
    target,
    { method: req.method, headers },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, rewriteAuthCookies(proxyRes.headers));
      proxyRes.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) sendJson(res, 502, { message: "Сервис авторизации недоступен." });
    else res.end();
  });
  req.pipe(upstream);
}

function serveLogo(url: string, res: http.ServerResponse): void {
  const name = path.basename(url);
  if (!/^[A-Za-z0-9._-]+$/.test(name)) {
    sendText(res, 404, "Not found");
    return;
  }
  const stored = path.join(logosDir(dataDir), name);
  const built = path.join(distDir, "app-logos", name);
  const file = fs.existsSync(stored) ? stored : built;
  if (!fs.existsSync(file)) {
    sendText(res, 404, "Not found");
    return;
  }
  sendFile(res, file, logoType(name));
}

function serveStatic(url: string, res: http.ServerResponse): void {
  const relative = url === "/" ? "index.html" : decodeURIComponent(url.replace(/^\//, ""));
  const file = path.resolve(distDir, relative);
  if (!file.startsWith(path.resolve(distDir))) {
    sendText(res, 404, "Not found");
    return;
  }
  if (fs.existsSync(file) && fs.statSync(file).isFile()) {
    sendFile(res, file, contentType(file), file.endsWith("index.html") ? "no-cache" : "public, max-age=31536000, immutable");
    return;
  }
  const index = path.join(distDir, "index.html");
  if (fs.existsSync(index)) {
    sendFile(res, index, "text/html; charset=utf-8", "no-cache");
    return;
  }
  sendText(res, 404, "Not found");
}

function readAccess(value: unknown): CatalogAccess | null {
  return isCatalogAccess(value) ? value : null;
}

function readLogo(
  value: unknown,
  id: string,
):
  | { ok: true; bytes: Buffer; extension: NonNullable<ReturnType<typeof imageExtension>> }
  | { ok: false; message: string }
  | undefined {
  if (value == null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, message: "Некорректный логотип." };
  }
  const record = value as { data?: unknown };
  if (typeof record.data !== "string" || !record.data.trim()) {
    return { ok: false, message: "Некорректный логотип." };
  }
  let bytes: Buffer;
  try {
    bytes = Buffer.from(record.data, "base64");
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
  void id;
  return { ok: true, bytes, extension };
}

function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer | string) => {
      const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      size += buffer.length;
      if (size > 3_000_000) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(buffer);
    });
    req.on("end", () => {
      try {
        const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
          reject(new Error("invalid json"));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function readCookie(header: string | undefined, name: string): string {
  const prefix = `${name}=`;
  for (const part of header ? header.split("; ") : []) {
    if (part.startsWith(prefix)) return decodeURIComponent(part.slice(prefix.length));
  }
  return "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function sendJson(res: http.ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-cache");
  res.end(JSON.stringify(body));
}

function sendText(res: http.ServerResponse, status: number, body: string): void {
  res.statusCode = status;
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.end(body);
}

function sendFile(
  res: http.ServerResponse,
  file: string,
  type: string,
  cache = "no-cache",
): void {
  res.statusCode = 200;
  res.setHeader("content-type", type);
  res.setHeader("cache-control", cache);
  fs.createReadStream(file).pipe(res);
}

function logoType(name: string): string {
  if (name.endsWith(".svg")) return "image/svg+xml";
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (name.endsWith(".webp")) return "image/webp";
  if (name.endsWith(".gif")) return "image/gif";
  return "application/octet-stream";
}

function contentType(file: string): string {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".svg")) return "image/svg+xml";
  if (file.endsWith(".json")) return "application/json; charset=utf-8";
  if (file.endsWith(".png")) return "image/png";
  if (file.endsWith(".jpg") || file.endsWith(".jpeg")) return "image/jpeg";
  if (file.endsWith(".woff2")) return "font/woff2";
  if (file.endsWith(".woff")) return "font/woff";
  return "application/octet-stream";
}
