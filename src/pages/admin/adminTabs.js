import {
  Box,
  ClipboardList,
  LayoutDashboard,
  Megaphone,
  Settings2,
  Star,
  Tags,
  Zap,
} from "lucide-react";

/**
 * Single source of truth for all Admin Dashboard navigation items, icons,
 * hints, grouping, and mobile bottom dock slots.
 */
export const ADMIN_TABS = [
  { id: "overview", label: "Ringkasan", shortLabel: "Ringkasan", hint: "Metrik & antrean operasional" },
  { id: "orders", label: "Pesanan", shortLabel: "Pesanan", hint: "Daftar, verifikasi & proses pesanan" },
  { id: "products", label: "Produk", shortLabel: "Produk", hint: "Katalog, varian, HPP & stok" },
  { id: "promos", label: "Promo", shortLabel: "Promo", hint: "Kode diskon & kuota" },
  { id: "flashsale", label: "Flash Sale", shortLabel: "Flash Sale", hint: "Promo waktu terbatas" },
  { id: "marketing", label: "Media Promosi", shortLabel: "Media", hint: "Poster & brosur katalog" },
  { id: "testimonials", label: "Testimoni", shortLabel: "Ulasan", hint: "Moderasi ulasan pelanggan" },
  { id: "settings", label: "Pengaturan", shortLabel: "Sistem", hint: "Kontak, QRIS, banner & audit log" },
];

export const ADMIN_TAB_IDS = new Set(ADMIN_TABS.map((t) => t.id));

export const ADMIN_TAB_ICONS = {
  overview: LayoutDashboard,
  orders: ClipboardList,
  products: Box,
  promos: Tags,
  flashsale: Zap,
  marketing: Megaphone,
  testimonials: Star,
  settings: Settings2,
};

export const ADMIN_NAV_GROUPS = [
  {
    key: "main",
    label: "Utama",
    tabIds: ["overview"],
  },
  {
    key: "ops",
    label: "Operasional",
    tabIds: ["orders", "products"],
  },
  {
    key: "growth",
    label: "Promosi & Konten",
    tabIds: ["promos", "flashsale", "marketing", "testimonials"],
  },
  {
    key: "system",
    label: "Sistem",
    tabIds: ["settings"],
  },
];

export const MOBILE_PRIMARY_TAB_IDS = ["overview", "orders", "products", "promos"];

export function resolveValidAdminTab(candidate) {
  const key = String(candidate || "").trim().toLowerCase();
  return ADMIN_TAB_IDS.has(key) ? key : "overview";
}
