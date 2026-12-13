import { test, expect } from "@playwright/test";

const products = Array.from({ length: 28 }, (_, index) => ({
  id: String(index + 1), name: "Paket Premium " + (index + 1), slug: "paket-" + (index + 1),
  sort_order: index, is_active: true,
  product_variants: [1, 2].map(n => ({
    id: index + "-" + n, price_idr: 25000 * n, stock: 8, name: "Paket " + n,
    is_active: true, duration_label: n + " bulan",
  })),
}));

test.beforeEach(async ({ page }) => {
  await page.route("**/rest/v1/**", async route => {
    const url = new URL(route.request().url());
    const slug = url.searchParams.get("slug")?.slice(3);
    let json = [];
    if (url.pathname.endsWith("/products")) {
      if (slug) {
        await new Promise(resolve => setTimeout(resolve, 700));
        json = products.find(p => p.slug === slug);
      } else json = products;
    }
    await route.fulfill({ json });
  });
});

test("active navigation stays recessed and aligned across breakpoints", async ({ page }) => {
  await page.goto("/produk");
  for (const selector of [".bottom-nav-activePill", ".nav-active-pill"]) {
    if (selector === ".nav-active-pill") {
      await page.setViewportSize({ width: 1280, height: 800 });
    }
    const pill = page.locator(selector);
    await expect(pill).toBeVisible();
    await expect(pill).toHaveCSS("box-shadow", /inset/);
    await expect.poll(() => pill.evaluate(element => {
      const active = element.closest("nav").querySelector('a[aria-current="page"]');
      const link = active.getBoundingClientRect();
      const indicator = element.getBoundingClientRect();
      return Math.max(Math.abs(link.x - indicator.x), Math.abs(link.width - indicator.width));
    })).toBeLessThanOrEqual(1);
  }
});

test("light theme uses the dark navigation over the hero and restores it on scroll", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("imzaqi-theme-v2", "light"));
  await page.goto("/");
  const dock = page.locator(".bottom-nav");
  await expect(dock).toHaveClass(/is-over-dark-hero/);
  await expect(page.locator(".hx-heroZone")).toHaveCSS("background-image", /radial-gradient/);
  const pill = dock.locator(".bottom-nav-activePill");
  await expect(pill).toHaveCSS("box-shadow", /inset/);
  const heroShadow = await pill.evaluate(el => getComputedStyle(el).boxShadow);
  await page.evaluate(() => scrollTo({ top: innerHeight + 200, behavior: "instant" }));
  await expect(dock).not.toHaveClass(/is-over-dark-hero/);
  await expect(pill).not.toHaveCSS("box-shadow", heroShadow);
});

test("dark mode keeps navigation recessed and controls distinct through checkout", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("imzaqi-theme-v2", "dark"));
  await page.goto("/produk");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".bottom-nav-activePill")).toHaveCSS("box-shadow", /inset/);
  await expect(page.locator(".bottom-nav .is-active .bottom-nav-label")).toHaveCSS("text-shadow", "none");
  for (const selector of [".catalog-heroSearch", ".catalog-contentSort"]) {
    await expect(page.locator(selector)).toHaveCSS("box-shadow", /inset/);
  }
  await page.locator("#catalog-card-paket-1").tap();
  const buy = page.locator(".pdx-buyNowBtn").first();
  await expect(buy).toBeEnabled();
  await expect(buy).not.toHaveCSS("box-shadow", "none");
  await expect(page.locator(".pdx-addBtn").first()).not.toHaveCSS("box-shadow", "none");
  await buy.tap();
  const drawer = page.getByRole("dialog", { name: "Checkout" });
  await expect(drawer.locator("#whatsapp-input")).toHaveCSS("box-shadow", /inset/);
  await drawer.locator(".checkout-extras-summary").tap();
  const promo = drawer.locator("#checkout-promo-code");
  await promo.focus();
  await expect(promo).toHaveCSS("box-shadow", /inset/);
  await expect(promo).toHaveCSS("outline-style", "solid");
  await expect(drawer.locator(".checkout-promo-controls")).toHaveCSS("box-shadow", "none");
  expect(await promo.evaluate(el => {
    const style = getComputedStyle(el);
    const context = document.createElement("canvas").getContext("2d");
    context.font = style.font;
    const available = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return context.measureText(el.placeholder).width <= available;
  })).toBe(true);
});

async function monitorRoute(page) {
  await page.evaluate(() => {
    window.intermediatePages = [];
    const observer = new MutationObserver(() => {
      const element = document.querySelector(".page-loader,.pdx-skeletonPage");
      if (element) window.intermediatePages.push(element.className);
    });
    observer.observe(document.querySelector("main"), { childList: true, subtree: true });
  });
}

test("catalog and detail share the product and restore the second batch before paint", async ({ page }) => {
  await page.goto("/produk?ready=1");
  await page.getByRole("button", { name: /Muat lagi/ }).click();
  const card = page.locator("#catalog-card-paket-17");
  await card.evaluate(el => el.scrollIntoView({ behavior: "instant", block: "center" }));
  const y = await page.evaluate(() => scrollY);
  expect(y).toBeGreaterThan(100);
  await monitorRoute(page);
  await card.tap();
  await expect(page.locator(".pdx-title")).toHaveText("Paket Premium 17");
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-product-transition");
  await page.locator(".pdx-backLink").tap();
  await expect(card).toBeInViewport();
  await expect(page).toHaveURL(/\/produk\?ready=1$/);
  await expect(page.locator("html")).not.toHaveAttribute("data-product-transition");
  expect(await page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
  expect(await page.evaluate(() => window.intermediatePages)).toEqual([]);
  expect(await page.locator('[style*="view-transition-name"]').count()).toBe(0);
});

test("tab changes keep the storefront mounted and filters fit the phone", async ({ page }) => {
  await page.goto("/produk");
  await expect(page.locator(".catalog-card").first()).toBeVisible();
  await monitorRoute(page);
  const filter = page.locator(".catalog-filterBtn:visible");
  if (await filter.count()) {
    await filter.first().tap();
    const sheet = page.getByRole("dialog", { name: "Filter produk" });
    await expect(sheet).toBeVisible();
    await expect(sheet.locator(".catalog-sheetApply")).toBeInViewport();
    await sheet.locator(".catalog-sheetApply").tap();
    await expect(sheet).toHaveCount(0);
  }
  for (const [path, selector] of [["/faq", ".help-search"], ["/status", ".st-tabs"], ["/produk", ".catalog-card"]]) {
    await page.locator(`.bottom-nav a[href="${path}"]`).tap();
    await expect(page.locator(selector).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(await page.evaluate(() => window.intermediatePages)).toEqual([]);
});

test("reduced motion keeps direct navigation and browser back usable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/produk?view=list");
  const card = page.locator("#catalog-card-paket-8");
  await card.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const y = await page.evaluate(() => scrollY);
  await card.tap();
  await expect(page.locator(".pdx-title")).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-product-transition");
  await page.goBack();
  await expect(card).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
});

test("an expired catalog remains visible while the purchase price is verified", async ({ page }) => {
  await page.goto("/produk");
  const card = page.locator("#catalog-card-paket-1");
  await expect(card).toBeVisible();
  // Expire the snapshot at activation, after the card entrance animation and
  // concurrent storefront reads. Hold the detail response until we check it.
  await card.evaluate(element => element.addEventListener("click", () => {
    const now = Date.now;
    Date.now = () => now() + 60000;
  }, { once: true }));
  let releaseDetail;
  const hold = new Promise(resolve => { releaseDetail = resolve; });
  await page.route("**/rest/v1/products?*", async route => {
    if (new URL(route.request().url()).searchParams.has("slug")) await hold;
    await route.fallback();
  });
  await monitorRoute(page);
  await card.tap();
  await expect(page.locator(".pdx-title")).toHaveText("Paket Premium 1");
  const buy = page.locator(".pdx-buyNowBtn").first();
  await expect(buy).toBeDisabled();
  releaseDetail();
  await expect(buy).toBeEnabled();
  expect(await page.evaluate(() => window.intermediatePages)).toEqual([]);
});

test("closing checkout keeps the background product and scroll position", async ({ page }) => {
  await page.goto("/produk");
  await page.locator("#catalog-card-paket-2").tap();
  await expect(page.locator(".pdx-title")).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-product-transition");
  await page.locator(".pdx-packList").evaluate(el => el.scrollIntoView({ behavior: "instant" }));
  const y = await page.evaluate(() => scrollY);
  await monitorRoute(page);
  await page.locator(".header-cart").tap();
  const drawer = page.getByRole("dialog", { name: "Checkout" });
  await expect(drawer).toBeVisible();
  await drawer.locator(".checkout-drawerClose").tap();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator(".pdx-title")).toHaveText("Paket Premium 2");
  expect(await page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
  expect(await page.evaluate(() => window.intermediatePages)).toEqual([]);
});
