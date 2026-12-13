const STORAGE_KEY = "imzaqi:catalog-scroll";
const RESTORE_LOCK_KEY = "imzaqi:catalog-restore-lock";

let memoryCache = null;
let restoreLockUntil = 0;

function readStorage() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.y !== "number" || !Number.isFinite(parsed.y)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStorage(data) {
  memoryCache = data;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Private mode or quota - in-memory fallback still works for same-tab navigation.
  }
}

function getSaved() {
  if (memoryCache) return memoryCache;
  const stored = readStorage();
  if (stored) memoryCache = stored;
  return stored;
}

export function hasSavedScrollY() {
  return getSaved() !== null;
}

export function isCatalogRestoreLocked() {
  if (Date.now() < restoreLockUntil) return true;
  try {
    return sessionStorage.getItem(RESTORE_LOCK_KEY) === "1";
  } catch {
    return false;
  }
}

export function shouldSkipCatalogScrollToTop(search) {
  const saved = getSaved();
  return Boolean(saved && (search === undefined || saved.search === search));
}

export function beginCatalogRestoreLock(ms = 1200) {
  const until = Date.now() + ms;
  restoreLockUntil = Math.max(restoreLockUntil, until);
  try {
    sessionStorage.setItem(RESTORE_LOCK_KEY, "1");
  } catch {
    // ignore
  }
}

export function endCatalogRestoreLock() {
  restoreLockUntil = 0;
  try {
    sessionStorage.removeItem(RESTORE_LOCK_KEY);
  } catch {
    // ignore
  }
}

export function peekSavedScroll() {
  return getSaved();
}

export function consumeSavedScroll() {
  const data = getSaved();
  clearSavedScroll();
  return data;
}

export function clearSavedScroll() {
  memoryCache = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function isCatalogProductLink(href) {
  const value = String(href || "");
  if (!value.includes("/produk/")) return false;
  return /\/produk\/[^/?#]+/.test(value);
}

export function slugFromCatalogProductLink(href) {
  const match = String(href || "").match(/\/produk\/([^/?#]+)/);
  return match?.[1] || null;
}

export function saveScrollY({ slug, y } = {}) {
  const current = getSaved();
  writeStorage({
    y: typeof y === "number" && Number.isFinite(y) ? y : window.scrollY,
    search: window.location.search || "",
    slug: slug ?? current?.slug ?? null,
    ts: Date.now(),
  });
}

export function touchCatalogScrollY(y) {
  const current = getSaved();
  if (!current) return;
  if (typeof y !== "number" || !Number.isFinite(y)) return;
  writeStorage({ ...current, y, ts: Date.now() });
}

export function getCatalogReturnPath() {
  const saved = getSaved();
  if (saved?.search) return `/produk${saved.search}`;
  return "/produk";
}

// Called in a layout effect after the filtered cards have mounted. Never retry
// after paint — a late scroll would fight the user's next gesture.
export function restoreCatalogScroll({ y }) {
  window.scrollTo({ top: Math.max(0, y), left: 0, behavior: "instant" });
  clearSavedScroll();
}
