import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  CircleHelp,
  House,
  MessageSquareQuote,
  ReceiptText,
  ShoppingBag,
} from "lucide-react";
import { useIsMobile } from "../hooks/useIsMobile";
import { isFunnelPath } from "../hooks/useFunnelRoute";
import { BOTTOM_NAV_MEDIA, PHONE_LAYOUT_MEDIA } from "../lib/breakpoints";
import { isNavItemActive, SITE_BOTTOM_NAV } from "../lib/siteNav";
import { prefetchRoute } from "../lib/routePrefetch";
import { handleViewTransitionLinkClick } from "../lib/viewTransition";
import { rafThrottle } from "../utils/throttle";

const ICONS = {
  "/": House,
  "/produk": ShoppingBag,
  "/faq": CircleHelp,
  "/status": ReceiptText,
  "/testimoni": MessageSquareQuote,
};

function isBottomNavHidden(pathname, isPhone = false) {
  if (isFunnelPath(pathname)) return true;
  if (pathname.startsWith("/admin")) return true;
  if (isPhone && pathname.startsWith("/produk/") && pathname.length > "/produk/".length) {
    return true;
  }
  return false;
}

function scrollActiveNavToTop() {
  if (typeof window === "undefined") return;
  const reduce =
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
}

export default function BottomNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const showBottomNav = useIsMobile(BOTTOM_NAV_MEDIA);
  const isPhone = useIsMobile(PHONE_LAYOUT_MEDIA);
  const [shrunk, setShrunk] = useState(false);
  const [overDarkHero, setOverDarkHero] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.location.pathname === "/" && window.scrollY < 80;
  });
  const navRef = useRef(null);
  const isHome = location.pathname === "/";
  const hidden = !showBottomNav || isBottomNavHidden(location.pathname, isPhone);
  const activeIndex = useMemo(
    () => SITE_BOTTOM_NAV.findIndex((item) => isNavItemActive(location.pathname, item.to)),
    [location.pathname]
  );

  useLayoutEffect(() => {
    setShrunk(false);
    if (hidden || !isPhone) return undefined;
    let lastY = Math.max(0, window.scrollY);
    const onScroll = () => {
      const y = Math.max(0, window.scrollY);
      if (y <= 32) setShrunk(false);
      else if (Math.abs(y - lastY) < 8) return;
      else setShrunk(y > lastY);
      lastY = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [hidden, isPhone, location.pathname]);

  useLayoutEffect(() => {
    if (typeof document === "undefined") return undefined;
    document.body.classList.toggle("has-bottom-nav", !hidden);
    return () => document.body.classList.remove("has-bottom-nav");
  }, [hidden]);

  useLayoutEffect(() => {
    if (hidden || typeof document === "undefined") return undefined;

    const root = document.documentElement;
    const syncOffset = () => {
      const height = Math.ceil(navRef.current?.getBoundingClientRect().height || 0);
      root.style.setProperty("--site-bottom-nav-offset", `${height}px`);
    };

    syncOffset();

    let observer;
    if (typeof ResizeObserver !== "undefined" && navRef.current) {
      observer = new ResizeObserver(syncOffset);
      observer.observe(navRef.current);
      return () => {
        observer.disconnect();
        root.style.setProperty("--site-bottom-nav-offset", "0px");
      };
    }

    // Fallback ke resize event hanya jika ResizeObserver tidak tersedia
    window.addEventListener("resize", syncOffset);
    return () => {
      window.removeEventListener("resize", syncOffset);
      root.style.setProperty("--site-bottom-nav-offset", "0px");
    };
  }, [hidden]);

  useLayoutEffect(() => {
    if (!isHome || hidden) {
      setOverDarkHero(false);
      return undefined;
    }

    if (typeof window === "undefined") return undefined;

    const evaluateOverDarkHero = () => {
      const bodyEl =
        document.querySelector(".home-page .home-body") ||
        document.querySelector('.home-page [aria-label="Produk favorit"]');

      if (!bodyEl) {
        setOverDarkHero(window.scrollY < 80);
        return;
      }

      const rect = bodyEl.getBoundingClientRect();
      const vh = window.innerHeight || 812;
      const toLightAt = vh - 56;
      const toDarkAt = vh - 24;

      setOverDarkHero((prev) => (prev ? rect.top > toLightAt : rect.top > toDarkAt));
    };

    const syncOverDarkHero = rafThrottle(evaluateOverDarkHero);
    evaluateOverDarkHero();
    const rafId = window.requestAnimationFrame(evaluateOverDarkHero);

    window.addEventListener("scroll", syncOverDarkHero, { passive: true });
    window.addEventListener("resize", syncOverDarkHero, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      syncOverDarkHero.cancel();
      window.removeEventListener("scroll", syncOverDarkHero);
      window.removeEventListener("resize", syncOverDarkHero);
    };
  }, [hidden, isHome]);

  if (hidden || typeof document === "undefined") return null;

  return createPortal(
    <nav
      ref={navRef}
      className={`bottom-nav bottom-nav--neumorphic${isHome ? "" : " bottom-nav--store"}${isPhone && shrunk ? " is-shrunk" : ""}${overDarkHero ? " is-over-dark-hero" : ""}`}
      aria-label="Navigasi utama"
    >
      <ul
        className="bottom-nav-list"
        style={{
          "--nav-count": SITE_BOTTOM_NAV.length,
          ...(activeIndex >= 0 ? { "--active-nav-index": activeIndex } : {}),
        }}
      >
        {activeIndex >= 0 ? <span className="bottom-nav-activePill" aria-hidden="true" /> : null}
        {SITE_BOTTOM_NAV.map((item) => {
          const Icon = ICONS[item.to] || House;
          const active = isNavItemActive(location.pathname, item.to);
          const navLabel = item.shortLabel || item.label;

          return (
            <li key={item.to} className="bottom-nav-itemWrap">
              <NavLink
                to={item.to}
                className={`bottom-nav-item${active ? " is-active" : ""}`}
                aria-current={active ? "page" : undefined}
                aria-label={navLabel}
                onMouseEnter={() => prefetchRoute(item.to)}
                onFocus={() => prefetchRoute(item.to)}
                onTouchStart={() => prefetchRoute(item.to)}
                onClick={(event) => {
                  if (location.pathname === item.to) {
                    event.preventDefault();
                    scrollActiveNavToTop();
                    return;
                  }
                  handleViewTransitionLinkClick(event, navigate, item.to);
                }}
              >
                <span className="bottom-nav-icon" aria-hidden="true">
                  <Icon size={20} strokeWidth={active ? 2.3 : 2} />
                </span>
                <span className="bottom-nav-label">{navLabel}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>,
    document.body
  );
}
