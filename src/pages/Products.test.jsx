import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Products from "./Products";
import * as api from "../lib/api";

vi.mock("../lib/api", () => ({
  peekStorefrontCatalog: vi.fn(() => ({})),
  fetchProducts: vi.fn(),
  fetchActiveFlashSales: vi.fn(async () => []),
  peekCachedProducts: vi.fn(() => null),
  fetchSettings: vi.fn(async () => ({})),
}));

vi.mock("../context/CartContext", () => ({
  useCart: () => ({ items: [], add: vi.fn() }),
}));

vi.mock("../context/ToastContext", () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));

describe("Products page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("defaults and resets to bestselling products, while honoring an explicit sort", async () => {
    api.fetchProducts.mockResolvedValue([
      {
        id: "alpha", name: "Alpha", slug: "alpha", sort_order: 0,
        product_variants: [{ id: "v1", price_idr: 10000, stock: 1, sold_count: 2 }],
      },
      {
        id: "zeta", name: "Zeta", slug: "zeta", sort_order: 1,
        product_variants: [{ id: "v2", price_idr: 10000, stock: 1, sold_count: 30 }],
      },
    ]);

    const catalog = (path) => (
      <MemoryRouter initialEntries={[path]}><Products /></MemoryRouter>
    );
    const sortControl = () => screen.getByRole("combobox", { name: "Urutkan produk" });
    const firstProduct = () => screen.getAllByRole("listitem", { name: /^Buka detail / })[0];

    const initial = render(catalog("/produk"));
    await screen.findByRole("listitem", { name: "Buka detail Zeta" });
    expect(sortControl()).toHaveValue("popular");
    expect(firstProduct()).toHaveAccessibleName("Buka detail Zeta");
    initial.unmount();

    render(catalog("/produk?sort=name"));
    await screen.findByRole("listitem", { name: "Buka detail Alpha" });
    expect(sortControl()).toHaveValue("name");
    expect(firstProduct()).toHaveAccessibleName("Buka detail Alpha");

    const summary = screen.getByLabelText("Ringkasan filter aktif");
    fireEvent.click(within(summary).getByRole("button", { name: "Reset", exact: true }));
    await waitFor(() => expect(firstProduct()).toHaveAccessibleName("Buka detail Zeta"));
    expect(sortControl()).toHaveValue("popular");
  });

  it("separates study tools and utilities and omits restock filters on older schemas", async () => {
    const slugs = ["vpn-express", "getcontact", "zoom-pro", "scribd", "turnitin", "new-tool"];
    api.fetchProducts.mockResolvedValue(slugs.map(slug => ({
      name: slug, slug, id: slug, category: "tools",
      product_variants: [{ id: slug, price_idr: 10000, stock: 1 }],
    })));
    render(<MemoryRouter initialEntries={["/produk?cats=ai_tugas&restock=1"]}><Products /></MemoryRouter>);
    await screen.findByText("zoom-pro");
    expect(screen.getByText("scribd")).toBeVisible();
    expect(screen.getByText("turnitin")).toBeVisible();
    expect(screen.queryByText("vpn-express")).toBeNull();
    expect(screen.queryByText("getcontact")).toBeNull();
    expect(screen.queryByText("Stok ditambah")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Utilitas" }));
    await screen.findByText("vpn-express");
    expect(screen.getByText("getcontact")).toBeVisible();
    expect(screen.getByText("new-tool")).toBeVisible();
    expect(screen.queryByText("zoom-pro")).toBeNull();
  });

  it("preserves URL pmin and pmax parameters when products load", async () => {
    const mockProducts = [
      {
        id: "p1",
        name: "Netflix Premium",
        slug: "netflix-premium",
        is_active: true,
        product_variants: [
          { id: "v1", name: "1 Bulan", price_idr: 25000, is_active: true, stock: 5 },
          { id: "v2", name: "3 Bulan", price_idr: 70000, is_active: true, stock: 5 },
        ],
      },
      {
        id: "p2",
        name: "Spotify Premium",
        slug: "spotify-premium",
        is_active: true,
        product_variants: [
          { id: "v3", name: "1 Bulan", price_idr: 15000, is_active: true, stock: 5 },
        ],
      },
    ];

    vi.spyOn(api, "fetchProducts").mockResolvedValue(mockProducts);

    render(
      <MemoryRouter initialEntries={["/produk?pmin=20000&pmax=80000"]}>
        <Products />
      </MemoryRouter>
    );

    // Wait for async fetch and the 140ms isFiltering transition
    await screen.findByText("Netflix Premium", {}, { timeout: 2000 });

    // Netflix (min price 25000) should be within 20000 - 80000
    expect(screen.getByText("Netflix Premium")).toBeInTheDocument();
    // Spotify (min price 15000, max price 15000) is below 20000, so it should be filtered out
    expect(screen.queryByText("Spotify Premium")).not.toBeInTheDocument();
  });

  it("shows recent replenishments instead of recent copy edits in the restock filter", async () => {
    const recent = new Date().toISOString();
    api.fetchProducts.mockResolvedValue([
      {
        id: "catalog-edit", name: "Baru diedit", slug: "baru-diedit",
        product_variants: [{ id: "v1", stock: 10, price_idr: 15000, updated_at: recent }],
      },
      {
        id: "restocked", name: "Baru diisi", slug: "baru-diisi",
        product_variants: [{ id: "v2", stock: 10, price_idr: 15000, restocked_at: recent }],
      },
      {
        id: "sold-out", name: "Stok sudah habis", slug: "sudah-habis",
        product_variants: [{ id: "v3", stock: 0, price_idr: 15000, restocked_at: recent }],
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/produk?restock=1"]}>
        <Products />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("listitem", { name: "Buka detail Baru diisi" })).toBeInTheDocument();
      expect(screen.queryByRole("listitem", { name: "Buka detail Baru diedit" })).not.toBeInTheDocument();
      expect(screen.queryByRole("listitem", { name: "Buka detail Stok sudah habis" })).not.toBeInTheDocument();
    });
  });
});
