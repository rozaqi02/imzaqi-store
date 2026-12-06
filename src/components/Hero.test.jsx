import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Hero from "./Hero";

// Mock supabase client
vi.mock("../lib/supabaseClient", () => ({
  supabase: {
    channel: () => ({
      on: () => ({
        subscribe: () => ({}),
      }),
      presenceState: () => ({}),
      track: () => Promise.resolve(),
    }),
    removeChannel: () => {},
  },
}));

// Mock useLiveStats
vi.mock("../hooks/useLiveStats", () => ({
  useLiveStats: () => ({
    last7DaysViews: 1250,
    totalOrders: 340,
  }),
}));

beforeEach(() => {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));

  global.IntersectionObserver = class {
    constructor(callback) {
      this.callback = callback;
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

describe("Hero Component & Headline Entrance", () => {
  it("renders the hero with proper accessible label and headline", () => {
    render(
      <MemoryRouter>
        <Hero products={[]} />
      </MemoryRouter>
    );

    const heroSection = screen.getByRole("region", { name: "Marketplace Hero" });
    expect(heroSection).toBeInTheDocument();

    const headline = screen.getByRole("heading", { level: 1 });
    expect(headline).toHaveAttribute("aria-label", "Langganan premium gak harus mahal.");
    expect(headline).toHaveClass("hx-headline", "hx-headline--kinetic");
  });

  it("handles empty or undefined products prop gracefully", () => {
    const { container } = render(
      <MemoryRouter>
        <Hero />
      </MemoryRouter>
    );

    expect(container.querySelector(".hx-headline")).toBeInTheDocument();
    expect(screen.getByText("Langganan")).toBeInTheDocument();
    expect(screen.getByText("mahal.")).toBeInTheDocument();
  });

  it("renders all 5 words across 2 lines with clean kinetic structure and no pen-nib or clip ink hacks", () => {
    const { container } = render(
      <MemoryRouter>
        <Hero products={[]} />
      </MemoryRouter>
    );

    // Verify all 5 words are in DOM
    const word0 = container.querySelector(".hx-word-0");
    const word1 = container.querySelector(".hx-word-1");
    const word2 = container.querySelector(".hx-word-2");
    const word3 = container.querySelector(".hx-word-3");
    const word4 = container.querySelector(".hx-word-4");

    expect(word0).toHaveTextContent("Langganan");
    expect(word1).toHaveTextContent("premium");
    expect(word2).toHaveTextContent("gak");
    expect(word3).toHaveTextContent("harus");
    expect(word4).toHaveTextContent("mahal.");

    // Line 1 ("Langganan premium") is solid, Line 2 ("gak harus mahal.") is the unified accent phrase
    expect(word0).not.toHaveClass("hx-headline-gradient");
    expect(word1).not.toHaveClass("hx-headline-gradient");
    expect(word2).toHaveClass("hx-headline-gradient");
    expect(word3).toHaveClass("hx-headline-gradient");
    expect(word4).toHaveClass("hx-headline-gradient");

    // Old writing nib and measure hacks must NOT exist
    expect(container.querySelector(".hx-penNib")).toBeNull();
    expect(container.querySelector(".hx-typeMeasure")).toBeNull();
    expect(container.querySelector(".hx-writeInk")).toBeNull();
  });

  it("renders call-to-action buttons without hero subtitle", () => {
    const { container } = render(
      <MemoryRouter>
        <Hero products={[]} />
      </MemoryRouter>
    );

    expect(container.querySelector(".hx-subtitle")).toBeNull();
    expect(screen.queryByText(/Pilih paket, bayar QRIS/i)).toBeNull();

    const catalogBtn = screen.getByRole("link", { name: /Lihat Katalog/i });
    expect(catalogBtn).toHaveAttribute("href", "/produk");

    // Hanya satu CTA utama; cek pesanan sudah ada di navbar dan bottom nav.
    expect(screen.queryByRole("link", { name: /Cek Pesananmu/i })).toBeNull();
  });

  it("renders hero trust bar with verified store proof and guarantees", () => {
    render(
      <MemoryRouter>
        <Hero products={[]} />
      </MemoryRouter>
    );

    expect(screen.getByText(/pesanan sukses/i)).toBeInTheDocument();
    expect(screen.getByText(/Bayar QRIS/i)).toBeInTheDocument();
    expect(screen.getByText(/Admin 08\.00/i)).toBeInTheDocument();
  });

  it("shows a price anchor (floored at Rp5.000) and best-selling names from real product data", () => {
    const products = [
      { id: "a", name: "Netflix Premium", is_active: true, product_variants: [{ id: "v1", is_active: true, price_idr: 6000, sold_count: 40 }] },
      { id: "b", name: "Canva Pro", is_active: true, product_variants: [{ id: "v2", is_active: true, price_idr: 5000, sold_count: 30 }] },
      { id: "c", name: "Cek AI ZeroGPT", is_active: true, product_variants: [{ id: "v3", is_active: true, price_idr: 1000, sold_count: 2 }] },
    ];
    const { container } = render(
      <MemoryRouter>
        <Hero products={products} />
      </MemoryRouter>
    );
    const offer = container.querySelector(".hx-offer");
    expect(offer).not.toBeNull();
    expect(offer.textContent).toContain("Rp5.000");
    expect(offer.textContent).not.toContain("Rp1.000");
    expect(offer.textContent).toContain("Netflix Premium, Canva Pro");
  });

  it("assigns index-based stagger css variable --w to all headline words", () => {
    const { container } = render(
      <MemoryRouter>
        <Hero products={[]} />
      </MemoryRouter>
    );

    const words = container.querySelectorAll(".hx-headline-word");
    expect(words).toHaveLength(5);
    words.forEach((word, index) => {
      expect(word.style.getPropertyValue("--w")).toBe(String(index));
    });
  });

  it("latches hero visibility once active, preventing re-trigger or FOUC on visibility changes", () => {
    const { container } = render(
      <MemoryRouter>
        <Hero products={[]} />
      </MemoryRouter>
    );

    const section = container.querySelector(".hx-hero");
    expect(section).toHaveAttribute("data-hero-active", "true");

    // Simulate tab switch (document hidden)
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));

    // Latching state ensures active remains true, so animation doesn't reset/flicker
    expect(section).toHaveAttribute("data-hero-active", "true");

    // Restore document.hidden
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(section).toHaveAttribute("data-hero-active", "true");
  });
});

describe("Hero Animation CSS Guardrails", () => {
  const heroAnimCss = readFileSync(
    resolve(process.cwd(), "src/css/hero-animations.css"),
    "utf8"
  );
  const homeCss = readFileSync(
    resolve(process.cwd(), "src/css/pages/Home.css"),
    "utf8"
  );

  it("defines modern kinetic keyframes and has removed the obsolete writing nib keyframes", () => {
    expect(heroAnimCss).toMatch(/@keyframes heroWordReveal/);
    expect(heroAnimCss).toMatch(/@keyframes heroGradientWordReveal/);
    expect(heroAnimCss).not.toMatch(/@keyframes inkWriteIn/);
    expect(heroAnimCss).not.toMatch(/@keyframes penNibGlide/);
    expect(heroAnimCss).not.toMatch(/\.hx-penNib/);
    expect(heroAnimCss).not.toMatch(/\.hx-writeInk/);
  });

  it("coordinates snappy timings where headline words and downstream elements trigger without excessive delay", () => {
    // Word animations trigger within snappy timeframe
    expect(heroAnimCss).toMatch(/\.hx-word-0\s*\{\s*animation:[^;]*0\.10s/);
    expect(heroAnimCss).toMatch(/\.hx-word-4\s*\{\s*animation:[^;]*0\.34s/);

    // Subtitle and CTAs appear snappily (under 1s, not 2.5s+)
    expect(heroAnimCss).toMatch(/--hero-entry-delay:\s*0\.44s;/); // subtitle
    expect(heroAnimCss).toMatch(/--hero-entry-delay:\s*0\.56s;/); // CTA 1
  });

  it("preserves descender safety and supports reduced motion in hero-animations.css", () => {
    expect(heroAnimCss).toMatch(/padding-bottom:\s*0\.12em/);
    expect(heroAnimCss).toMatch(/overflow:\s*visible/);
    expect(heroAnimCss).toMatch(/data-hero-reduced="true"/);
    expect(heroAnimCss).toMatch(/prefers-reduced-motion:\s*reduce/);
  });

  it("ensures mobile headline rules in Home.css provide descender clearance and do not block transform animations", () => {
    expect(homeCss).toMatch(/\.home-page\s+\.hx-hero\s+\.hx-headline-word\s*\{[^}]*line-height:\s*1\.08/);
    expect(homeCss).toMatch(/\.home-page\s+\.hx-hero\s+\.hx-headline-word\s*\{[^}]*padding-bottom:\s*0\.12em/);
    // Ensure transform: none !important is not forcibly suppressing word animation on mobile
    expect(homeCss).not.toMatch(/\.home-page\s+\.hx-hero\s+\.hx-headline-word\s*\{[^}]*transform:\s*none\s*!important/);
  });

  it("ensures CTA buttons retain hover and active transform interactions without animation lock", () => {
    expect(heroAnimCss).toMatch(/\.hx-hero--choreographed\s+\.hx-ctas-row\s*>\s*a:hover\s*\{[^}]*transform:\s*translateY\(-2px\)\s*!important/);
    expect(heroAnimCss).toMatch(/\.hx-hero--choreographed\s+\.hx-ctas-row\s*>\s*a:active\s*\{[^}]*transform:\s*translateY\(1px\)\s*!important/);
  });

  it("harmonizes Home.css keyframes and timing with snappy kinetic entrance", () => {
    expect(homeCss).toMatch(/@keyframes hxHeadlineWordIn\s*\{[^}]*transform:\s*translate3d\(0,\s*18px,\s*0\)\s*scale\(0\.96\)/);
    expect(homeCss).toMatch(/animation:\s*hxHeadlineWordIn\s*0\.48s/);
    expect(homeCss).toMatch(/html\[data-motion="off"\]\s+\.hx-headline--kinetic\s+\.hx-headline-word/);
  });
});
