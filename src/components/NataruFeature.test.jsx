import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  PROMOTION_DEFAULTS,
  normalizePromotion,
  validatePromotion,
} from "../lib/storefrontPromotions";
import ChristmasThemeLayer, { CHRISTMAS_THEME_EVENT } from "./ChristmasThemeLayer";
import NataruPopupContent, {
  MAX_NATARU_FLASH_OFFERS,
  getNataruFlashLayout,
} from "./NataruPopupContent";
import StorefrontPromotionSettings from "../pages/admin/components/StorefrontPromotionSettings";

const mocks = vi.hoisted(() => ({
  fetchSettings: vi.fn(),
  upsertSetting: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("../lib/api", () => ({
  fetchSettings: mocks.fetchSettings,
  upsertSetting: mocks.upsertSetting,
}));

vi.mock("../context/ToastContext", () => ({
  useToast: () => ({
    success: mocks.toastSuccess,
    error: mocks.toastError,
  }),
}));

describe("Christmas theme & Nataru banner/popup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete document.documentElement.dataset.season;
    mocks.fetchSettings.mockResolvedValue({
      christmas_theme: { enabled: false, snowfall: true },
    });
    mocks.upsertSetting.mockResolvedValue();
  });

  it("normalizes and validates christmas_theme, nataru_banner, and nataru_popup", () => {
    expect(normalizePromotion("christmas_theme", undefined)).toEqual({
      enabled: false,
      snowfall: true,
    });
    expect(normalizePromotion("christmas_theme", { enabled: true, snowfall: false })).toEqual({
      enabled: true,
      snowfall: false,
    });

    expect(normalizePromotion("nataru_banner", { enabled: true, text: "  Promo Akhir Tahun  " })).toMatchObject({
      enabled: true,
      text: "Promo Akhir Tahun",
      link: "/produk",
    });

    expect(normalizePromotion("nataru_popup", { enabled: true, show_on: "home" })).toMatchObject({
      enabled: true,
      show_on: "home",
      title: PROMOTION_DEFAULTS.nataru_popup.title,
    });

    expect(validatePromotion("nataru_banner", { enabled: true, text: "", link: "javascript:alert(1)" })).toMatchObject({
      text: expect.any(String),
      link: expect.any(String),
    });
    expect(validatePromotion("nataru_popup", { enabled: true, title: "", link: "/produk" })).toMatchObject({
      title: expect.any(String),
    });
  });

  it("applies data-season='christmas' and snowfall dynamically via settings and event", async () => {
    const { container } = render(<ChristmasThemeLayer />);

    await waitFor(() => {
      expect(mocks.fetchSettings).toHaveBeenCalled();
    });
    expect(document.documentElement.dataset.season).toBeUndefined();
    expect(container.querySelector(".christmas-snow")).toBeNull();

    // Enable via live event (simulating Admin Settings save)
    window.dispatchEvent(
      new CustomEvent(CHRISTMAS_THEME_EVENT, { detail: { enabled: true, snowfall: true } })
    );

    await waitFor(() => {
      expect(document.documentElement.dataset.season).toBe("christmas");
    });
    expect(container.querySelector(".christmas-snow")).not.toBeNull();

    // Disable snowfall while keeping theme
    window.dispatchEvent(
      new CustomEvent(CHRISTMAS_THEME_EVENT, { detail: { enabled: true, snowfall: false } })
    );

    await waitFor(() => {
      expect(container.querySelector(".christmas-snow")).toBeNull();
    });
    expect(document.documentElement.dataset.season).toBe("christmas");
  });

  it("renders NataruPopupContent with badge, promo code, flash sale offers, and callbacks", () => {
    const onNavigate = vi.fn();
    const onSuppress = vi.fn();
    const onSelectOffer = vi.fn();
    const sampleOffer = {
      id: "fs-1",
      product: { id: "p1", name: "Canva Pro", slug: "canva", icon_url: "" },
      variant: { id: "v1", name: "Canva Pro", duration_label: "2 bulan" },
      originalPrice: 9000,
      discountedPrice: 4500,
      discountPercent: 50,
    };

    render(
      <NataruPopupContent
        config={{
          badge: "NATARU 2026",
          title: "Diskon Natal & Tahun Baru",
          description: "Gunakan kode untuk hemat lebih banyak.",
          button_text: "Cek promo",
          promo_code: "NATARU26",
        }}
        flashOffers={[sampleOffer]}
        onSelectOffer={onSelectOffer}
        onNavigate={onNavigate}
        onSuppress={onSuppress}
      />
    );

    expect(screen.getByText("NATARU 2026")).toBeTruthy();
    expect(screen.getByText("Diskon Natal & Tahun Baru")).toBeTruthy();
    expect(screen.getByText("NATARU26")).toBeTruthy();
    expect(screen.getByText("Flash Sale Aktif")).toBeTruthy();
    expect(screen.getByText("Canva Pro")).toBeTruthy();
    expect(screen.getByText("−50%")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Lihat Flash Sale Canva Pro/i }));
    expect(onSelectOffer).toHaveBeenCalledWith(sampleOffer);

    fireEvent.click(screen.getByRole("button", { name: /Cek promo/i }));
    expect(onNavigate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Jangan tampilkan hari ini/i }));
    expect(onSuppress).toHaveBeenCalledTimes(1);
  });

  it("adapts NataruPopupContent layout by item count and caps flash sale offers at 10", () => {
    expect(MAX_NATARU_FLASH_OFFERS).toBe(10);
    expect(getNataruFlashLayout(0)).toBe("stack");
    expect(getNataruFlashLayout(3)).toBe("stack");
    expect(getNataruFlashLayout(4)).toBe("grid");
    expect(getNataruFlashLayout(6)).toBe("grid");
    expect(getNataruFlashLayout(7)).toBe("dense");
    expect(getNataruFlashLayout(10)).toBe("dense");

    const makeOffers = (count) =>
      Array.from({ length: count }, (_, idx) => ({
        id: `fs-${idx + 1}`,
        product: { id: `p-${idx + 1}`, name: `Produk ${idx + 1}`, slug: `produk-${idx + 1}`, icon_url: "" },
        variant: { id: `v-${idx + 1}`, name: "Private", duration_label: "1 bulan" },
        originalPrice: 20000,
        discountedPrice: 15000,
        discountPercent: 25,
      }));

    const { container, rerender } = render(
      <NataruPopupContent config={{ title: "Promo Nataru" }} flashOffers={makeOffers(4)} />
    );
    expect(container.querySelector(".nataru-popup-content")?.getAttribute("data-flash-layout")).toBe("grid");
    expect(container.querySelectorAll(".nataru-flashItem")).toHaveLength(4);
    expect(screen.getByText("4 promo")).toBeTruthy();

    rerender(<NataruPopupContent config={{ title: "Promo Nataru" }} flashOffers={makeOffers(12)} />);
    expect(container.querySelector(".nataru-popup-content")?.getAttribute("data-flash-layout")).toBe("dense");
    expect(container.querySelector(".nataru-popup-content")?.getAttribute("data-flash-count")).toBe("10");
    expect(container.querySelectorAll(".nataru-flashItem")).toHaveLength(10);
    expect(screen.getByText("10 dari 12 promo")).toBeTruthy();
  });

  it("lets admin toggle and save christmas_theme, nataru_banner, and nataru_popup in Settings", async () => {
    const onSaved = vi.fn();
    const eventSpy = vi.fn();
    window.addEventListener(CHRISTMAS_THEME_EVENT, eventSpy);

    render(
      <StorefrontPromotionSettings
        settings={{}}
        products={[]}
        flashSales={[]}
        onSaved={onSaved}
      />
    );

    // Toggle & save Christmas theme
    fireEvent.click(screen.getByRole("switch", { name: "Aktifkan tema Natal" }));
    fireEvent.click(screen.getByRole("button", { name: /Simpan tema Natal/i }));

    await waitFor(() => {
      expect(mocks.upsertSetting).toHaveBeenCalledWith("christmas_theme", {
        enabled: true,
        snowfall: true,
      });
    });
    expect(eventSpy).toHaveBeenCalled();

    // Toggle & save Nataru banner
    fireEvent.click(screen.getByRole("switch", { name: "Aktifkan banner Nataru" }));
    fireEvent.click(screen.getByRole("button", { name: /Simpan banner Nataru/i }));

    await waitFor(() => {
      expect(mocks.upsertSetting).toHaveBeenCalledWith(
        "nataru_banner",
        expect.objectContaining({ enabled: true, badge: "NATARU 2026" })
      );
    });

    // Toggle & save Nataru popup
    fireEvent.click(screen.getByRole("switch", { name: "Aktifkan pop-up Nataru" }));
    fireEvent.click(screen.getByRole("button", { name: /Simpan pop-up Nataru/i }));

    await waitFor(() => {
      expect(mocks.upsertSetting).toHaveBeenCalledWith(
        "nataru_popup",
        expect.objectContaining({ enabled: true, badge: "SPESIAL NATARU" })
      );
    });

    window.removeEventListener(CHRISTMAS_THEME_EVENT, eventSpy);
  });
});
