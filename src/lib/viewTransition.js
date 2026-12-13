let pending = null;

export function canUseViewTransitions() {
  return typeof document !== "undefined" &&
    typeof document.startViewTransition === "function" &&
    document.documentElement.dataset.motion !== "off" &&
    !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

function nameProductElements(transition, host, iconSelector, titleSelector) {
  for (const [selector, name] of [[iconSelector, "product-icon"], [titleSelector, "product-title"]]) {
    const element = selector && host?.querySelector(selector);
    if (!element || !element.getClientRects().length) continue;
    element.style.viewTransitionName = name;
    transition.elements.push(element);
  }
}

// React Router schedules navigations concurrently, including history.back().
// Resolve the native snapshot only after the new route has committed its layout.
export function commitViewTransition(pathname) {
  const current = pending;
  if (!current?.resolve || current.path !== pathname) return;
  if (current.slug) {
    if (pathname === "/produk") {
      const card = document.getElementById(`catalog-card-${current.slug}`);
      nameProductElements(current, card, ".catalog-cardIcon", ".catalog-cardTitle");
    } else {
      nameProductElements(current, document, ".pdx-visualIcon", ".pdx-title");
    }
  }
  current.resolve();
}

export function runViewTransition(navigate, { path, slug, host, iconSelector, titleSelector } = {}) {
  if (!canUseViewTransitions() || !path || path === window.location.pathname) {
    navigate();
    return;
  }
  if (pending?.path === path && !pending.committed) return;
  pending?.cancel();

  const current = { path, slug, elements: [] };
  pending = current;
  if (slug) {
    document.documentElement.dataset.productTransition = path === "/produk" ? "back" : "open";
    nameProductElements(current, host, iconSelector, titleSelector);
  }

  function cleanup() {
    window.clearTimeout(current.timeout);
    current.resolve?.();
    if (pending !== current) return;
    current.elements.forEach(element => element.style.removeProperty("view-transition-name"));
    delete document.documentElement.dataset.productTransition;
    pending = null;
  }
  current.cancel = () => {
    current.native?.skipTransition();
    cleanup();
  };
  try {
    current.native = document.startViewTransition(() => {
      if (current !== pending) return;
      return new Promise(resolve => {
        current.resolve = () => {
          current.committed = true;
          window.clearTimeout(current.timeout);
          resolve();
        };
        // A slow chunk must never hold the screen frozen.
        current.timeout = window.setTimeout(current.cancel, 650);
        navigate();
      });
    });
    current.native.ready.catch(() => {});
    current.native.finished.then(cleanup, cleanup);
  } catch {
    cleanup();
    navigate();
  }
}

export function handleViewTransitionLinkClick(
  event, navigate, to, { slug, state, iconSelector, titleSelector } = {}
) {
  if (
    !event || event.defaultPrevented || event.button !== 0 ||
    event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
    !canUseViewTransitions() || typeof navigate !== "function"
  ) return;

  event.preventDefault();
  runViewTransition(() => navigate(to, state ? { state } : undefined), {
    path: to.split(/[?#]/)[0], slug, host: event.currentTarget, iconSelector, titleSelector,
  });
}
