import { test, expect } from "@playwright/test";

const product = {
  id: "canva", name: "Canva Pro", slug: "canva", category: "design",
  icon_url: "/backdrop-icons/canva.png", is_active: true,
  product_variants: [1, 3, 6].map((months, index) => ({
    id: "v" + months, product_id: "canva", is_active: true,
    name: "Invite Tim", duration_label: months + " bulan", requires_buyer_email: true,
    price_idr: [15000, 39000, 6000][index], stock: [8, 4, 0][index],
    guarantee_text: index === 0 ? "Garansi 3 hari" : "Garansi penuh", sort_order: index,
  })),
};

const reviews = [5, 4, 5].map((rating, i) => ({
  id: String(i), product_id: product.id, product_name: product.name, category: "design",
  image_url: "/icon.png#review", rating, caption: "Ulasan contoh " + i, is_active: true,
}));

test.beforeEach(async ({ page }) => {
  test.skip(page.viewportSize().width > 720, "Phone layout only");
  await page.routeWebSocket("**/*", () => {});
  await page.route("**/rest/v1/**", route => {
    const url = new URL(route.request().url());
    const resource = url.pathname.split("/").pop();
    const rows = {
      products: url.searchParams.has("slug") ? product : [product],
      product_variants: product.product_variants,
      testimonials: reviews,
      validate_promo: 100,
      get_order_public: [{
        order_code: "IMZ-DEMO1234", status: "paid_reported", verification_status: "unverified",
        total_idr: 39000, items: [], created_at: new Date().toISOString(),
      }],
    };
    return route.fulfill({ json: rows[resource] || [] });
  });
  await page.route("**/qris_payment.jpeg", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><text x="20" y="150">DEMO</text></svg>',
  }));
});

test("compare a plan, edit quantity in the sheet and reach QR confirmation", async ({ page }) => {
  test.slow();
  await page.goto("/produk");
  const card = page.locator("#catalog-card-canva");
  await expect(card.locator(".phone-availability")).toContainText("2 paket tersedia");
  await expect(card.locator(".catalog-cardPrice")).toContainText("15.000");
  await card.tap();
  await expect(page.locator(".phone-rating")).toContainText("4,7");
  const warranty = page.locator(".pdx-heroStat").filter({ hasText: "Garansi sesuai paket" });
  await expect(warranty).toBeVisible();
  const second = page.locator("#paket-v3 .phone-pack");
  await expect(second).toContainText("13.000 / bulan");
  await expect(page.locator(".pdx-passDockBuy")).toBeEnabled();
  await second.tap();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(warranty).toBeVisible();
  await expect(page.locator(".pdx-passDockPrice")).toContainText("39.000");
  await page.locator(".pdx-mobileInfoBtn").tap();
  await expect(page.locator(".pdx-mobileTermsList")).toBeVisible();
  await page.locator(".pdx-mobileInfoBtn").tap();
  await page.locator(".pdx-compareBtn").tap();
  await expect(page.locator(".vcm")).toBeVisible();
  await page.getByRole("button", { name: "Tutup perbandingan" }).tap();
  await page.locator(".pdx-soldOutToggle").tap();
  await page.locator(".pdx-restockBtn").tap();
  await expect(page.getByLabel("WhatsApp untuk notifikasi restock")).toBeVisible();
  await page.locator(".pdx-soldOutToggle").tap();
  await page.locator(".pdx-passDockBuy").tap();
  const drawer = page.locator(".checkout-drawer");
  await drawer.getByLabel("Tambah jumlah Canva Pro").tap();
  await expect(drawer.locator(".checkout-floating-bar-price")).toContainText("78.000");
  await drawer.getByLabel("Kurangi jumlah Canva Pro").tap();
  await drawer.locator("#whatsapp-input").fill("081234560000");
  await drawer.locator("#checkout-buyer-email").fill("nara@example.com");
  await drawer.locator(".checkout-floating-bar-btn").tap();
  await expect(page.locator(".pay-stageTotal")).toContainText("39.000");
  await expect(page.locator(".qris-img")).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".pay-qrisDownload")).toBeInViewport({ ratio: 1 });
  await page.locator(".phone-paySummary button").tap();
  await expect(page.locator(".pay-notePanel")).toBeVisible();
  await page.locator(".phone-paySummary button").tap();
  await page.locator(".pay-qrisZoomBtn").tap();
  await page.locator(".pay-zoomClose").tap();
  await page.locator(".pay-confirmBtn:visible").tap();
  await expect(page.locator(".pay-confirmModal")).toBeVisible();
  await expect(page.locator(".pay-confirmTotalAmount")).toContainText("39.000");
  await page.route("**/rest/v1/rpc/create_order_with_stock_check*", route =>
    route.fulfill({ json: [{ id: "demo", status: "paid_reported" }] })
  );
  await page.locator(".pay-confirmPrimaryBtn").tap();
  await expect(page.locator(".pay-successCode")).toHaveText(/^IMZ-/);
});

test("preserve review albums, text viewer and reported order without attachment", async ({ page }) => {
  await page.goto("/testimoni");
  await expect(page.locator(".phone-reviewHead")).toContainText("Canva Pro");
  await page.locator(".review-albumLink").tap();
  await expect(page.locator(".reviews-card")).toHaveCount(3);
  await page.locator(".reviews-card").nth(1).tap();
  await expect(page.locator(".reviews-lightbox")).toContainText("Ulasan contoh 1");
  await page.keyboard.press("Escape");
  await expect(page.locator(".reviews-lightbox")).toHaveCount(0);
  await page.goto("/status?order=IMZ-DEMO1234");
  await expect(page.locator(".st-stageSubtitle")).toContainText("Laporan pembayaran sudah masuk");
  await expect(page.locator(".st-proofText")).toContainText("Bukti belum dilampirkan");
  await expect(page.getByText("Menunggu dicek")).toBeVisible();
  await page.locator(".st-switchOrder").tap();
  await expect(page.locator(".st-input")).toBeVisible();
});

test("direct checkout keeps email visible on resize and handles a free order", async ({ page }) => {
  const viewport = page.viewportSize();
  await page.addInitScript(() => {
    localStorage.setItem("imzaqi_store_cart_v1", JSON.stringify([{
      product_id: "canva", product_name: "Canva Pro", variant_id: "v1", variant_name: "Invite Tim",
      duration_label: "1 bulan", price_idr: 15000, qty: 1, requires_buyer_email: true,
    }]));
  });
  await page.goto("/checkout");
  const buy = page.locator(".phone-checkoutTotal button");
  await expect(buy).toBeInViewport({ ratio: 1 });
  await page.locator("#whatsapp-input").fill("081234560000");
  await buy.tap();
  const email = page.locator("#checkout-buyer-email");
  await expect(email).toBeFocused();
  await page.setViewportSize({ width: viewport.width, height: 360 });
  await expect(email).toBeInViewport({ ratio: 1 });
  await expect(buy).toBeHidden();
  await email.fill("nara@example.com");
  await page.setViewportSize(viewport);
  await page.locator(".checkout-extras-summary").tap();
  await page.locator("#checkout-promo-code").fill("DEMO");
  await page.locator(".checkout-promo-controls button").tap();
  await expect(page.locator(".phone-checkoutTotal .checkout-floating-bar-price")).toHaveText(/Rp\s*0/);
  await buy.tap();
  await expect(page.locator(".pay-stageTotal")).toHaveText("Gratis");
  await expect(page.locator(".qris-img")).toHaveCount(0);
  await expect(page.locator(".pay-confirmBtn:visible")).toContainText("Konfirmasi Order Gratis");
});
