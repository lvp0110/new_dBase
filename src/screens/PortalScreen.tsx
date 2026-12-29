import { useEffect, useRef, useState, type FormEvent } from "react";
import { logoutUser, type SessionUser } from "../lib/auth.ts";
import { imageExtension, type LogoExtension } from "../lib/logo.ts";
import { AppLogo, BackLogo } from "../components/AppLogo.tsx";
import { ThemeToggle } from "../components/ThemeToggle.tsx";
import {
  addAppInProject,
  appsVisibleTo,
  listApps,
  persistAppAccess,
  removeAppFromProject,
  resetAppUrl,
  saveAppInProject,
  type AppAccessKey,
  type StoredApp,
} from "../lib/storage.ts";

type PortalProps = {
  user: SessionUser;
  onHome: () => void;
  onLogin: () => void;
  onLogout: () => void;
};

function AddressesIcon() {
  return (
    <svg
      className="ghost-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M10 13a5 5 0 0 0 7.54.54l2-2a5 5 0 0 0-7.07-7.07l-1.15 1.14"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 11a5 5 0 0 0-7.54-.54l-2 2a5 5 0 0 0 7.07 7.07l1.14-1.14"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg
      className="ghost-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M9 6V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-1"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 12H3m0 0 3-3M3 12l3 3"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PortalHeader({
  user,
  addressesActive = false,
  onHome,
  onOpenAddresses,
  onLogin,
  onLogout,
}: {
  user: SessionUser;
  addressesActive?: boolean;
  onHome: () => void;
  onOpenAddresses: () => void;
  onLogin: () => void;
  onLogout: () => void;
}) {
  const isAdmin = user.roleId === "admin";

  return (
    <header className="topbar">
      <div className="topbar-start">
        <button
          type="button"
          className="brand-logo-button"
          onClick={onHome}
          aria-label="На главную"
          title="На главную"
        >
          <img
            className="brand-logo"
            src={`${import.meta.env.BASE_URL}logo_1234.png`}
            alt="dataBase"
          />
        </button>
        <div>
          <p className="eyebrow">Портал</p>
          <p className="who">
            <img
              className="who-logo"
              src={`${import.meta.env.BASE_URL}person_logo.png`}
              alt={isAdmin ? user.name : "Гость"}
            />
          </p>
        </div>
      </div>
      <div className="topbar-end">
        <nav className="top-actions">
          {isAdmin ? (
            <button
              type="button"
              className={addressesActive ? "ghost is-active" : "ghost"}
              aria-label="Адреса"
              onClick={onOpenAddresses}
            >
              <span className="ghost-label">Адреса</span>
              <AddressesIcon />
            </button>
          ) : null}
          {isAdmin ? (
            <button type="button" className="ghost" aria-label="Выйти" onClick={onLogout}>
              <span className="ghost-label">Выйти</span>
              <LogoutIcon />
            </button>
          ) : (
            <button
              type="button"
              className="ghost admin-entry"
              aria-label="Вход администратора"
              onClick={onLogin}
            >
              <img
                className="admin-logo"
                src={`${import.meta.env.BASE_URL}person_logo.png`}
                alt=""
              />
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}

const COMPACT_QUERY = "(width < 400px) and (height < 800px)";

function useCompactLayout() {
  const [compact, setCompact] = useState(
    () => window.matchMedia(COMPACT_QUERY).matches,
  );

  useEffect(() => {
    const media = window.matchMedia(COMPACT_QUERY);
    const onChange = () => setCompact(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  return compact;
}

export function PortalScreen({ user, onHome, onLogin, onLogout }: PortalProps) {
  const [view, setView] = useState<"sections" | "apps" | "urls">("sections");
  const [, setRevision] = useState(0);
  const apps = appsVisibleTo(user.roleId);
  const [selectedId, setSelectedId] = useState(apps[0]?.id ?? "");
  const [openedIds, setOpenedIds] = useState<string[]>([]);
  const selected = apps.find((app) => app.id === selectedId) ?? apps[0];
  const compactIcons = useCompactLayout();

  async function logout() {
    await logoutUser();
    onLogout();
  }

  function openApp(id: string) {
    setSelectedId(id);
    setOpenedIds((current) =>
      current.includes(id) ? current : [...current, id],
    );
    setView("apps");
    if (compactIcons) {
      window.history.pushState({ portalView: "apps", appId: id }, "");
    }
  }

  function openAddresses() {
    setView("urls");
    if (compactIcons) {
      window.history.pushState({ portalView: "urls" }, "");
    }
  }

  useEffect(() => {
    if (!compactIcons) return;
    const onPopState = (event: PopStateEvent) => {
      const state = event.state as
        | { portalView?: "sections" | "apps" | "urls"; appId?: string }
        | null;
      if (state?.portalView === "apps" && state.appId) {
        setSelectedId(state.appId);
        setView("apps");
        return;
      }
      if (state?.portalView === "urls") {
        setView("urls");
        return;
      }
      setView("sections");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [compactIcons]);

  return (
    <div className={view === "sections" ? "shell sections-shell" : "shell"}>
      <PortalHeader
        user={user}
        addressesActive={view === "urls"}
        onHome={onHome}
        onOpenAddresses={openAddresses}
        onLogin={onLogin}
        onLogout={logout}
      />
      {view === "sections" ? (
        compactIcons ? (
          <CompactIconBoard apps={apps} onOpen={openApp} />
        ) : (
          <SectionBoard apps={apps} onOpen={openApp} />
        )
      ) : null}
      <div className="workspace" hidden={view === "sections"}>
        {compactIcons && view === "apps" ? null : (
          <aside className="sidebar">
            {compactIcons ? null : (
              <>
                <button
                  type="button"
                  className="app-link"
                  aria-label="К списку приложений"
                  onClick={() => setView("sections")}
                >
                  <BackLogo />
                  <span className="app-tip" aria-hidden="true">
                    К списку приложений
                  </span>
                </button>
                <hr className="sidebar-rule" />
              </>
            )}
            {apps.length === 0 ? (
              <p className="hint">Для этой роли нет приложений.</p>
            ) : (
              <ul className="app-list">
                {apps.map((app) => (
                  <li key={app.id}>
                    <button
                      type="button"
                      className={
                        view === "apps" && selected?.id === app.id
                          ? "app-link is-active"
                          : "app-link"
                      }
                      aria-label={app.title}
                      onClick={() => openApp(app.id)}
                    >
                      <AppLogo logo={app.logo} />
                      {compactIcons ? null : (
                        <span className="app-tip" aria-hidden="true">
                          {app.title}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <ThemeToggle />
          </aside>
        )}
        {view === "urls" && user.roleId === "admin" ? (
          <div data-theme="classic" className="admin-classic">
            <UrlEditor
              onChanged={() => {
                setRevision((value) => value + 1);
              }}
            />
          </div>
        ) : null}
        {apps.map((app) =>
          openedIds.includes(app.id) ? (
            <section
              key={app.id}
              className="stage"
              hidden={view !== "apps" || selected?.id !== app.id}
            >
              <AppFrame app={app} />
            </section>
          ) : null,
        )}
      </div>
    </div>
  );
}

function useViewport() {
  const [size, setSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));

  useEffect(() => {
    let frame = 0;
    const onResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const width = window.innerWidth;
        const height = window.innerHeight;
        setSize((current) =>
          current.width === width && current.height === height
            ? current
            : { width, height },
        );
      });
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return size;
}

function gridShape(count: number, width: number, height: number) {
  if (count <= 1) return { columns: 1, rows: 1 };
  if (width < 768) return { columns: 1, rows: count };
  const headerAllowance = width < 800 ? 240 : 120;
  const boardHeight = Math.max(height - headerAllowance, 220);
  const maxRows = Math.max(1, Math.floor(boardHeight / 104));
  let columns =
    width < 800 ? Math.min(3, count) : Math.ceil(Math.sqrt(count));
  if (Math.ceil(count / columns) > maxRows) {
    columns = Math.min(count, Math.ceil(count / maxRows));
  }
  return { columns, rows: Math.ceil(count / columns) };
}

function compactIconLayout(count: number) {
  if (count <= 1) return { columns: 1, rows: 1 };
  if (count === 2) return { columns: 2, rows: 1 };
  if (count === 3) return { columns: 3, rows: 1 };
  if (count <= 4) return { columns: 2, rows: 2 };
  if (count <= 6) return { columns: 3, rows: 2 };
  const columns = 3;
  return { columns, rows: Math.ceil(count / columns) };
}

function compactIconSize(
  width: number,
  height: number,
  columns: number,
  rows: number,
) {
  const boardWidth = width > 0 ? width : window.innerWidth;
  const boardHeight = height > 0 ? height : Math.max(window.innerHeight - 80, 200);
  const gap = Math.max(16, boardWidth * 0.05);
  const byWidth = (boardWidth - gap * (columns + 1)) / columns;
  const byHeight = (boardHeight - gap * 2) / rows;
  return Math.round(Math.max(72, Math.min(byWidth, byHeight, 180)));
}

function evenIconGap(
  width: number,
  height: number,
  columns: number,
  rows: number,
  size: number,
) {
  if (width <= 0 || height <= 0) return 24;
  const gapX = (width - columns * size) / (columns + 1);
  const edgeY = (height - rows * size) / 2;
  return Math.max(12, Math.min(gapX, edgeY));
}

function CompactIconBoard({
  apps,
  onOpen,
}: {
  apps: StoredApp[];
  onOpen: (id: string) => void;
}) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const { columns, rows } = compactIconLayout(apps.length);
  const iconSize = compactIconSize(box.width, box.height, columns, rows);
  const gap = evenIconGap(box.width, box.height, columns, rows, iconSize);

  useEffect(() => {
    const node = boardRef.current;
    if (!node) return;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      setBox((current) =>
        current.width === width && current.height === height
          ? current
          : { width, height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  if (apps.length === 0) {
    return <p className="hint">Для этой роли нет приложений.</p>;
  }

  return (
    <div
      ref={boardRef}
      className="compact-icons"
      data-testid="compact-icons"
      style={{
        ["--icon-size" as string]: `${iconSize}px`,
        gridTemplateColumns: `repeat(${columns}, ${iconSize}px)`,
        gridTemplateRows: `repeat(${rows}, ${iconSize}px)`,
        gap,
        padding: gap,
      }}
    >
      {apps.map((app) => (
        <button
          key={app.id}
          type="button"
          className="compact-icon"
          aria-label={app.title}
          onClick={() => onOpen(app.id)}
        >
          <AppLogo logo={app.logo} />
        </button>
      ))}
    </div>
  );
}

const DECK_TITLE_MIN_PX = 12;

type ContentBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

function fitDeckTitle(section: HTMLElement, heading: HTMLElement) {
  if (section.clientWidth < 8 || section.clientHeight < 8) return;
  heading.style.fontSize = "";
  const max = Number.parseFloat(getComputedStyle(heading).fontSize);
  if (!Number.isFinite(max) || max <= DECK_TITLE_MIN_PX) return;
  const box = sectionContentBox(section);
  if (deckTitleFits(heading, box)) return;

  let low = DECK_TITLE_MIN_PX;
  let high = max;
  let best = DECK_TITLE_MIN_PX;
  for (let step = 0; step < 12; step += 1) {
    const mid = (low + high) / 2;
    heading.style.fontSize = `${mid}px`;
    if (deckTitleFits(heading, box)) {
      best = mid;
      low = mid;
    } else {
      high = mid;
    }
  }
  heading.style.fontSize = `${best}px`;
}

function sectionContentBox(section: HTMLElement): ContentBox {
  const bounds = section.getBoundingClientRect();
  const style = getComputedStyle(section);
  const padTop = Number.parseFloat(style.paddingTop) || 0;
  const padRight = Number.parseFloat(style.paddingRight) || 0;
  const padBottom = Number.parseFloat(style.paddingBottom) || 0;
  const padLeft = Number.parseFloat(style.paddingLeft) || 0;
  const left = bounds.left + section.clientLeft + padLeft;
  const top = bounds.top + section.clientTop + padTop;
  return {
    left,
    top,
    right: left + section.clientWidth - padLeft - padRight,
    bottom: top + section.clientHeight - padTop - padBottom,
  };
}

function deckTitleFits(heading: HTMLElement, box: ContentBox) {
  if (heading.scrollWidth > heading.clientWidth + 1) return false;
  const text = heading.getBoundingClientRect();
  return (
    text.left >= box.left - 1 &&
    text.right <= box.right + 1 &&
    text.top >= box.top - 1 &&
    text.bottom <= box.bottom + 1
  );
}

function SectionBoard({
  apps,
  onOpen,
}: {
  apps: StoredApp[];
  onOpen: (id: string) => void;
}) {
  const viewport = useViewport();
  const boardRef = useRef<HTMLDivElement>(null);
  const sectionCount = apps.length;
  const { columns, rows } = gridShape(
    sectionCount,
    viewport.width,
    viewport.height,
  );
  const emptyCells = columns * rows - sectionCount;
  const titleKey = apps.map((app) => `${app.id}:${app.title}`).join("|");

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const fit = () => {
      board.querySelectorAll<HTMLElement>(".deck-section").forEach((section) => {
        const heading = section.querySelector("h2");
        if (heading) fitDeckTitle(section, heading);
      });
    };
    fit();
    const observer = new ResizeObserver(fit);
    board.querySelectorAll(".deck-section").forEach((section) => {
      observer.observe(section);
    });
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) fit();
    });
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [titleKey, columns, rows]);

  return (
    <div
      ref={boardRef}
      className="section-board"
      data-testid="section-deck"
      style={{
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
      }}
    >
      {apps.map((app) => (
        <button
          type="button"
          className="deck-section"
          key={app.id}
          aria-label={app.title}
          data-testid="section-item"
          onClick={() => onOpen(app.id)}
        >
          <span className="deck-item">
            <span className="deck-logo">
              <AppLogo logo={app.logo} />
            </span>
            <h2>{app.title}</h2>
          </span>
        </button>
      ))}
      {emptyCells > 0 ? (
        <div
          className="deck-note"
          data-testid="deck-note"
          style={{ gridColumn: `span ${emptyCells}` }}
        >
          <h2>Портал dBase</h2>
          <p>
            разрыв в пространстве-времени, искусственного или естественного
            происхождения, позволяющий <em>нашей информации</em> мгновенно
            перемещаться между двумя точками пространства или времени
          </p>
        </div>
      ) : null}
    </div>
  );
}

function AppFrame({ app }: { app: StoredApp }) {
  return (
    <>
      <div className="stage-head">
        <h2>{app.title}</h2>
      </div>
      <iframe
        key={app.url}
        title={app.title}
        src={app.url}
        className="frame"
      />
    </>
  );
}

function UrlEditor({ onChanged }: { onChanged: () => void }) {
  const [apps, setApps] = useState(() => listApps());
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(apps.map((app) => [app.id, app.url])),
  );
  const [titles, setTitles] = useState<Record<string, string>>(() =>
    Object.fromEntries(apps.map((app) => [app.id, app.title])),
  );
  const [logos, setLogos] = useState<Record<string, PendingLogo>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [createError, setCreateError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  function refresh() {
    const next = listApps();
    setApps(next);
    setDrafts(Object.fromEntries(next.map((app) => [app.id, app.url])));
    setTitles(Object.fromEntries(next.map((app) => [app.id, app.title])));
    onChanged();
  }

  function onCreate(event: FormEvent) {
    event.preventDefault();
    void addAppInProject({ title, url }).then((result) => {
      if (!result.ok) {
        setCreateError(result.message);
        return;
      }
      setTitle("");
      setUrl("");
      setCreateError("");
      setCreateOpen(false);
      refresh();
    });
  }

  return (
    <main className="urls">
      <h1>Адреса приложений</h1>
      <p className="hint">
        Сохранение записывает название, адрес, логотип и доступ в общий каталог
        портала. Сброс возвращает название и адрес из каталога. Администратор
        видит все пункты. Остальным доступ открывается галочками ниже.
      </p>
      <div className="url-create">
        <div className="url-create-head">
          <h2>Новое приложение</h2>
          <button
            type="button"
            className={createOpen ? "url-create-toggle is-open" : "url-create-toggle"}
            aria-expanded={createOpen}
            aria-label={createOpen ? "Закрыть" : "Открыть"}
            onClick={() => setCreateOpen((open) => !open)}
          />
        </div>
        {createOpen ? (
          <form onSubmit={onCreate} data-testid="add-app-form">
            <label>
              Название
              <input
                name="title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
              />
            </label>
            <label>
              Адрес
              <input
                name="url"
                type="url"
                inputMode="url"
                placeholder="https://"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                required
              />
            </label>
            {createError ? (
              <p className="error" role="alert">
                {createError}
              </p>
            ) : null}
            <div className="row-actions">
              <button type="submit" className="primary">
                Добавить
              </button>
            </div>
          </form>
        ) : null}
      </div>
      <ul className="url-list">
        {apps.map((app) => (
          <li key={app.id}>
            <input
              className="url-title"
              aria-label="Название"
              value={titles[app.id] ?? app.title}
              onChange={(event) =>
                setTitles((current) => ({
                  ...current,
                  [app.id]: event.target.value,
                }))
              }
            />
            <label>
              Адрес iframe
              <input
                inputMode="url"
                placeholder="http://"
                value={drafts[app.id] ?? app.url}
                onChange={(event) =>
                  setDrafts((current) => ({
                    ...current,
                    [app.id]: event.target.value,
                  }))
                }
              />
            </label>
            <label className="logo-field">
              Логотип
              <span className="logo-field-row">
                {logos[app.id]?.preview || app.logo ? (
                  <img
                    className="logo-preview"
                    src={
                      logos[app.id]?.preview ??
                      `${import.meta.env.BASE_URL}${app.logo}`
                    }
                    alt=""
                  />
                ) : null}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                  aria-label={`Логотип ${app.title}`}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    void readLogoFile(file).then((result) => {
                      if (!result.ok) {
                        setErrors((current) => ({
                          ...current,
                          [app.id]: result.message,
                        }));
                        return;
                      }
                      setLogos((current) => ({
                        ...current,
                        [app.id]: result.logo,
                      }));
                      setErrors((current) => ({ ...current, [app.id]: "" }));
                    });
                  }}
                />
              </span>
            </label>
            <fieldset className="access">
              <legend>Кто видит, кроме администратора</legend>
              <div className="access-options">
                {(
                  [
                    ["acoustic", "Акустик"],
                    ["hr", "Кадры"],
                    ["sales", "Продажи"],
                    ["others", "Остальные пользователи"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="access-option">
                    <input
                      type="checkbox"
                      checked={app.access?.[key] ?? false}
                      onChange={(event) => {
                        void persistAppAccess(
                          app.id,
                          key satisfies AppAccessKey,
                          event.target.checked,
                        ).then((result) => {
                          if (!result.ok) {
                            setErrors((current) => ({
                              ...current,
                              [app.id]: result.message,
                            }));
                          }
                          refresh();
                        });
                      }}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            {errors[app.id] ? (
              <p className="error" role="alert">
                {errors[app.id]}
              </p>
            ) : null}
            <div className="row-actions">
              <button
                type="button"
                className="primary"
                onClick={() => {
                  void (async () => {
                    const result = await saveAppInProject(app.id, {
                      title: titles[app.id] ?? app.title,
                      url: drafts[app.id] ?? app.url,
                      logo: logos[app.id]
                        ? {
                            data: logos[app.id].data,
                            extension: logos[app.id].extension,
                          }
                        : undefined,
                    });
                    if (!result.ok) {
                      setErrors((current) => ({
                        ...current,
                        [app.id]: result.message,
                      }));
                      return;
                    }
                    setLogos((current) => {
                      const next = { ...current };
                      delete next[app.id];
                      return next;
                    });
                    setErrors((current) => ({ ...current, [app.id]: "" }));
                    refresh();
                  })();
                }}
              >
                Сохранить
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  resetAppUrl(app.id);
                  setLogos((current) => {
                    const next = { ...current };
                    delete next[app.id];
                    return next;
                  });
                  setErrors((current) => ({ ...current, [app.id]: "" }));
                  refresh();
                }}
              >
                Сбросить
              </button>
              {app.custom ? (
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    void (async () => {
                      const result = await removeAppFromProject(app.id);
                      if (!result.ok) {
                        setErrors((current) => ({
                          ...current,
                          [app.id]: result.message,
                        }));
                        return;
                      }
                      setErrors((current) => ({ ...current, [app.id]: "" }));
                      refresh();
                    })();
                  }}
                >
                  Удалить
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}

type PendingLogo = {
  data: string;
  extension: LogoExtension;
  preview: string;
};

async function readLogoFile(
  file: File,
): Promise<{ ok: true; logo: PendingLogo } | { ok: false; message: string }> {
  if (file.size > 1_500_000) {
    return { ok: false, message: "Логотип должен быть меньше 1,5 МБ." };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const extension = imageExtension(bytes);
  if (!extension) {
    return {
      ok: false,
      message: "Нужен логотип в формате PNG, JPEG, WEBP, GIF или SVG.",
    };
  }
  const data = bytesToBase64(bytes);
  const mime = extension === "svg" ? "svg+xml" : extension === "jpg" ? "jpeg" : extension;
  return {
    ok: true,
    logo: { data, extension, preview: `data:image/${mime};base64,${data}` },
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let index = 0; index < bytes.length; index += step) {
    binary += String.fromCharCode(...bytes.subarray(index, index + step));
  }
  return btoa(binary);
}
