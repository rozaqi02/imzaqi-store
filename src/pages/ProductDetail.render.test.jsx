import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";
import ProductDetail from "./ProductDetail";

const mockProduct = {
  id: "b59a466b-2016-4f4e-b553-0184a0d36aa9",
  slug: "netflix",
  name: "Netflix Premium",
  description: "1 Akun netflix ada 5 profil",
  icon_url: "https://example.com/icon.jpg",
  product_variants: [
    {
      id: "7ac114be-96c5-47dd-838c-54fb9f951165",
      name: "Sharing 1 Profil 1 User",
      price_idr: 28000,
      stock: 4,
      is_active: true,
      sort_order: 30,
      duration_label: "28 Hari",
      guarantee_text: "Garansi 14 Hari",
      requires_buyer_email: false,
      description: "Benefit:\n\n- Full HD",
      sold_count: 2,
    },
    {
      id: "48b2b78f-e34e-4f18-a395-7e4888d2b853",
      name: "Sharing 1 Profil 2 User",
      price_idr: 25000,
      stock: 11,
      is_active: true,
      sort_order: 20,
      duration_label: "28 Hari",
      guarantee_text: "Full Garansi",
      requires_buyer_email: false,
      description: "Benefit:\n\n- Sharing",
      sold_count: 11,
    },
  ],
};

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => vi.fn(),
    useLocation: () => ({ state: null, pathname: "/produk/netflix-premium" }),
  };
});

vi.mock("../lib/api", () => ({
  peekStorefrontCatalog: vi.fn(() => ({})),
  fetchProductBySlug: vi.fn(() => Promise.resolve(mockProduct)),
  fetchActiveFlashSales: vi.fn(() => Promise.resolve([])),
  fetchProducts: vi.fn(() => Promise.resolve([mockProduct])),
  fetchTopSellingData: vi.fn(() => Promise.resolve({ topIds: [], salesMap: {} })),
  fetchTestimonials: vi.fn(() => Promise.resolve([])),
}));

vi.mock("../context/ToastContext", () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));

vi.mock("../context/CartContext", () => ({
  useCart: () => ({ items: [], add: vi.fn() }),
}));

vi.mock("../hooks/usePageMeta", () => ({ usePageMeta: vi.fn() }));
vi.mock("../hooks/useAdaptiveMotion", () => ({ useAdaptiveMotion: () => "full" }));
vi.mock("../hooks/usePerformanceMonitor", () => ({ useLongTaskMonitor: vi.fn() }));
vi.mock("../hooks/useIsMobile", () => ({
  useMediaQuery: () => false,
  useDeviceCapability: () => ({
    isMobile: false,
    isReducedMotion: false,
    saveData: false,
    lowMemory: false,
  }),
}));

vi.mock("../components/Confetti", () => ({ fireConfetti: vi.fn() }));
vi.mock("../lib/cartFlyParticle", () => ({ spawnCartFlyParticle: vi.fn() }));

function renderDetail() {
  return render(
    <MemoryRouter initialEntries={["/produk/netflix"]}>
      <Routes>
        <Route path="/produk/:slug" element={<ProductDetail />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("ProductDetail render", () => {
  it("renders product without crashing", async () => {
    renderDetail();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Netflix Premium", level: 1 })).toBeInTheDocument();
    });
  });

  it("sorts variant cards from the filter chips", async () => {
    renderDetail();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Netflix Premium", level: 1 })).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "Rekomendasi" })).toBeInTheDocument();
    const cheapest = await screen.findByRole("button", { name: "Termurah" });
    fireEvent.click(cheapest);

    expect(cheapest).toHaveAttribute("aria-pressed", "true");
    const packNames = [...document.querySelectorAll(".pdx-packName")].map((el) => el.textContent);
    expect(packNames[0]).toBe("Sharing 1 Profil 2 User");
  });

  it("sorts Termurah by price even if the cheapest pack is out of stock", async () => {
    const { fetchProductBySlug } = await import("../lib/api");
    fetchProductBySlug.mockResolvedValueOnce({
      ...mockProduct,
      product_variants: [
        { ...mockProduct.product_variants[0], price_idr: 120000, stock: 3, sold_count: 20, name: "Gemini Pro" },
        { ...mockProduct.product_variants[1], price_idr: 22000, stock: 0, sold_count: 1, name: "Gemini 1 Bulan" },
      ],
    });
    renderDetail();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Netflix Premium", level: 1 })).toBeInTheDocument();
    });
    fireEvent.click(await screen.findByRole("button", { name: "Termurah" }));
    const packNames = [...document.querySelectorAll(".pdx-packName")].map((el) => el.textContent);
    expect(packNames[0]).toBe("Gemini 1 Bulan");
  });

  it("shows Bandingkan paket on the compare button", async () => {
    renderDetail();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Netflix Premium", level: 1 })).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Bandingkan paket" })).toBeInTheDocument();
  });

  it("links Tanya Admin to the premium WhatsApp number with a prefilled message", async () => {
    renderDetail();
    const contact = await screen.findByRole("link", { name: "Tanya Admin!" });
    expect(contact).toHaveAttribute("href", expect.stringContaining("https://wa.me/6283136049987?text="));
    expect(decodeURIComponent(contact.getAttribute("href"))).toContain("Netflix Premium");
    expect(decodeURIComponent(contact.getAttribute("href"))).toContain("App Premium");
  });

  it("links Tanya Admin to the academic WhatsApp number for jasa akademik", async () => {
    const { fetchProductBySlug } = await import("../lib/api");
    fetchProductBySlug.mockResolvedValueOnce({
      ...mockProduct,
      name: "Turnitin Check",
      slug: "turnitin-check",
      category: "academic",
    });
    renderDetail();
    const contact = await screen.findByRole("link", { name: "Tanya Admin!" });
    expect(contact.getAttribute("href")).toContain("https://wa.me/6281232742374?text=");
    expect(decodeURIComponent(contact.getAttribute("href"))).toContain("Jasa Akademik");
    expect(decodeURIComponent(contact.getAttribute("href"))).toContain("Turnitin Check");
  });

  it("labels the top-selling pack as Paling Laris instead of a cheapest-pack fake", async () => {
    renderDetail();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Netflix Premium", level: 1 })).toBeInTheDocument();
    });
    expect(screen.getByText("Paling Laris")).toBeInTheDocument();
    expect(screen.queryByText("Paling hemat")).not.toBeInTheDocument();
  });

  it("keeps variant stock and sold count visible on the compact cards", async () => {
    renderDetail();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Netflix Premium", level: 1 })).toBeInTheDocument();
    });
    expect(screen.getByText("Stok 11")).toBeInTheDocument();
    expect(screen.getByText("Sisa 4")).toBeInTheDocument();
    expect(screen.getByText("11 terjual")).toBeInTheDocument();
    expect(screen.getByText("2 terjual")).toBeInTheDocument();
  });

  it("shows Paling hemat on the cheapest pack when another pack is terlaris", async () => {
    const { fetchProductBySlug } = await import("../lib/api");
    fetchProductBySlug.mockResolvedValueOnce({
      ...mockProduct,
      product_variants: [
        { ...mockProduct.product_variants[0], price_idr: 18000, sold_count: 1, stock: 8 },
        { ...mockProduct.product_variants[1], price_idr: 32000, sold_count: 18, stock: 6 },
      ],
    });
    renderDetail();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Netflix Premium", level: 1 })).toBeInTheDocument();
    });
    expect(screen.getByText("Paling Laris")).toBeInTheDocument();
    expect(screen.getByText("Paling hemat")).toBeInTheDocument();
  });

  it("shows a skeleton while the product is loading", async () => {
    const { fetchProductBySlug } = await import("../lib/api");
    let resolveProduct;
    fetchProductBySlug.mockImplementationOnce(
      () => new Promise((resolve) => {
        resolveProduct = resolve;
      })
    );

    renderDetail();
    expect(document.querySelector(".pdx-skeletonGrid")).toBeTruthy();
    expect(document.querySelector(".detail-page-v3")).toHaveAttribute("aria-busy", "true");

    resolveProduct(mockProduct);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Netflix Premium", level: 1 })).toBeInTheDocument();
    });
    expect(document.querySelector(".pdx-skeletonGrid")).toBeNull();
  });

  it("survives malformed product_variants cache shape", async () => {
    const { fetchProductBySlug } = await import("../lib/api");
    fetchProductBySlug.mockResolvedValueOnce({
      ...mockProduct,
      product_variants: { broken: true },
    });
    renderDetail();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Netflix Premium", level: 1 })).toBeInTheDocument();
      expect(screen.getByText("Belum ada paket")).toBeInTheDocument();
    });
  });

  it("keeps unknown stock available across the card and comparison, with an honest guarantee summary", async () => {
    const { fetchProductBySlug } = await import("../lib/api");
    fetchProductBySlug.mockResolvedValueOnce({
      ...mockProduct,
      product_variants: [
        { ...mockProduct.product_variants[0], stock: null },
        { ...mockProduct.product_variants[1], stock: 0 },
      ],
    });
    renderDetail();
    await screen.findByRole("heading", { name: "Netflix Premium", level: 1 });
    expect(screen.getByText("Garansi sesuai paket")).toBeInTheDocument();
    expect(screen.getByText("Tersedia")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Tambah Sharing 1 Profil 1 User ke keranjang/ })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Bandingkan paket" }));
    expect(within(screen.getByRole("dialog", { name: "Bandingkan" })).getByText("Tersedia")).toBeInTheDocument();
  });

  it("shows open package highlights without collapsible Lihat rincian paket disclosure", async () => {
    renderDetail();
    await screen.findByRole("heading", { name: "Netflix Premium", level: 1 });
    const card = document.querySelector(".pdx-packCard");
    expect(card).not.toHaveAttribute("role", "button");
    expect(card.querySelector("details")).toBeNull();
    expect(screen.queryByText("Lihat rincian paket")).toBeNull();
    expect(screen.queryByRole("region", { name: "Rekomendasi produk" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Baru kamu lihat" })).toBeNull();
    expect(document.querySelector(".pdx-mobileStickyDock")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Termurah" }));
    expect(screen.getByRole("button", { name: "Termurah" })).toHaveAttribute("aria-pressed", "true");
  });

  it("does not present a generic Pro package as Private", async () => {
    const { fetchProductBySlug } = await import("../lib/api");
    fetchProductBySlug.mockResolvedValueOnce({
      ...mockProduct,
      product_variants: [
        { ...mockProduct.product_variants[0], name: "Sharing" },
        { ...mockProduct.product_variants[1], name: "Private" },
        { ...mockProduct.product_variants[0], id: "pro-package", name: "Plan Pro", sort_order: 40 },
      ],
    });
    renderDetail();
    await screen.findByRole("heading", { name: "Netflix Premium", level: 1 });
    fireEvent.click(within(screen.getByRole("group", { name: "Jenis paket" })).getByRole("button", { name: "Private" }));
    expect([...document.querySelectorAll(".pdx-packName")].map((node) => node.textContent)).toEqual(["Private"]);
  });

  it("handles out-of-stock restock request via WhatsApp without crashing or querying missing table", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const { fetchProductBySlug } = await import("../lib/api");
    fetchProductBySlug.mockResolvedValueOnce({
      ...mockProduct,
      product_variants: [
        { ...mockProduct.product_variants[0], stock: 0, name: "Sharing Out" },
      ],
    });
    renderDetail();
    await screen.findByRole("heading", { name: "Netflix Premium", level: 1 });

    fireEvent.click(screen.getByRole("button", { name: /Kabari saat tersedia/i }));
    fireEvent.change(screen.getByLabelText("WhatsApp untuk notifikasi restock"), {
      target: { value: "081234567890" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ingatkan saya" }));

    await waitFor(() => {
      expect(screen.getByText(/diteruskan ke WhatsApp admin/i)).toBeInTheDocument();
    });
    expect(openSpy).toHaveBeenCalledTimes(1);
    const calledUrl = openSpy.mock.calls[0][0];
    expect(calledUrl).toContain("https://wa.me/6283136049987?text=");
    expect(calledUrl.split("?text=")).toHaveLength(2);
    expect(decodeURIComponent(calledUrl)).toContain("Netflix Premium");
    expect(decodeURIComponent(calledUrl)).toContain("Sharing Out");
    openSpy.mockRestore();
  });

  it("preserves variant sold_count when get_top_products RPC returns 0", async () => {
    const { fetchTopSellingData } = await import("../lib/api");
    fetchTopSellingData.mockResolvedValueOnce({
      topIds: [mockProduct.id],
      salesMap: { [mockProduct.id]: 0 },
    });
    renderDetail();
    await screen.findByRole("heading", { name: "Netflix Premium", level: 1 });
    expect(screen.getByText("13 terjual")).toBeInTheDocument();
  });

  it("renders Lihat Testimoni section for that product and opens full photo lightbox on click", async () => {
    const { fetchTestimonials } = await import("../lib/api");
    fetchTestimonials.mockResolvedValueOnce([
      {
        id: "t-1",
        image_url: "/proof-1.png",
        product_name: "Netflix Premium",
        category: "streaming",
        purchased_at: "2026-11-25T12:00:00.000Z",
      },
      {
        id: "t-other-streaming",
        image_url: "/proof-other.png",
        product_name: "Disney+ Hotstar",
        category: "streaming",
      },
    ]);
    renderDetail();
    const section = await screen.findByRole("region", { name: "Lihat Testimoni Netflix Premium" });
    // Only shows testimonial for Netflix Premium, NOT Disney+ Hotstar
    const thumbs = within(section).getAllByRole("img");
    expect(thumbs).toHaveLength(1);
    expect(thumbs[0]).toHaveAttribute("src", "/proof-1.png");
    expect(within(section).getByText("25 Nov 2026")).toBeInTheDocument();

    const cta = within(section).getByRole("link", { name: "Lihat 1 testimoni Netflix Premium" });
    expect(cta).toHaveAttribute("href", "/testimoni?produk=Netflix+Premium&produk_id=" + mockProduct.id);

    // Clicking the testimonial thumbnail opens full-screen lightbox right on ProductDetail
    fireEvent.click(within(section).getByRole("button", { name: /Perbesar testimoni Netflix Premium 1/i }));
    const dialog = screen.getByRole("dialog", { name: /Netflix Premium · 1 dari 1/i });
    expect(dialog).toBeVisible();
    expect(within(dialog).getByRole("img")).toHaveAttribute("src", "/proof-1.png");
    expect(within(dialog).getByText("Dibeli 25 Nov 2026")).toBeVisible();

    fireEvent.click(within(dialog).getByRole("button", { name: "Tutup testimoni" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows neumorphic signal icon badge with speech bubble for the first 6 seconds then hides the bubble", async () => {
    vi.useFakeTimers();
    try {
      renderDetail();
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.getByRole("heading", { name: "Netflix Premium", level: 1 })).toBeInTheDocument();
      expect(screen.getByLabelText("Terlaris")).toBeInTheDocument();
      expect(document.querySelector(".pdx-badgeBubble--terlaris")).toHaveTextContent("Terlaris");

      act(() => {
        vi.advanceTimersByTime(6000);
      });

      expect(document.querySelector(".pdx-badgeBubble--terlaris")).toBeNull();
      expect(screen.getByLabelText("Terlaris")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
