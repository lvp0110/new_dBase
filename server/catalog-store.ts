import fs from "node:fs";
import path from "node:path";
import { SEED_APPS } from "../src/config/catalog.ts";
import { logoExtensions, logoProjectPath, type LogoExtension } from "../src/lib/logo.ts";

export type CatalogAccess = {
  acoustic: boolean;
  hr: boolean;
  sales: boolean;
  others: boolean;
};

export type CatalogApp = {
  id: string;
  title: string;
  url: string;
  logo?: string;
  custom?: boolean;
  access: CatalogAccess;
};

export type CatalogDocument = {
  version: 1;
  apps: CatalogApp[];
};

const ACCESS_KEYS = ["acoustic", "hr", "sales", "others"] as const;
const BUILTIN_IDS = new Set(["sound-calc", "acoustic-calc", "vibro-compare", "co-worker"]);

export function isCatalogAccess(value: unknown): value is CatalogAccess {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return ACCESS_KEYS.every((key) => typeof record[key] === "boolean");
}

export function accessFromRoles(roles: readonly string[]): CatalogAccess {
  const set = new Set(roles);
  return {
    acoustic: set.has("acoustic"),
    hr: set.has("hr"),
    sales: set.has("sales"),
    others: set.size > 0,
  };
}

export function rolesFromAccess(access: CatalogAccess): Array<"acoustic" | "hr" | "sales"> {
  return (["acoustic", "hr", "sales"] as const).filter((role) => access[role]);
}

export function seedCatalog(): CatalogDocument {
  return {
    version: 1,
    apps: SEED_APPS.map((app) => ({
      id: app.id,
      title: app.title,
      url: app.url,
      logo: app.logo,
      custom: BUILTIN_IDS.has(app.id) ? undefined : true,
      access: app.access ?? accessFromRoles(app.roles),
    })),
  };
}

export function catalogFile(dataDir: string): string {
  return path.join(dataDir, "catalog.json");
}

export function logosDir(dataDir: string): string {
  return path.join(dataDir, "app-logos");
}

export function ensureCatalog(dataDir: string): CatalogDocument {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(logosDir(dataDir), { recursive: true });
  const file = catalogFile(dataDir);
  if (!fs.existsSync(file)) {
    const seeded = seedCatalog();
    writeCatalog(dataDir, seeded);
    return seeded;
  }
  return readCatalog(dataDir);
}

export function readCatalog(dataDir: string): CatalogDocument {
  const parsed: unknown = JSON.parse(fs.readFileSync(catalogFile(dataDir), "utf8"));
  if (!isCatalogDocument(parsed)) throw new Error("Некорректный каталог.");
  return parsed;
}

export function writeCatalog(dataDir: string, catalog: CatalogDocument): void {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = catalogFile(dataDir);
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(catalog, null, 2)}\n`);
  fs.renameSync(temp, file);
}

export function upsertCatalogEntry(
  dataDir: string,
  input: {
    id: string;
    title: string;
    url: string;
    logo?: string;
    custom?: boolean;
    access?: CatalogAccess;
  },
): CatalogApp {
  const catalog = ensureCatalog(dataDir);
  const current = catalog.apps.find((app) => app.id === input.id);
  const next: CatalogApp = {
    id: input.id,
    title: input.title,
    url: input.url,
    logo: input.logo ?? current?.logo,
    custom: input.custom ?? current?.custom ?? (BUILTIN_IDS.has(input.id) ? undefined : true),
    access: input.access ?? current?.access ?? {
      acoustic: false,
      hr: false,
      sales: false,
      others: true,
    },
  };
  if (!next.logo) delete next.logo;
  if (!next.custom) delete next.custom;
  if (current) {
    catalog.apps = catalog.apps.map((app) => (app.id === input.id ? next : app));
  } else {
    catalog.apps.push(next);
  }
  writeCatalog(dataDir, catalog);
  return next;
}

export function removeCatalogEntry(dataDir: string, id: string): boolean {
  const catalog = ensureCatalog(dataDir);
  const current = catalog.apps.find((app) => app.id === id);
  if (!current?.custom) return false;
  catalog.apps = catalog.apps.filter((app) => app.id !== id);
  writeCatalog(dataDir, catalog);
  removeStoredLogos(dataDir, id);
  return true;
}

export function writeStoredLogo(
  dataDir: string,
  id: string,
  bytes: Buffer,
  extension: LogoExtension,
): string {
  const directory = logosDir(dataDir);
  fs.mkdirSync(directory, { recursive: true });
  removeStoredLogos(dataDir, id);
  const logoPath = logoProjectPath(id, extension);
  fs.writeFileSync(path.join(dataDir, logoPath), bytes);
  return logoPath;
}

export function removeStoredLogos(dataDir: string, id: string): void {
  const directory = logosDir(dataDir);
  for (const extension of logoExtensions()) {
    const file = path.join(directory, `${id}.${extension}`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
}

function isCatalogDocument(value: unknown): value is CatalogDocument {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as CatalogDocument;
  return record.version === 1 && Array.isArray(record.apps) && record.apps.every(isCatalogApp);
}

function isCatalogApp(value: unknown): value is CatalogApp {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as CatalogApp;
  return (
    typeof record.id === "string" &&
    typeof record.title === "string" &&
    typeof record.url === "string" &&
    isCatalogAccess(record.access)
  );
}
