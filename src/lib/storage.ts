import { logoProjectPath, type LogoExtension } from "./logo.ts";
import { SEED_APPS, type RoleId } from "../config/catalog.ts";

const STORAGE_KEY = "newdbase.v1";
/** Bump to clear saved iframe overrides once. Later edits stay. */
const CATALOG_URL_EPOCH = 2;

export type AppAccessKey = "acoustic" | "hr" | "sales" | "others";

export type AppAccess = Record<AppAccessKey, boolean>;

export type StoredApp = {
  id: string;
  title: string;
  url: string;
  defaultUrl: string;
  /** Project path under public/, for example app-logos/sound-calc.svg. */
  logo?: string;
  /** Created from the admin address page. Kept across catalog syncs. */
  custom?: boolean;
  /** Who can open the app besides the administrator. */
  access?: AppAccess;
};

type Database = {
  version: 1;
  apps: StoredApp[];
  catalogUrlEpoch?: number;
  remote?: boolean;
};

type AuthFailure = { ok: false; message: string };

/** Parsed once per tab. Writes replace it; another tab clears it. */
let memory: Database | null = null;

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) memory = null;
  });
}

function seedDatabase(): Database {
  return {
    version: 1,
    apps: SEED_APPS.map((app) => ({
      id: app.id,
      title: app.title,
      url: app.url,
      defaultUrl: app.url,
      logo: app.logo,
    })),
    catalogUrlEpoch: CATALOG_URL_EPOCH,
  };
}

function isDatabase(value: unknown): value is Database {
  if (!value || typeof value !== "object") return false;
  const record = value as Database;
  return record.version === 1 && Array.isArray(record.apps);
}

function syncCatalog(database: Database): boolean {
  let changed = false;
  const storedDatabase = database as Database & { roles?: unknown };
  if ("roles" in storedDatabase) {
    delete storedDatabase.roles;
    changed = true;
  }
  const resetUrls = database.catalogUrlEpoch !== CATALOG_URL_EPOCH;
  const seedIds = new Set(SEED_APPS.map((app) => app.id));
  const seenAppIds = new Set<string>();
  const kept = database.apps.filter((app) => {
    if (seenAppIds.has(app.id)) return false;
    if (!seedIds.has(app.id) && app.custom !== true) return false;
    seenAppIds.add(app.id);
    return true;
  });
  if (kept.length !== database.apps.length) {
    database.apps = kept;
    changed = true;
  }

  for (const seed of SEED_APPS) {
    const stored = database.apps.find((app) => app.id === seed.id);
    if (!stored) {
      database.apps.push({
        id: seed.id,
        title: seed.title,
        url: seed.url,
        defaultUrl: seed.url,
        logo: seed.logo,
      });
      changed = true;
      continue;
    }
    if (resetUrls) {
      if (stored.url !== seed.url || stored.defaultUrl !== seed.url) {
        stored.url = seed.url;
        stored.defaultUrl = seed.url;
        changed = true;
      }
    } else {
      const untouched = stored.url === stored.defaultUrl;
      if (stored.defaultUrl !== seed.url) {
        stored.defaultUrl = seed.url;
        if (untouched) stored.url = seed.url;
        changed = true;
      }
    }
    if ((stored.logo ?? "") !== (seed.logo ?? "")) {
      if (seed.logo) stored.logo = seed.logo;
      else delete stored.logo;
      changed = true;
    }
  }

  for (const app of database.apps) {
    if (stripLegacyAppFields(app)) changed = true;
    if (ensureAccess(app)) changed = true;
  }

  if (database.catalogUrlEpoch !== CATALOG_URL_EPOCH) {
    database.catalogUrlEpoch = CATALOG_URL_EPOCH;
    changed = true;
  }

  return changed;
}

const ACCESS_KEYS: AppAccessKey[] = ["acoustic", "hr", "sales", "others"];

function isAppAccess(value: unknown): value is AppAccess {
  if (!value || typeof value !== "object") return false;
  const record = value as AppAccess;
  return ACCESS_KEYS.every((key) => typeof record[key] === "boolean");
}

function defaultAccess(app: StoredApp): AppAccess {
  const seed = SEED_APPS.find((item) => item.id === app.id);
  if (app.custom || !seed) {
    return { acoustic: false, hr: false, sales: false, others: false };
  }
  const roles = new Set<string>(seed.roles);
  return {
    acoustic: roles.has("acoustic"),
    hr: roles.has("hr"),
    sales: roles.has("sales"),
    others: roles.size > 0,
  };
}

function ensureAccess(app: StoredApp): boolean {
  if (isAppAccess(app.access)) return false;
  app.access = defaultAccess(app);
  return true;
}

function allows(app: StoredApp, roleId: RoleId | null): boolean {
  const access = app.access ?? defaultAccess(app);
  if (roleId === "acoustic" || roleId === "hr" || roleId === "sales") {
    return access[roleId];
  }
  return access.others;
}

function stripLegacyAppFields(app: StoredApp): boolean {
  const legacy = app as StoredApp & {
    summary?: unknown;
    note?: unknown;
    folder?: unknown;
    urlKnown?: unknown;
  };
  let changed = false;
  for (const key of ["summary", "note", "folder", "urlKnown"] as const) {
    if (key in legacy) {
      delete legacy[key];
      changed = true;
    }
  }
  return changed;
}

function readDatabase(): Database {
  if (memory) return memory;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return persist(seedDatabase());
    const parsed: unknown = JSON.parse(raw);
    if (!isDatabase(parsed)) return persist(seedDatabase());
    if (!parsed.remote && syncCatalog(parsed)) writeDatabase(parsed);
    memory = parsed;
    return parsed;
  } catch {
    return memory ?? seedDatabase();
  }
}

function persist(database: Database): Database {
  writeDatabase(database);
  return database;
}

function writeDatabase(database: Database): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(database));
  memory = database;
}

export function ensureDatabase(): void {
  readDatabase();
}

function readCookie(name: string): string {
  const prefix = `${name}=`;
  for (const part of document.cookie ? document.cookie.split("; ") : []) {
    if (part.startsWith(prefix)) return decodeURIComponent(part.slice(prefix.length));
  }
  return "";
}

function catalogHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    accept: "application/json",
    "content-type": "application/json",
  };
  const csrf = readCookie("csrf_token");
  if (csrf) headers["X-CSRF-Token"] = csrf;
  return headers;
}

function isRemoteCatalog(value: unknown): value is { version: 1; apps: StoredApp[] } {
  if (!value || typeof value !== "object") return false;
  const record = value as { version?: unknown; apps?: unknown };
  return record.version === 1 && Array.isArray(record.apps);
}

function applyRemoteCatalog(apps: StoredApp[]): void {
  const database: Database = {
    version: 1,
    remote: true,
    catalogUrlEpoch: CATALOG_URL_EPOCH,
    apps: apps.map((app) => ({
      id: app.id,
      title: app.title,
      url: app.url,
      defaultUrl: app.url,
      logo: app.logo,
      custom: app.custom,
      access: app.access,
    })),
  };
  for (const app of database.apps) ensureAccess(app);
  writeDatabase(database);
}

export async function loadPortalCatalog(): Promise<void> {
  ensureDatabase();
  try {
    const response = await fetch("/__portal/catalog", {
      credentials: "include",
      headers: { accept: "application/json" },
    });
    if (!response.ok) return;
    const body: unknown = await response.json();
    if (!isRemoteCatalog(body)) return;
    applyRemoteCatalog(body.apps);
  } catch {
    // Dev Vite has no shared catalog API; keep the local seed.
  }
}

/** Admin sees every app. Other portal roles use their checkbox.
 *  Auth roles outside the catalog (user, manager, guest) use «Остальные». */
export function appsVisibleTo(roleId: RoleId | null): StoredApp[] {
  const apps = readDatabase().apps;
  if (roleId === "admin") return apps;
  return apps.filter((app) => allows(app, roleId));
}

export function setAppAccess(
  appId: string,
  key: AppAccessKey,
  enabled: boolean,
): void {
  const database = readDatabase();
  const app = database.apps.find((item) => item.id === appId);
  if (!app) return;
  const access = app.access ?? defaultAccess(app);
  if (access[key] === enabled) return;
  app.access = { ...access, [key]: enabled };
  writeDatabase(database);
}

export function listApps(): StoredApp[] {
  return readDatabase().apps;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function updateApp(
  appId: string,
  input: { title: string; url: string; logo?: string },
): { ok: true } | AuthFailure {
  const title = input.title.trim();
  const url = input.url.trim();
  if (!title) return { ok: false, message: "Введите название." };
  const database = readDatabase();
  const app = database.apps.find((item) => item.id === appId);
  if (!app) return { ok: false, message: "Приложение не найдено." };
  if (url !== app.url && !isHttpUrl(url)) {
    return {
      ok: false,
      message: "Введите адрес, который начинается с http:// или https://.",
    };
  }
  let changed = false;
  if (app.title !== title) {
    app.title = title;
    changed = true;
  }
  if (app.url !== url) {
    app.url = url;
    app.defaultUrl = url;
    changed = true;
  }
  if (input.logo && app.logo !== input.logo) {
    app.logo = input.logo;
    changed = true;
  }
  if (changed) writeDatabase(database);
  return { ok: true };
}

export async function saveAppInProject(
  appId: string,
  input: {
    title: string;
    url: string;
    logo?: { data: string; extension: LogoExtension };
  },
): Promise<{ ok: true } | AuthFailure> {
  const database = readDatabase();
  const app = database.apps.find((item) => item.id === appId);
  if (!app) return { ok: false, message: "Приложение не найдено." };
  const previous = {
    title: app.title,
    url: app.url,
    defaultUrl: app.defaultUrl,
    logo: app.logo,
  };
  const logo = input.logo ? logoProjectPath(appId, input.logo.extension) : undefined;
  const saved = updateApp(appId, {
    title: input.title,
    url: input.url,
    logo,
  });
  if (!saved.ok) return saved;
  try {
    const current = readDatabase().apps.find((item) => item.id === appId) ?? app;
    const response = await fetch("/__portal/catalog", {
      method: "POST",
      credentials: "include",
      headers: catalogHeaders(),
      body: JSON.stringify({
        id: appId,
        title: input.title.trim(),
        url: input.url.trim(),
        logo: input.logo,
        access: current.access,
        custom: current.custom === true,
      }),
    });
    if (!response.ok) {
      restoreApp(appId, previous);
      const message = await projectError(response);
      return { ok: false, message };
    }
    return { ok: true };
  } catch {
    restoreApp(appId, previous);
    return { ok: false, message: "Не удалось записать изменения в проект." };
  }
}

function restoreApp(
  appId: string,
  previous: {
    title: string;
    url: string;
    defaultUrl: string;
    logo?: string;
  },
): void {
  const database = readDatabase();
  const app = database.apps.find((item) => item.id === appId);
  if (!app) return;
  app.title = previous.title;
  app.url = previous.url;
  app.defaultUrl = previous.defaultUrl;
  if (previous.logo) app.logo = previous.logo;
  else delete app.logo;
  writeDatabase(database);
}

async function projectError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (
      body != null &&
      typeof body === "object" &&
      "message" in body &&
      typeof body.message === "string" &&
      body.message.trim()
    ) {
      return body.message;
    }
  } catch {
    // The response had no JSON message.
  }
  return "Не удалось записать изменения в проект.";
}

export function resetAppUrl(appId: string): void {
  const database = readDatabase();
  const app = database.apps.find((item) => item.id === appId);
  if (!app) return;
  const seed = SEED_APPS.find((item) => item.id === appId);
  const next = seed?.url ?? app.defaultUrl;
  const title = seed?.title ?? app.title;
  if (app.url === next && app.defaultUrl === next && app.title === title) return;
  app.url = next;
  app.defaultUrl = next;
  app.title = title;
  writeDatabase(database);
}

export function addApp(input: {
  title: string;
  url: string;
}): { ok: true; id: string } | AuthFailure {
  const title = input.title.trim();
  const url = input.url.trim();
  if (!title) return { ok: false, message: "Введите название." };
  if (!isHttpUrl(url)) {
    return {
      ok: false,
      message: "Введите адрес, который начинается с http:// или https://.",
    };
  }

  const database = readDatabase();
  const app: StoredApp = {
    id: crypto.randomUUID(),
    title,
    url,
    defaultUrl: url,
    custom: true,
    access: { acoustic: false, hr: false, sales: false, others: false },
  };
  database.apps.push(app);
  writeDatabase(database);
  return { ok: true, id: app.id };
}

export async function addAppInProject(input: {
  title: string;
  url: string;
}): Promise<{ ok: true } | AuthFailure> {
  const created = addApp(input);
  if (!created.ok) return created;
  const saved = await saveAppInProject(created.id, { title: input.title, url: input.url });
  if (!saved.ok) {
    removeApp(created.id);
    return saved;
  }
  return { ok: true };
}

export async function persistAppAccess(
  appId: string,
  key: AppAccessKey,
  enabled: boolean,
): Promise<{ ok: true } | AuthFailure> {
  const database = readDatabase();
  const app = database.apps.find((item) => item.id === appId);
  if (!app) return { ok: false, message: "Приложение не найдено." };
  const previous = app.access ? { ...app.access } : undefined;
  setAppAccess(appId, key, enabled);
  const current = readDatabase().apps.find((item) => item.id === appId);
  if (!current) return { ok: false, message: "Приложение не найдено." };
  const saved = await saveAppInProject(appId, { title: current.title, url: current.url });
  if (!saved.ok) {
    if (previous) {
      const latest = readDatabase();
      const target = latest.apps.find((item) => item.id === appId);
      if (target) {
        target.access = previous;
        writeDatabase(latest);
      }
    }
    return saved;
  }
  return { ok: true };
}

export async function removeAppFromProject(
  appId: string,
): Promise<{ ok: true } | AuthFailure> {
  const database = readDatabase();
  const app = database.apps.find((item) => item.id === appId);
  if (!app?.custom) return { ok: false, message: "Это приложение нельзя удалить." };
  const copy = { ...app, access: app.access ? { ...app.access } : undefined };
  removeApp(appId);
  try {
    const response = await fetch("/__portal/catalog", {
      method: "DELETE",
      credentials: "include",
      headers: catalogHeaders(),
      body: JSON.stringify({ id: appId }),
    });
    if (!response.ok) {
      restoreRemovedApp(copy);
      return { ok: false, message: "Не удалось удалить приложение из проекта." };
    }
    return { ok: true };
  } catch {
    restoreRemovedApp(copy);
    return { ok: false, message: "Не удалось удалить приложение из проекта." };
  }
}

function restoreRemovedApp(app: StoredApp): void {
  const database = readDatabase();
  if (database.apps.some((item) => item.id === app.id)) return;
  database.apps.push(app);
  writeDatabase(database);
}

export function removeApp(appId: string): void {
  const database = readDatabase();
  const app = database.apps.find((item) => item.id === appId);
  if (!app?.custom) return;
  database.apps = database.apps.filter((item) => item.id !== appId);
  writeDatabase(database);
}
