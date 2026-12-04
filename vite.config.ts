import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import net from "node:net";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import {
  isCatalogAppId,
  isCatalogUrl,
  removeCatalogApp,
  upsertCatalogApp,
} from "./server/catalog-file.ts";
import { imageExtension, logoExtensions, logoProjectPath } from "./src/lib/logo.ts";

type ListenServer = {
  address: () => net.AddressInfo | string | null;
  once: (event: "listening", listener: () => void) => void;
  on: (event: "close", listener: () => void) => void;
};

/** `localhost` в Node часто остаётся только на ::1, и 127.0.0.1 не открывается. */
function listenOnBothLocalhosts(): Plugin {
  const attach = (httpServer: ListenServer | null) => {
    if (!httpServer) return;
    const bridge = net.createServer((incoming) => {
      const address = httpServer.address();
      if (!address || typeof address === "string") {
        incoming.destroy();
        return;
      }
      const target = net.connect({ port: address.port, host: address.address });
      incoming.pipe(target);
      target.pipe(incoming);
      incoming.on("error", () => target.destroy());
      target.on("error", () => incoming.destroy());
    });
    httpServer.once("listening", () => {
      const address = httpServer.address();
      if (!address || typeof address === "string") return;
      const other = address.address === "127.0.0.1" ? "::1" : "127.0.0.1";
      bridge.listen(address.port, other);
    });
    httpServer.on("close", () => {
      bridge.close();
    });
  };

  return {
    name: "listen-on-both-localhosts",
    configureServer(server) {
      attach(server.httpServer);
    },
    configurePreviewServer(server) {
      attach(server.httpServer);
    },
  };
}

function catalogWriter(): Plugin {
  return {
    name: "catalog-writer",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split("?")[0];
        if (url !== "/__portal/catalog") {
          next();
          return;
        }
        if (req.method !== "POST" && req.method !== "DELETE") {
          sendJson(res, 405, { message: "Метод не поддерживается." });
          return;
        }
        void handleCatalogRequest(req, res, server.config.root);
      });
    },
  };
}

async function handleCatalogRequest(
  req: IncomingMessage,
  res: ServerResponse,
  root: string,
): Promise<void> {
  try {
    const body = await readJson(req);
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!isCatalogAppId(id)) {
      sendJson(res, 400, { message: "Некорректный идентификатор приложения." });
      return;
    }
    const file = path.join(root, "src/config/catalog.ts");
    const source = fs.readFileSync(file, "utf8");
    if (req.method === "DELETE") {
      fs.writeFileSync(file, removeCatalogApp(source, id));
      removeLogoFiles(root, id);
      sendJson(res, 200, { ok: true });
      return;
    }
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const url = typeof body.url === "string" ? body.url.trim() : "";
    if (!title || title.length > 200) {
      sendJson(res, 400, { message: "Введите название." });
      return;
    }
    if (!isCatalogUrl(url)) {
      sendJson(res, 400, {
        message: "Введите адрес, который начинается с http:// или https://.",
      });
      return;
    }
    const logo = readLogo(body.logo, id);
    if (logo && !logo.ok) {
      sendJson(res, 400, { message: logo.message });
      return;
    }
    if (logo?.ok) writeLogo(root, id, logo.bytes, logo.path);
    fs.writeFileSync(
      file,
      upsertCatalogApp(source, { id, title, url, logo: logo?.ok ? logo.path : undefined }),
    );
    sendJson(res, 200, { ok: true, logo: logo?.ok ? logo.path : undefined });
  } catch {
    sendJson(res, 500, { message: "Не удалось записать каталог проекта." });
  }
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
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

function sendJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

function readLogo(
  value: unknown,
  id: string,
): { ok: true; bytes: Buffer; path: string } | { ok: false; message: string } | undefined {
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
  return { ok: true, bytes, path: logoProjectPath(id, extension) };
}

function writeLogo(root: string, id: string, bytes: Buffer, logoPath: string): void {
  const directory = path.join(root, "public", "app-logos");
  fs.mkdirSync(directory, { recursive: true });
  removeLogoFiles(root, id);
  fs.writeFileSync(path.join(root, "public", logoPath), bytes);
}

function removeLogoFiles(root: string, id: string): void {
  const directory = path.join(root, "public", "app-logos");
  for (const extension of logoExtensions()) {
    const file = path.join(directory, `${id}.${extension}`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
}

function siteBase(): string {
  const value = process.env.VITE_BASE_PATH;
  if (!value || value === "/") return "/";
  const withLeading = value.startsWith("/") ? value : `/${value}`;
  return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const authTarget =
    env.UPSTREAM_TARGET ||
    process.env.UPSTREAM_TARGET ||
    env.AUTH_PROXY_TARGET ||
    process.env.AUTH_PROXY_TARGET ||
    "http://localhost:3005";

  return {
    base: siteBase(),
    plugins: [react(), listenOnBothLocalhosts(), catalogWriter()],
    server: {
      host: "localhost",
      port: 4721,
      strictPort: true,
      proxy: {
        "/login": { target: authTarget, changeOrigin: true, secure: false },
        "/auth": { target: authTarget, changeOrigin: true, secure: false },
      },
    },
    preview: {
      host: "localhost",
      port: 4721,
      strictPort: true,
    },
  };
});
