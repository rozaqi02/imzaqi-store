import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { isCriticalStock, isOutOfStock, isThinStock } from "./adminPerf";
import { getOrderStatusOptionsFor, CANONICAL_ORDER_STATUS_VALUES } from "../../lib/orderStatus";
import { ADMIN_TABS, resolveValidAdminTab } from "./adminTabs";
import OverviewPane from "./panes/OverviewPane";
import AdminOrderListItem from "./components/AdminOrderListItem";

describe("Admin Dashboard Refactor Verification", () => {
  it("classifies out-of-stock (0) and low-stock (1-3) consistently", () => {
    expect(isOutOfStock(0)).toBe(true);
    expect(isOutOfStock(1)).toBe(false);
    expect(isThinStock(0)).toBe(false);
    expect(isThinStock(1)).toBe(true);
    expect(isThinStock(3)).toBe(true);
    expect(isThinStock(4)).toBe(false);
    expect(isCriticalStock(0)).toBe(true);
    expect(isCriticalStock(2)).toBe(true);
    expect(isCriticalStock(5)).toBe(false);
  });

  it("shows only 5 canonical statuses by default and retains legacy status if already present", () => {
    const canonical = getOrderStatusOptionsFor("pending").map((o) => o.value);
    expect(canonical).toEqual(CANONICAL_ORDER_STATUS_VALUES);
    expect(canonical).not.toContain("pending_payment");
    expect(canonical).not.toContain("expired");

    const legacy = getOrderStatusOptionsFor("expired").map((o) => o.value);
    expect(legacy[0]).toBe("expired");
    expect(legacy.length).toBe(6);
  });

  it("validates URL tab parameters safely", () => {
    expect(resolveValidAdminTab("orders")).toBe("orders");
    expect(resolveValidAdminTab("PRODUCTS")).toBe("products");
    expect(resolveValidAdminTab("unknown_tab")).toBe("overview");
    expect(ADMIN_TABS.find((t) => t.id === "flashsale")?.label).toBe("Flash Sale");
  });

  it("renders concise OverviewPane with profit, renewal H-3, product-named stock alerts, and trend legend", () => {
    const onMarkRenewalReminded = vi.fn();
    render(
      <OverviewPane
        analyticsWindow="7d"
        setAnalyticsWindow={vi.fn()}
        analyticsLoading={false}
        analyticsSummary={{
          revenueWindow: 700000,
          costWindow: 400000,
          profitWindow: 300000,
          profitAvailable: true,
          marginPercent: 42.9,
          todayRevenue: 100000,
          todayOrders: 3,
          ordersWindow: 14,
          doneOrdersWindow: 10,
          averageOrderValue: 70000,
          conversionRatio: 14.0,
          trend: [{ key: "2026-12-24", label: "24 Des", orders: 3, revenue: 100000, views: 45 }],
          maxOrders: 3,
          maxRevenue: 100000,
          topProducts: [{ name: "Netflix Premium", quantity: 6, revenue: 210000, profit: 90000 }],
          categories: [{ category: "streaming", quantity: 6, revenue: 210000 }],
          promoUsage: [{ code: "HEMAT10", orders: 2, revenue: 60000 }],
          stockAlerts: [
            { id: "v1", product_name: "Netflix Premium", name: "1 Bulan Sharing", duration_label: "1 bulan", stock: 0 },
            { id: "v2", product_name: "Spotify", name: "1 Bulan Individual", duration_label: "1 bulan", stock: 2 },
          ],
          stockAlertTotal: 9,
          outOfStockCount: 3,
          lowStockCount: 6,
        }}
        orderStats={{
          total: 20,
          live: 4,
          done: 14,
          cancelled: 2,
          paidReported: 2,
          latePayment: 1,
          byStatus: { pending: 2, paid_reported: 2, processing: 0, done: 14, cancelled: 2 },
        }}
        storePulse={{ total_views: 500, today_views: 45, total_orders: 20, today_orders: 3 }}
        visitorStats={{ totalVisitors: 100, returningVisitors: 25, newVisitors: 75 }}
        cohortReturn={18}
        topPages={[{ path: "/produk", viewCount: 120 }]}
        funnelSummary={{ days: 7, steps: [{ event_name: "view_product", sessions: 80, rate_from_previous: 0 }] }}
        funnelUnavailable={false}
        funnelSignals={{ days: 7, paymentFailed: 1, restockTotal: 3, restockByVariant: [{ variant_id: "v1", requests: 3 }] }}
        expiringSubscriptions={[
          {
            order_item_id: "oi-1",
            order_code: "IMZ-101",
            customer_whatsapp: "081234567890",
            product_name: "Canva Pro",
            variant_name: "1 Bulan Invite",
            expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
            renewal_reminded_at: null,
          },
        ]}
        onMarkRenewalReminded={onMarkRenewalReminded}
        onSelectOrderBucket={vi.fn()}
        onOpenCriticalStock={vi.fn()}
        onQuickRestock={vi.fn()}
        onSelectTab={vi.fn()}
      />
    );

    // True total stock alert count (not capped at 6!)
    expect(screen.getByText("9")).toBeTruthy();
    // Product name displayed alongside variant name
    expect(screen.getByText("Netflix Premium · 1 Bulan Sharing")).toBeTruthy();
    expect(screen.getByText("Habis")).toBeTruthy();
    expect(screen.getByText("Sisa 2")).toBeTruthy();
    // Profit & margin surfaced
    expect(screen.getByText(/Margin 42.9%/)).toBeTruthy();
    // Late payment signal surfaced
    expect(screen.getByText(/1 telat bayar/)).toBeTruthy();
    // Renewal queue surfaced & interactive
    expect(screen.getByText("Canva Pro · 1 Bulan Invite")).toBeTruthy();
    fireEvent.click(screen.getByText("Ingatkan WA"));
    expect(onMarkRenewalReminded).toHaveBeenCalledWith("oi-1");
  });

  it("renders late_payment_report & referral badges and portals WA menu to document.body", () => {
    render(
      <AdminOrderListItem
        order={{
          id: "ord-1",
          order_code: "IMZ-900",
          created_at: "2026-12-23T10:00:00Z",
          status: "paid_reported",
          total_idr: 45000,
          items: [{ product_name: "Netflix", qty: 1 }],
          customer_whatsapp: "081234567890",
          late_payment_report: true,
          referral_code: "FRIEND10",
        }}
        isSelected={false}
        onToggleSelect={vi.fn()}
        onStatusChange={vi.fn()}
        onOpenDetail={vi.fn()}
        onCopyStatusLink={vi.fn()}
      />
    );

    expect(screen.getByText("Telat bayar")).toBeTruthy();
    expect(screen.getByText("Ref: FRIEND10")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Pilih template WhatsApp" }));
    const menu = screen.getByRole("menu");
    expect(menu.parentElement).toBe(document.body);
    expect(screen.getByText("Aksi Cepat Pesan WA")).toBeTruthy();
  });
});
