export type CatalogAppUpdate = {
  id: string;
  title: string;
  url: string;
  logo?: string;
  roles?: Array<"acoustic" | "hr" | "sales">;
  access?: {
    acoustic: boolean;
    hr: boolean;
    sales: boolean;
    others: boolean;
  };
};

const ID_PATTERN = /^[A-Za-z0-9-]{1,80}$/;

export function isCatalogAppId(value: string): boolean {
  return ID_PATTERN.test(value);
}

export function isCatalogUrl(value: string): boolean {
  if (value === "about:blank") return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function upsertCatalogApp(source: string, input: CatalogAppUpdate): string {
  const idToken = `id: ${JSON.stringify(input.id)}`;
  const idAt = source.indexOf(idToken);
  if (idAt === -1) return insertCatalogApp(source, input);
  const open = source.lastIndexOf("{", idAt);
  if (open === -1) throw new Error("Не найден блок приложения.");
  const close = matchingPair(source, open, "{", "}");
  const known = isHttpUrl(input.url);
  let block = source.slice(open, close + 1);
  block = setStringField(block, "title", input.title);
  block = setStringField(block, "url", input.url);
  block = block.replace(/urlKnown:\s*(true|false)/, `urlKnown: ${known}`);
  if (input.logo) block = setLogoField(block, input.logo);
  if (input.roles) block = setRolesField(block, input.roles);
  if (input.access) block = setAccessField(block, input.access);
  return source.slice(0, open) + block + source.slice(close + 1);
}

export function removeCatalogApp(source: string, id: string): string {
  const idToken = `id: ${JSON.stringify(id)}`;
  const idAt = source.indexOf(idToken);
  if (idAt === -1) return source;
  const open = source.lastIndexOf("{", idAt);
  if (open === -1) return source;
  const close = matchingPair(source, open, "{", "}");
  let end = close + 1;
  if (source[end] === ",") end += 1;
  let start = open;
  const indent = source.slice(0, open);
  const lineBreak = indent.lastIndexOf("\n");
  if (lineBreak !== -1 && indent.slice(lineBreak + 1).trim() === "") {
    start = lineBreak + 1;
  }
  return source.slice(0, start) + source.slice(end);
}

function insertCatalogApp(source: string, input: CatalogAppUpdate): string {
  const marker = "export const SEED_APPS";
  const markerAt = source.indexOf(marker);
  if (markerAt === -1) throw new Error("В каталоге нет списка приложений.");
  const equals = source.indexOf("=", markerAt);
  const open = source.indexOf("[", equals === -1 ? markerAt : equals);
  if (open === -1) throw new Error("В каталоге нет списка приложений.");
  const close = matchingPair(source, open, "[", "]");
  const known = isHttpUrl(input.url);
  const entry = `{
    id: ${JSON.stringify(input.id)},
    title: ${JSON.stringify(input.title)},
    folder: "",
    url: ${JSON.stringify(input.url)},
    urlKnown: ${known},${input.logo ? `\n    logo: ${JSON.stringify(input.logo)},` : ""}
    roles: ${JSON.stringify(input.roles ?? [])},${input.access ? `\n    access: ${JSON.stringify(input.access)},` : ""}
  },`;
  const before = source.slice(0, close);
  const prefix = before.endsWith("\n") ? "" : "\n";
  return `${before}${prefix}  ${entry}\n${source.slice(close)}`;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function setLogoField(block: string, logo: string): string {
  if (/logo:\s*"/.test(block)) return setStringField(block, "logo", logo);
  const literal = JSON.stringify(logo);
  if (/urlKnown:\s*(true|false)/.test(block)) {
    return block.replace(
      /(urlKnown:\s*(?:true|false),?)/,
      `$1\n    logo: ${literal},`,
    );
  }
  return block.replace(/\n([ \t]*)\}$/, `\n$1logo: ${literal},\n$1}`);
}

function setRolesField(block: string, roles: Array<"acoustic" | "hr" | "sales">): string {
  const literal = JSON.stringify(roles);
  if (/roles:\s*\[/.test(block)) return block.replace(/roles:\s*\[[^\]]*\]/, `roles: ${literal}`);
  return block.replace(/\n([ \t]*)\}$/, `\n$1roles: ${literal},\n$1}`);
}

function setAccessField(
  block: string,
  access: { acoustic: boolean; hr: boolean; sales: boolean; others: boolean },
): string {
  const literal = `{ acoustic: ${access.acoustic}, hr: ${access.hr}, sales: ${access.sales}, others: ${access.others} }`;
  if (/access:\s*\{/.test(block)) {
    return block.replace(/access:\s*\{[^}]*\}/, `access: ${literal}`);
  }
  return block.replace(/\n([ \t]*)\}$/, `\n$1access: ${literal},\n$1}`);
}

function setStringField(
  block: string,
  field: "title" | "url" | "logo",
  value: string,
): string {
  const pattern = new RegExp(`(${field}:\\s*)"(?:\\\\.|[^"\\\\])*"`);
  if (!pattern.test(block)) throw new Error(`В каталоге нет поля ${field}.`);
  return block.replace(pattern, `$1${JSON.stringify(value)}`);
}

function matchingPair(
  source: string,
  open: number,
  openCh: string,
  closeCh: string,
): number {
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      i = skipString(source, i);
      continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      const next = source.indexOf("\n", i);
      i = next === -1 ? source.length : next;
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      const next = source.indexOf("*/", i + 2);
      if (next === -1) throw new Error("В каталоге не закрыт комментарий.");
      i = next + 1;
      continue;
    }
    if (ch === openCh) depth += 1;
    else if (ch === closeCh) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error("В каталоге не закрыт блок приложения.");
}

function skipString(source: string, start: number): number {
  const quote = source[start];
  for (let i = start + 1; i < source.length; i += 1) {
    if (source[i] === "\\") {
      i += 1;
      continue;
    }
    if (source[i] === quote) return i;
  }
  throw new Error("В каталоге не закрыта строка.");
}
