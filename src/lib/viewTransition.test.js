import { beforeEach, describe, expect, it, vi } from "vitest";
import { commitViewTransition, runViewTransition } from "./viewTransition";

function makeVisibleElement(tag = "div") {
  const el = document.createElement(tag);
  el.getClientRects = () => [{ width: 100, height: 40 }];
  el.getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 20, right: 120, width: 100, height: 40 });
  return el;
}

describe("viewTransition shared-element card morphing", () => {
  let resolveFinished;
  let updatePromise;

  beforeEach(() => {
    document.body.innerHTML = "";
    delete document.documentElement.dataset.productTransition;
    delete document.documentElement.dataset.motion;
    Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    window.matchMedia = vi.fn(() => ({ matches: false }));

    document.startViewTransition = vi.fn((cb) => {
      updatePromise = Promise.resolve().then(() => cb());
      return {
        ready: Promise.resolve(),
        finished: new Promise((resolve) => {
          resolveFinished = resolve;
        }),
        skipTransition: vi.fn(),
      };
    });
  });

  it("tags card, icon, title, and price on Catalog -> ProductDetail and cleans up after finish", async () => {
    const card = makeVisibleElement("a");
    card.className = "catalog-card grid";
    const iconWrap = makeVisibleElement("div");
    iconWrap.className = "catalog-cardIcon";
    const iconImg = makeVisibleElement("img");
    iconWrap.appendChild(iconImg);
    const title = makeVisibleElement("div");
    title.className = "catalog-cardTitle";
    const price = makeVisibleElement("span");
    price.className = "catalog-cardPriceValue";
    card.append(iconWrap, title, price);
    document.body.appendChild(card);

    let targetBillboard;
    let targetIcon;
    let targetTitle;
    let targetPrice;

    runViewTransition(
      () => {
        document.body.innerHTML = "";
        targetBillboard = makeVisibleElement("header");
        targetBillboard.className = "pdx-billboard";
        targetIcon = makeVisibleElement("div");
        targetIcon.className = "pdx-visualIcon";
        targetTitle = makeVisibleElement("h1");
        targetTitle.className = "pdx-title";
        targetPrice = makeVisibleElement("strong");
        targetPrice.className = "pdx-priceValue";
        targetBillboard.append(targetIcon, targetTitle, targetPrice);
        document.body.appendChild(targetBillboard);
        commitViewTransition("/produk/netflix");
      },
      {
        path: "/produk/netflix",
        slug: "netflix",
        host: card,
        cardSelector: ":self",
        iconSelector: ".catalog-cardIcon img, .catalog-cardIcon span",
        titleSelector: ".catalog-cardTitle",
        priceSelector: ".catalog-cardPriceValue",
      }
    );

    expect(document.documentElement.dataset.productTransition).toBe("open");
    expect(card.style.viewTransitionName).toBe("product-card");
    expect(iconImg.style.viewTransitionName).toBe("product-icon");
    expect(title.style.viewTransitionName).toBe("product-title");
    expect(price.style.viewTransitionName).toBe("product-price");

    await updatePromise;

    expect(targetBillboard.style.viewTransitionName).toBe("product-card");
    expect(targetIcon.style.viewTransitionName).toBe("product-icon");
    expect(targetTitle.style.viewTransitionName).toBe("product-title");
    expect(targetPrice.style.viewTransitionName).toBe("product-price");

    resolveFinished();
    await Promise.resolve();
    await Promise.resolve();

    expect(document.documentElement.dataset.productTransition).toBeUndefined();
    expect(targetBillboard.style.viewTransitionName).toBe("");
    expect(targetIcon.style.viewTransitionName).toBe("");
  });

  it("omits product-price on mobile viewports to avoid orphan fade", () => {
    Object.defineProperty(window, "innerWidth", { value: 390, configurable: true });
    const card = makeVisibleElement("a");
    card.className = "catalog-card grid";
    const iconWrap = makeVisibleElement("div");
    iconWrap.className = "catalog-cardIcon";
    const iconImg = makeVisibleElement("img");
    iconWrap.appendChild(iconImg);
    const title = makeVisibleElement("div");
    title.className = "catalog-cardTitle";
    const price = makeVisibleElement("span");
    price.className = "catalog-cardPriceValue";
    card.append(iconWrap, title, price);
    document.body.appendChild(card);

    runViewTransition(() => {}, {
      path: "/produk/netflix",
      slug: "netflix",
      host: card,
      cardSelector: ":self",
      iconSelector: ".catalog-cardIcon img, .catalog-cardIcon span",
      titleSelector: ".catalog-cardTitle",
      priceSelector: ".catalog-cardPriceValue",
    });

    expect(card.style.viewTransitionName).toBe("product-card");
    expect(iconImg.style.viewTransitionName).toBe("product-icon");
    expect(title.style.viewTransitionName).toBe("product-title");
    expect(price.style.viewTransitionName).toBe("");
  });
});
