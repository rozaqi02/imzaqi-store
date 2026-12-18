import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ChevronLeft, Moon, Shield, SunMedium } from "lucide-react";
import { isNavItemActive, SITE_DESKTOP_NAV } from "../lib/siteNav";
import { prefetchRoute } from "../lib/routePrefetch";
import { handleViewTransitionLinkClick } from "../lib/viewTransition";
import { useCart } from "../context/CartContext";
import { checkAdminAccess } from "../lib/adminAuth";
import { supabase } from "../lib/supabaseClient";

import { useTheme } from "../context/ThemeContext";
import { useHeaderShrink } from "../hooks/useHeaderShrink";
import { useIsMobile } from "../hooks/useIsMobile";
import { COMPACT_NAV_MEDIA } from "../lib/breakpoints";
import { rafThrottle } from "../utils/throttle";
import PromoTicker from "./PromoTicker";
import CartIcon from "./CartIcon";
import StoreLogo from "./StoreLogo";

const HEADER_SHRINK_MS = 280;
const NAV_LINKS = SITE_DESKTOP_NAV;

function AdminHeaderLink({ to, isActive, title }) {
  return (
    <NavLink
      to={to}
      className={`header-iconAction${isActive ? " active" : ""}`}
      aria-label={title}
      title={title}
    >
      <Shield size={18} strokeWidth={2.1} />
    </NavLink>
  );
}

function ThemeToggleButton({ onToggle, isDark }) {
  return (
    <button
      type="button"
      className={`theme-toggle${isDark ? " is-dark" : ""}`}
      onClick={(e) => onToggle(e)}
      aria-label={isDark ? "Aktifkan light mode" : "Aktifkan dark mode"}
      aria-pressed={isDark}
      title={isDark ? "Light mode" : "Dark mode"}
    >
      <span className="theme-toggleGlyph theme-toggleGlyph-light" aria-hidden="true">
        <SunMedium size={13} strokeWidth={2.1} />
      </span>
      <span className="theme-toggleGlyph theme-toggleGlyph-dark" aria-hidden="true">
        <Moon size={13} strokeWidth={2.1} />
      </span>
      <span className="theme-toggleThumb" aria-hidden="true">
        {isDark ? <Moon size={16} strokeWidth={2} /> : <SunMedium size={16} strokeWidth={2} />}
      </span>
    </button>
  );
}

export default function Header() {
  const { items } = useCart();
  useHeaderShrink();
  const { isDark, toggleTheme } = useTheme();
  const cartCount = useMemo(() => items.reduce((sum, item) => sum + Number(item?.qty || 0), 0), [items]);
  const isCompactNav = useIsMobile(COMPACT_NAV_MEDIA);
  const headerRef = useRef(null);
  const navRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const [canAccessAdmin, setCanAccessAdmin] = useState(false);
  const isOnAdminRoute = location.pathname.startsWith("/admin");
  const isHome = location.pathname === "/";
  const [overDarkHero, setOverDarkHero] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.location.pathname === "/";
  });
  const [pillStyle, setPillStyle] = useState({ left: 0, top: 0, width: 0, height: 0, opacity: 0 });
  const [productMorph, setProductMorph] = useState(null);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onProductMorph = (event) => {
      const detail = event?.detail;
      if (detail && detail.active && detail.name) {
        setProductMorph(detail);
      } else {
        setProductMorph(null);
      }
    };
    window.addEventListener("imzaqi:product-header-morph", onProductMorph);
    return () => window.removeEventListener("imzaqi:product-header-morph", onProductMorph);
  }, []);

  useEffect(() => {
    if (!location.pathname.startsWith("/produk/") || location.pathname.length <= "/produk/".length) {
      setProductMorph(null);
    }
  }, [location.pathname]);

  const updatePill = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    const activeLink = nav.querySelector("a.active");
    if (activeLink) {
      setPillStyle({
        left: activeLink.offsetLeft,
        top: activeLink.offsetTop,
        width: activeLink.offsetWidth,
        height: activeLink.offsetHeight,
        opacity: 1,
      });
    } else {
      setPillStyle((prev) => ({ ...prev, opacity: 0 }));
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const syncAdmin = () => {
      checkAdminAccess().then((result) => {
        if (alive) setCanAccessAdmin(result.ok);
      });
    };
    syncAdmin();
    const { data: sub } = supabase.auth.onAuthStateChange(syncAdmin);
    return () => {
      alive = false;
      sub?.subscription?.unsubscribe?.();
    };
  }, []);

  useLayoutEffect(() => {
    // The desktop links mount after the resize event when leaving compact mode.
    if (!isCompactNav) updatePill();
  }, [isCompactNav, location.pathname, updatePill]);

  useEffect(() => {
    updatePill();
    if (typeof window === "undefined") return undefined;
    window.addEventListener("resize", updatePill);
    return () => window.removeEventListener("resize", updatePill);
  }, [updatePill]);

  useEffect(() => {
    const timer = window.setTimeout(updatePill, HEADER_SHRINK_MS + 20);
    return () => window.clearTimeout(timer);
  }, [updatePill]);

  useLayoutEffect(() => {
    if (!isHome) {
      setOverDarkHero(false);
      return undefined;
    }

    if (typeof window === "undefined") return undefined;

    const evaluateHeroHeader = () => {
      const targetEl =
        document.querySelector(".home-page .home-body") ||
        document.querySelector('.home-page [aria-label="Produk favorit"]');

      if (!targetEl) {
        setOverDarkHero(window.scrollY < 480);
        return;
      }

      const rect = targetEl.getBoundingClientRect();
      const headerBottom = Math.round(headerRef.current?.getBoundingClientRect().bottom || 72);
      const toLightAt = Math.max(48, headerBottom - 16);
      const toDarkAt = Math.max(64, headerBottom + 8);

      setOverDarkHero((prev) => (prev ? rect.top > toLightAt : rect.top > toDarkAt));
    };

    const syncHeroHeader = rafThrottle(evaluateHeroHeader);
    evaluateHeroHeader();
    const rafId = window.requestAnimationFrame(evaluateHeroHeader);

    window.addEventListener("scroll", syncHeroHeader, { passive: true });
    window.addEventListener("resize", syncHeroHeader, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      syncHeroHeader.cancel();
      window.removeEventListener("scroll", syncHeroHeader);
      window.removeEventListener("resize", syncHeroHeader);
    };
  }, [isHome]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const root = document.documentElement;
    let observer;
    let lastHeight = 0;
    const syncHeaderOffset = rafThrottle(() => {
      const nextHeight = Math.ceil(headerRef.current?.getBoundingClientRect().height || 0);
      if (nextHeight && nextHeight !== lastHeight) {
        lastHeight = nextHeight;
        root.style.setProperty("--site-header-offset", `${nextHeight}px`);
      }
    });

    syncHeaderOffset();

    if (typeof ResizeObserver !== "undefined" && headerRef.current) {
      observer = new ResizeObserver(syncHeaderOffset);
      observer.observe(headerRef.current);
    } else {
      window.addEventListener("resize", syncHeaderOffset);
    }

    return () => {
      syncHeaderOffset.cancel();
      window.removeEventListener("resize", syncHeaderOffset);
      observer?.disconnect();
    };
  }, [location.pathname]);

  return (
    <>
      <header
        ref={headerRef}
        className={`header is-shrunk${isHome ? "" : " header--store"}${overDarkHero ? " is-over-dark-hero" : ""}${productMorph ? " is-product-morph" : ""}`}
      >
        <PromoTicker />
        <div className="container header-inner">
          {productMorph ? (
            <>
              <button
                type="button"
                className="header-morphBack"
                onClick={() => {
                  if (typeof productMorph.onBack === "function") productMorph.onBack();
                  else navigate("/produk");
                }}
                aria-label="Kembali ke katalog"
              >
                <ChevronLeft size={20} strokeWidth={2.4} aria-hidden="true" />
              </button>

              <button
                type="button"
                className="header-morphProduct"
                onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                aria-label={`${productMorph.name} — gulir ke atas`}
              >
                <span className="header-morphIcon" aria-hidden="true">
                  {productMorph.icon ? (
                    <img src={productMorph.icon} alt="" decoding="async" />
                  ) : (
                    <span>{String(productMorph.name || "P").slice(0, 1).toUpperCase()}</span>
                  )}
                </span>
                <span className="header-morphText">
                  <strong className="header-morphName">{productMorph.name}</strong>
                  <span className="header-morphBrand">imzaqi.store</span>
                </span>
              </button>
            </>
          ) : null}

          <Link to="/" className="brand" aria-label="Beranda Imzaqi Store">
            <StoreLogo className="brand-img" alt="" />
          </Link>

          {!isCompactNav ? (
            <nav ref={navRef} className="nav desktop-only" aria-label="Navigasi utama">
              <div
                className="nav-active-pill"
                style={{
                  transform: `translate(${pillStyle.left}px, ${pillStyle.top}px)`,
                  width: `${pillStyle.width}px`,
                  height: `${pillStyle.height}px`,
                  opacity: pillStyle.opacity,
                }}
              />
              {NAV_LINKS.map((link) => {
                const isActive = isNavItemActive(location.pathname, link.to);
                return (
                  <Link
                    key={link.to}
                    to={link.to}
                    className={isActive ? "active" : ""}
                    aria-current={isActive ? "page" : undefined}
                    onMouseEnter={() => prefetchRoute(link.to)}
                    onFocus={() => prefetchRoute(link.to)}
                    onTouchStart={() => prefetchRoute(link.to)}
                    onClick={(event) => handleViewTransitionLinkClick(event, navigate, link.to)}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>
          ) : null}

          <div className="header-actions">
            <div className="header-toggles">
              <ThemeToggleButton onToggle={toggleTheme} isDark={isDark} />
              {canAccessAdmin ? (
                <AdminHeaderLink
                  to="/admin/dashboard"
                  isActive={isOnAdminRoute}
                  title="Admin Dashboard"
                />
              ) : null}
            </div>

            <div className="header-cart-container">
              <Link
                to="/checkout"
                state={location.pathname === "/checkout" ? undefined : { backgroundLocation: location }}
                className="header-cart"
                aria-label={
                  cartCount > 0
                    ? `Buka checkout, ${cartCount} item di keranjang`
                    : "Buka checkout, keranjang kosong"
                }
              >
                <CartIcon />
                {cartCount > 0 ? (
                  <span className="pill">
                    {cartCount}
                  </span>
                ) : null}
              </Link>
            </div>
          </div>
        </div>
      </header>
      {!isOnAdminRoute && typeof document !== "undefined"
        ? createPortal(
            <div
              className={`viewport-edgeScrim viewport-edgeScrim--bottom${overDarkHero ? " is-over-dark-hero" : ""}`}
              aria-hidden="true"
            />,
            document.body
          )
        : null}
    </>
  );
}
