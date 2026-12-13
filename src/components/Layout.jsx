import React from "react";
import { useLocation } from "react-router-dom";
import Header from "./Header";
import BottomNav from "./BottomNav";
import Footer from "./Footer";
import { isFunnelPath } from "../hooks/useFunnelRoute";
import { useRevealOnScroll } from "../hooks/useRevealOnScroll";
import { useAdaptiveMotion } from "../hooks/useAdaptiveMotion";
import { useRouteDirection } from "../hooks/useRouteDirection";
import { PHONE_LAYOUT_MEDIA } from "../lib/breakpoints";
import { useIsMobile } from "../hooks/useIsMobile";
import { commitViewTransition } from "../lib/viewTransition";

export default function Layout({ children, routeKey, fallback }) {
  const location = useLocation();
  const revealKey = routeKey || location.pathname;
  const isAdminDashboardRoute = location.pathname.startsWith("/admin/dashboard");
  const isCheckoutOverlay =
    location.pathname === "/checkout" && Boolean(location.state?.backgroundLocation);
  const isCheckoutRoute = location.pathname === "/checkout" && !isCheckoutOverlay;
  const isCatalogRoute =
    revealKey === "/produk" || revealKey.startsWith("/produk/");

  const isMobile = useIsMobile(PHONE_LAYOUT_MEDIA);

  useAdaptiveMotion();
  const routeDirection = useRouteDirection(revealKey);
  useRevealOnScroll(revealKey);

  const hideFooter = isAdminDashboardRoute || (isCheckoutRoute && isMobile);
  const hideStoreChrome = isAdminDashboardRoute; // full-screen admin app shell
  // A checkout drawer still sits on top of the storefront, so keep the
  // storefront chrome (including the promo ticker) visible behind it.
  const isFunnel = isFunnelPath(location.pathname) && !isCheckoutOverlay;

  React.useLayoutEffect(() => {
    // Let nested layout effects finish restoring filters and scroll first.
    queueMicrotask(() => commitViewTransition(revealKey));
  }, [revealKey]);

  React.useLayoutEffect(() => {
    if (typeof document === "undefined") return undefined;
    document.body.classList.toggle("is-funnel", isFunnel);
    document.body.classList.toggle("is-admin-app", hideStoreChrome);
    if (hideStoreChrome) {
      document.documentElement.style.setProperty("--site-header-offset", "0px");
    }
    return () => {
      document.body.classList.remove("is-funnel");
      document.body.classList.remove("is-admin-app");
    };
  }, [isFunnel, hideStoreChrome]);

  return (
    <div className={`app-shell${hideStoreChrome ? " app-shell--admin" : ""}`}>
      <div className="global-bg" aria-hidden="true" />
      <div className="global-noise" aria-hidden="true" />

      {hideStoreChrome ? null : <Header />}
      <main
        className={`app-main${isAdminDashboardRoute ? " app-main-admin" : ""}${isCatalogRoute ? " app-main-catalog" : ""}${isCheckoutRoute ? " app-main-checkout" : ""}`}
      >
        {/* Keep the boundary mounted so React can retain the previous route during a lazy import. */}
        <React.Suspense fallback={fallback}>
          <div key={revealKey} className={`route-transition route-transition--${routeDirection}`}>
            {children}
          </div>
        </React.Suspense>
      </main>
      {hideFooter ? null : <Footer />}
      {hideStoreChrome ? null : <BottomNav />}
    </div>
  );
}
