let pending = null;

export function canUseViewTransitions() {
  return (
    typeof document !== "undefined" &&
    typeof document.startViewTransition === "function" &&
    document.documentElement.dataset.motion !== "off" &&
    !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
  );
}

function isElementVisible(element) {
  if (!element || !element.getClientRects?.().length) return false;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const vh = typeof window !== "undefined" ? window.innerHeight || 900 : 900;
  return rect.bottom > -80 && rect.top < vh + 80;
}

function resolveElement(host, selector) {
  if (!selector || !host) return null;
  if (selector === ":self") return host instanceof Element ? host : null;
  return host.querySelector?.(selector) || null;
}

function isDesktopViewport() {
  return typeof window === "undefined" || window.innerWidth > 720;
}

function clearNamedElements(transition) {
  transition.elements.forEach((element) => {
    element.style.removeProperty("view-transition-name");
  });
  transition.elements = [];
}

function nameProductElements(transition, host, selectors = {}) {
  if (!host) return 0;
  const { cardSelector, iconSelector, titleSelector, priceSelector } = selectors;
  const entries = [
    [cardSelector, "product-card"],
    [iconSelector, "product-icon"],
    [titleSelector, "product-title"],
    // Price is only visible on both cards on desktop (> 720px); skip on mobile to avoid orphan fade
    ...(isDesktopViewport() ? [[priceSelector, "product-price"]] : []),
  ];

  let named = 0;
  for (const [selector, name] of entries) {
    const element = resolveElement(host, selector);
    if (!isElementVisible(element)) continue;
    element.style.viewTransitionName = name;
    transition.elements.push(element);
    named += 1;
  }
  return named;
}

function catalogCardSelectors(card) {
  const isList = card?.classList?.contains("list");
  return {
    cardSelector: ":self",
    iconSelector: isList ? ".catalog-cardIcon" : ".catalog-cardIcon img, .catalog-cardIcon span",
    titleSelector: ".catalog-cardTitle",
    priceSelector: ".catalog-cardPriceValue",
  };
}

const DETAIL_SELECTORS = {
  cardSelector: ".pdx-billboard",
  iconSelector: ".pdx-visualIcon",
  titleSelector: ".pdx-title",
  priceSelector: ".pdx-priceValue",
};

// React Router schedules navigations concurrently, including history.back().
// Resolve the native snapshot only after the new route has committed its real target DOM.
export function commitViewTransition(pathname, { force = false } = {}) {
  const current = pending;
  if (!current?.resolve || current.committed || current.path !== pathname) return;

  if (current.slug) {
    if (pathname === "/produk") {
      const card = document.getElementById(`catalog-card-${current.slug}`);
      if (!card && !force) return;
      clearNamedElements(current);
      if (card) {
        nameProductElements(current, card, catalogCardSelectors(card));
      }
    } else if (pathname.startsWith("/produk/")) {
      const billboard = document.querySelector(".pdx-billboard");
      if (!billboard && !force) return;
      clearNamedElements(current);
      if (billboard) {
        nameProductElements(current, document, DETAIL_SELECTORS);
      }
    }
  }
  current.resolve();
}

export function runViewTransition(
  navigate,
  { path, slug, host, cardSelector, iconSelector, titleSelector, priceSelector } = {}
) {
  if (!canUseViewTransitions() || !path || path === window.location.pathname) {
    navigate();
    return;
  }
  if (pending?.path === path && !pending.committed) return;
  pending?.cancel();

  const current = { path, slug, elements: [], committed: false };
  pending = current;

  if (slug) {
    document.documentElement.dataset.productTransition = path === "/produk" ? "back" : "open";
    nameProductElements(current, host, {
      cardSelector,
      iconSelector,
      titleSelector,
      priceSelector,
    });
  }

  function cleanup() {
    window.clearTimeout(current.timeout);
    current.resolve?.();
    if (pending !== current) return;
    clearNamedElements(current);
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
      return new Promise((resolve) => {
        current.resolve = () => {
          if (current.committed) return;
          current.committed = true;
          window.clearTimeout(current.timeout);
          resolve();
        };
        // A slow chunk or missing card must never hold the screen frozen.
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
  event,
  navigate,
  to,
  { slug, state, cardSelector, iconSelector, titleSelector, priceSelector } = {}
) {
  if (
    !event ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !canUseViewTransitions() ||
    typeof navigate !== "function"
  ) {
    return;
  }

  event.preventDefault();
  runViewTransition(() => navigate(to, state ? { state } : undefined), {
    path: to.split(/[?#]/)[0],
    slug,
    host: event.currentTarget,
    cardSelector,
    iconSelector,
    titleSelector,
    priceSelector,
  });
}
