import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Hero from "./Hero";
import { PresenceProvider } from "../context/PresenceContext";

let presenceSyncHandler = null;
let mockPresenceState = {
  "shopper-1": [{ online_at: "2026-12-26T06:00:00Z" }],
  "shopper-2": [{ online_at: "2026-12-26T06:01:00Z" }],
  "shopper-3": [{ online_at: "2026-12-26T06:02:00Z" }],
};

// Mock supabase client
vi.mock("../lib/supabaseClient", () => ({
  supabase: {
    channel: () => {
      const ch = {
        on: (_event, _filter, cb) => {
          presenceSyncHandler = cb;
          return ch;
        },
        subscribe: (cb) => {
          if (typeof cb === "function") cb("SUBSCRIBED");
          return ch;
        },
        presenceState: () => mockPresenceState,
        track: () => Promise.resolve(),
        untrack: () => Promise.resolve(),
      };
      return ch;
    },
    removeChannel: () => {},
  },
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

  it("shows the supplied homepage count with the requested label", () => {
    render(
      <MemoryRouter>
        <Hero products={[]} totalOrderCount={340} />
      </MemoryRouter>
    );

    expect(screen.getByRole("region", { name: "Bukti toko" })).toHaveTextContent("340 pesanan selesai");
    expect(screen.queryByText("340+")).not.toBeInTheDocument();
    expect(screen.getByText(/Bayar QRIS/i)).toBeInTheDocument();
    expect(screen.getByText(/Admin 08\.00/i)).toBeInTheDocument();
  });

  it("keeps payment and support information when the sales summary is unavailable", () => {
    render(<MemoryRouter><Hero /></MemoryRouter>);

    expect(screen.queryByText(/pesanan selesai/i)).not.toBeInTheDocument();
    expect(screen.getByText("Bayar QRIS")).toBeInTheDocument();
  });

  it("renders real-time online user count with blinking eye icon from PresenceProvider", () => {
    presenceSyncHandler = null;
    const { container } = render(
      <MemoryRouter>
        <PresenceProvider>
          <Hero products={[]} />
        </PresenceProvider>
      </MemoryRouter>
    );

    const liveBadge = screen.getByRole("status");
    expect(liveBadge).toHaveClass("hx-live-badge");
    expect(liveBadge).toHaveTextContent("1 sedang online");
    expect(container.querySelector(".hx-live-eye-icon")).toBeInTheDocument();

    act(() => {
      presenceSyncHandler?.();
    });

    expect(liveBadge).toHaveTextContent("3 sedang online");
    expect(liveBadge).toHaveAttribute("aria-label", "3 user sedang online");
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

  it("waits for a visible tab and a painted headline, then enters only once", () => {
    vi.useFakeTimers();
    let intersect;
    vi.stubGlobal("IntersectionObserver", class {
      constructor(cb) { this.cb = cb; }
      observe(el) {
        if (el.matches(".hx-headline")) intersect = this.cb;
      }
      disconnect() {}
    });
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    try {
      const { container, unmount } = render(<MemoryRouter><Hero /></MemoryRouter>);
      const hero = container.querySelector(".hx-hero");
      const tick = () => act(() => vi.advanceTimersByTime(50));
      const switchTab = value => {
        hidden.mockReturnValue(value);
        document.dispatchEvent(new Event("visibilitychange"));
        tick();
      };
      intersect([{ isIntersecting: true }]);
      tick();
      expect(hero.dataset.heroActive).toBe("false");
      intersect([{ isIntersecting: false }]);
      switchTab(false);
      expect(hero.dataset.heroActive).toBe("false");
      intersect([{ isIntersecting: true }]);
      act(() => vi.advanceTimersToNextFrame());
      expect(hero.dataset.heroActive).toBe("false");
      tick();
      expect(hero.dataset.heroActive).toBe("true");
      switchTab(true);
      switchTab(false);
      expect(hero.dataset.heroActive).toBe("true");
      unmount();
    } finally {
      hidden.mockRestore();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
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

  it("keeps blur out of the home entrance even when animation pauses", () => {
    expect(heroAnimCss.slice(heroAnimCss.indexOf("@keyframes heroWordReveal"))).not.toContain("blur(");
    expect(homeCss).not.toContain("hxHeadlineWordIn");
  });

  it("styles hero backdrop with Disney+ Tidepool Teal and enables blinking eye animation", () => {
    const shadlingoCss = readFileSync(
      resolve(process.cwd(), "src/css/shadlingo-storefront.css"),
      "utf8"
    );
    expect(shadlingoCss).toMatch(/\.home-page\s+\.hx-heroZone\s*\{[^}]*#0d6372[^}]*#061519/s);
    expect(shadlingoCss).toMatch(/\.hx-live-eye-icon\s*\{[^}]*animation:\s*hxEyeBlink/s);
    expect(homeCss).toMatch(/@keyframes\s+hxEyeBlink/);
  });
});
