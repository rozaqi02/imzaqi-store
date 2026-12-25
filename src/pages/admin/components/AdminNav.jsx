import React, { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  Box,
  ChevronRight,
  ExternalLink,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Sun,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useOptionalTheme } from "../../../context/ThemeContext";
import {
  ADMIN_NAV_GROUPS,
  ADMIN_TAB_ICONS,
  MOBILE_PRIMARY_TAB_IDS,
} from "../adminTabs";

export { ADMIN_NAV_GROUPS, MOBILE_PRIMARY_TAB_IDS };
export const ADMIN_NAV_ICONS_FALLBACK = ADMIN_TAB_ICONS;

function getTabBadge(tabId, ctx) {
  if (tabId === "orders") {
    const count = ctx.newOrderCount > 0 ? ctx.newOrderCount : ctx.liveOrders;
    if (count > 0) {
      return {
        tone: ctx.newOrderCount > 0 ? "accent" : ctx.latePaymentCount > 0 ? "danger" : "warn",
        value: count > 99 ? "99+" : String(count),
        label:
          ctx.newOrderCount > 0
            ? `${count} pesanan baru`
            : `${count} pesanan perlu diproses`,
      };
    }
  }
  if (tabId === "products" && ctx.stockAlertCount > 0) {
    return {
      tone: ctx.outOfStockCount > 0 ? "danger" : "warn",
      value: ctx.stockAlertCount > 99 ? "99+" : String(ctx.stockAlertCount),
      label: `${ctx.stockAlertCount} varian stok kritis`,
    };
  }
  if (tabId === "flashsale" && ctx.flashSaleEndingSoon) {
    return {
      tone: "warn",
      value: "!",
      label: "Flash sale hampir berakhir",
    };
  }
  if (tabId === "testimonials" && ctx.pendingTestimonialsCount > 0) {
    return {
      tone: "warn",
      value: ctx.pendingTestimonialsCount > 99 ? "99+" : String(ctx.pendingTestimonialsCount),
      label: `${ctx.pendingTestimonialsCount} ulasan menunggu moderasi`,
    };
  }
  return null;
}

function AdminNavItem({ tab, Icon, active, collapsed, onSelect, badge }) {
  const hint = tab.hint || "";
  return (
    <button
      type="button"
      className={`adm-navItem${active ? " is-active" : ""}`}
      aria-current={active ? "page" : undefined}
      onClick={() => onSelect(tab.id)}
      title={collapsed ? `${tab.label}${badge ? ` (${badge.value})` : ""} — ${hint}` : hint}
    >
      <span className="adm-navItemIcon" aria-hidden="true">
        <Icon size={18} strokeWidth={2} />
        {collapsed && badge ? (
          <span className={`adm-navDot adm-navDot--${badge.tone}`}>{badge.value}</span>
        ) : null}
      </span>
      <span className="adm-navItemCopy">
        <span className="adm-navItemLabel">{tab.label}</span>
      </span>
      {!collapsed && badge ? (
        <span className={`adm-navBadge adm-navBadge--${badge.tone}`} title={badge.label}>
          {badge.value}
        </span>
      ) : null}
    </button>
  );
}

export function AdminSidebar({
  tabs,
  activeTabId,
  onSelectTab,
  icons = ADMIN_TAB_ICONS,
  greetingName = "Admin",
  adminEmail = "",
  todayOrders = 0,
  liveOrders = 0,
  newOrderCount = 0,
  latePaymentCount = 0,
  stockAlertCount = 0,
  outOfStockCount = 0,
  pendingTestimonialsCount = 0,
  flashSaleEndingSoon = false,
  onLogout,
  collapsed = false,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
}) {
  const tabsById = useMemo(() => Object.fromEntries(tabs.map((t) => [t.id, t])), [tabs]);
  const alertCtx = {
    newOrderCount,
    liveOrders,
    latePaymentCount,
    stockAlertCount,
    outOfStockCount,
    pendingTestimonialsCount,
    flashSaleEndingSoon,
  };
  const avatarInitial = String(greetingName || "A").trim().slice(0, 1).toUpperCase() || "A";

  useEffect(() => {
    if (!mobileOpen) return undefined;
    function onKeyDown(e) {
      if (e.key === "Escape") onCloseMobile?.();
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen, onCloseMobile]);

  function handleNavClick(id) {
    onSelectTab(id);
    onCloseMobile?.();
  }

  const drawerMarkup = (
    <>
      {mobileOpen ? (
        <button
          type="button"
          className="adm-drawerBackdrop"
          aria-label="Tutup menu sidebar"
          onClick={onCloseMobile}
        />
      ) : null}

      <aside
        className={`adm-sidebar${collapsed ? " is-collapsed" : ""}${mobileOpen ? " is-mobile-open" : ""}`}
        aria-label="Navigasi admin"
      >
        <header className="adm-sidebarHead">
          <div className="adm-sidebarBrandWrap">
            <div className="adm-sidebarLogo" aria-hidden="true">
              <svg viewBox="0 0 32 32" width="22" height="22" fill="none" aria-hidden="true">
                <rect x="4" y="6" width="5.5" height="20" rx="2.75" fill="#ffffff" />
                <path
                  d="M13 26V8.5C13 7.12 14.12 6 15.5 6H16.2C17.15 6 18.02 6.54 18.44 7.39L20.5 11.6L22.56 7.39C22.98 6.54 23.85 6 24.8 6H25.5C26.88 6 28 7.12 28 8.5V26H23.2V15.4L21.95 17.95C21.35 19.18 19.65 19.18 19.05 17.95L17.8 15.4V26H13Z"
                  fill="#ffffff"
                />
              </svg>
            </div>
            {!collapsed ? (
              <div className="adm-sidebarBrand">
                <strong className="adm-sidebarGreeting">Imzaqi Store</strong>
                <span className="adm-sidebarRole">Admin Panel</span>
              </div>
            ) : null}
          </div>

          {onToggleCollapse ? (
            <button
              type="button"
              className="adm-sidebarCollapseBtn adm-desktopToggle"
              onClick={onToggleCollapse}
              aria-label={collapsed ? "Lebarkan sidebar" : "Ciutkan sidebar"}
              title={collapsed ? "Lebarkan sidebar" : "Ciutkan sidebar"}
            >
              {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
          ) : null}

          {onCloseMobile ? (
            <button
              type="button"
              className="adm-sidebarCollapseBtn adm-mobileDrawerClose"
              onClick={onCloseMobile}
              aria-label="Tutup sidebar"
            >
              <X size={18} />
            </button>
          ) : null}
        </header>

        {!collapsed ? (
          <div className="adm-sidebarStats" aria-label="Status operasional singkat">
            <button
              type="button"
              className="adm-statPill adm-statPill--btn"
              onClick={() => handleNavClick("orders")}
              title="Buka pesanan perlu aksi"
            >
              <span>Perlu Aksi</span>
              <strong>{liveOrders}</strong>
            </button>
            <button
              type="button"
              className="adm-statPill adm-statPill--btn"
              onClick={() => handleNavClick("overview")}
              title="Lihat ringkasan hari ini"
            >
              <span>Hari Ini</span>
              <strong>{todayOrders}</strong>
            </button>
          </div>
        ) : null}

        <nav className="adm-sidebarNav" aria-label="Menu utama admin">
          {ADMIN_NAV_GROUPS.map((group) => (
            <div key={group.key} className="adm-navGroup">
              {!collapsed ? (
                <div className="adm-navGroupLabel">{group.label}</div>
              ) : (
                <div className="adm-navGroupDivider" aria-hidden="true" />
              )}
              <div className="adm-navGroupItems">
                {group.tabIds.map((id) => {
                  const tab = tabsById[id];
                  if (!tab) return null;
                  const Icon = icons[id] || ADMIN_TAB_ICONS[id] || Box;
                  return (
                    <AdminNavItem
                      key={id}
                      tab={tab}
                      Icon={Icon}
                      active={activeTabId === id}
                      collapsed={collapsed}
                      onSelect={handleNavClick}
                      badge={getTabBadge(id, alertCtx)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <footer className="adm-sidebarFoot">
          {!collapsed ? (
            <div className="adm-profileCard">
              <div className="adm-profileAvatar" aria-hidden="true">
                {avatarInitial}
              </div>
              <div className="adm-profileCopy">
                <strong>{greetingName}</strong>
                {adminEmail ? <span title={adminEmail}>{adminEmail}</span> : <span>Administrator</span>}
              </div>
            </div>
          ) : null}

          <div className="adm-sidebarFootActions">
            <a
              className="adm-footBtn"
              href="/"
              target="_blank"
              rel="noreferrer"
              title="Buka halaman toko"
            >
              <ExternalLink size={15} aria-hidden="true" />
              {!collapsed ? <span>Lihat Toko</span> : null}
            </a>

            <button
              className="adm-footBtn adm-footBtn--danger"
              type="button"
              onClick={onLogout}
              title="Keluar dari admin"
            >
              <LogOut size={15} aria-hidden="true" />
              {!collapsed ? <span>Keluar</span> : null}
            </button>
          </div>
        </footer>
      </aside>
    </>
  );

  // Portal mobile drawer directly into document.body so fixed 100dvh positioning
  // is never clipped or shifted by ancestor scroll/layout containers.
  if (mobileOpen && typeof document !== "undefined") {
    return createPortal(drawerMarkup, document.body);
  }

  return drawerMarkup;
}

export function AdminTopbar({
  activeTab,
  loading = false,
  syncLabel = "",
  soundEnabled = true,
  onToggleSound,
  onRefresh,
  onOpenMobileMenu,
}) {
  const themeCtx = useOptionalTheme();
  const isDark = themeCtx?.isDark ?? false;

  return (
    <header className="adm-topbar" aria-label="Header panel admin">
      <div className="adm-topbarLeft">
        {onOpenMobileMenu ? (
          <button
            type="button"
            className="adm-topbarIconBtn adm-mobileMenuBtn"
            onClick={onOpenMobileMenu}
            aria-label="Buka menu navigasi"
          >
            <Menu size={18} aria-hidden="true" />
          </button>
        ) : null}

        <div className="adm-topbarTitleGroup">
          <div className="adm-breadcrumb" aria-label="Breadcrumb">
            <span className="adm-breadcrumbRoot">Admin</span>
            <ChevronRight size={13} className="adm-breadcrumbSep" aria-hidden="true" />
            <h1 className="adm-pageTitle">{activeTab?.label || "Ringkasan"}</h1>
          </div>
          {activeTab?.hint ? <span className="adm-topbarSub">{activeTab.hint}</span> : null}
        </div>
      </div>

      <div className="adm-topbarRight">
        {syncLabel ? (
          <span className="adm-topbarSync" title={syncLabel}>
            <span className="adm-liveSyncDot" aria-hidden="true" />
            <span>{syncLabel}</span>
          </span>
        ) : null}

        <button
          type="button"
          className="adm-topbarBtn"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Sinkronisasi data"
          title="Muat ulang data"
        >
          <RefreshCw size={15} className={loading ? "adm-spin" : ""} aria-hidden="true" />
          <span className="adm-topbarBtnLabel">Sinkron</span>
        </button>

        {onToggleSound ? (
          <button
            type="button"
            className={`adm-topbarIconBtn${soundEnabled ? " is-active" : ""}`}
            onClick={onToggleSound}
            aria-label={soundEnabled ? "Matikan suara notifikasi order" : "Aktifkan suara notifikasi order"}
            title={soundEnabled ? "Suara notifikasi aktif" : "Suara notifikasi senyap"}
          >
            {soundEnabled ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
          </button>
        ) : null}

        {themeCtx?.toggleTheme ? (
          <button
            type="button"
            className="adm-topbarIconBtn"
            onClick={themeCtx.toggleTheme}
            aria-label={isDark ? "Ubah ke tema terang" : "Ubah ke tema gelap"}
            title={isDark ? "Tema terang" : "Tema gelap"}
          >
            {isDark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          </button>
        ) : null}
      </div>
    </header>
  );
}

export function AdminMobileNav({
  tabs,
  activeTabId,
  onSelectTab,
  icons = ADMIN_TAB_ICONS,
  liveOrders = 0,
  newOrderCount = 0,
  latePaymentCount = 0,
  stockAlertCount = 0,
  outOfStockCount = 0,
  pendingTestimonialsCount = 0,
  flashSaleEndingSoon = false,
  onOpenDrawer,
}) {
  const tabsById = useMemo(() => Object.fromEntries(tabs.map((t) => [t.id, t])), [tabs]);
  const alertCtx = {
    newOrderCount,
    liveOrders,
    latePaymentCount,
    stockAlertCount,
    outOfStockCount,
    pendingTestimonialsCount,
    flashSaleEndingSoon,
  };
  const primaryTabs = MOBILE_PRIMARY_TAB_IDS.map((id) => tabsById[id]).filter(Boolean);
  const hasSecondaryActive = !MOBILE_PRIMARY_TAB_IDS.includes(activeTabId);
  const secondaryBadge =
    pendingTestimonialsCount > 0
      ? {
          tone: "warn",
          value: pendingTestimonialsCount > 99 ? "99+" : String(pendingTestimonialsCount),
        }
      : flashSaleEndingSoon
        ? { tone: "warn", value: "!" }
        : null;

  if (typeof document === "undefined") return null;

  return createPortal(
    <nav className="adm-dock" aria-label="Navigasi cepat mobile">
      {primaryTabs.map((tab) => {
        const Icon = icons[tab.id] || ADMIN_TAB_ICONS[tab.id] || Box;
        const badge = getTabBadge(tab.id, alertCtx);
        const label = tab.shortLabel || tab.label;
        return (
          <button
            key={tab.id}
            type="button"
            className={`adm-dockBtn${activeTabId === tab.id ? " is-active" : ""}`}
            aria-current={activeTabId === tab.id ? "page" : undefined}
            onClick={() => onSelectTab(tab.id)}
          >
            <span className="adm-dockIcon">
              <Icon size={19} strokeWidth={2} />
              {badge ? <span className={`adm-navDot adm-navDot--${badge.tone}`}>{badge.value}</span> : null}
            </span>
            <span className="adm-dockLabel">{label}</span>
          </button>
        );
      })}
      <button
        type="button"
        className={`adm-dockBtn${hasSecondaryActive ? " is-active" : ""}`}
        onClick={onOpenDrawer}
        aria-label="Buka semua menu admin"
      >
        <span className="adm-dockIcon">
          <Menu size={19} strokeWidth={2} />
          {secondaryBadge ? (
            <span className={`adm-navDot adm-navDot--${secondaryBadge.tone}`}>
              {secondaryBadge.value}
            </span>
          ) : null}
        </span>
        <span className="adm-dockLabel">Menu</span>
      </button>
    </nav>,
    document.body
  );
}
