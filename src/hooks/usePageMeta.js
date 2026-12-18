import { useEffect } from "react";

const SITE_URL = "https://imzaqi.store";
const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image-v3.jpg`;

function resolveAbsoluteUrl(url) {
  if (!url) return DEFAULT_OG_IMAGE;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("//")) return `https:${url}`;
  const path = url.startsWith("/") ? url : `/${url}`;
  return `${SITE_URL}${path}`;
}

function upsertMeta(selector, attrs) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement("meta");
    Object.entries(attrs).forEach(([k, v]) => {
      if (k === "name" || k === "property") el.setAttribute(k, v);
    });
    document.head.appendChild(el);
  }
  Object.entries(attrs).forEach(([k, v]) => {
    el.setAttribute(k, v);
  });
}

function upsertLink(rel, attrs) {
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    document.head.appendChild(el);
  }
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
}

/**
 * Per-page meta: title, description, OG, Twitter, canonical.
 * @param {object} options
 * @param {string} [options.title]
 * @param {string} [options.description]
 * @param {string} [options.ogImage] - Full URL. Falls back to the site social preview.
 */
export function usePageMeta({ title, description, ogImage } = {}) {
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!/^\/produk\/[^/]+\/?$/.test(window.location.pathname)) {
      document.getElementById("jsonld-product")?.remove();
    }

    const base = "Imzaqi Store";
    const nextTitle = title ? `${title} - ${base}` : `${base} - Langganan Premium, Harga Pelajar`;
    const nextDesc = description || "Jual akun premium Netflix, Spotify, Canva, ChatGPT dan lainnya. Bayar QRIS, langsung aktif. Bergaransi.";
    const nextImage = resolveAbsoluteUrl(ogImage);
    const nextUrl = typeof window !== "undefined"
      ? `${SITE_URL}${window.location.pathname}${window.location.search}`
      : SITE_URL;
    const canonicalUrl = typeof window !== "undefined"
      ? `${SITE_URL}${window.location.pathname}`
      : SITE_URL;

    document.title = nextTitle;

    // Standard meta
    upsertMeta('meta[name="description"]', { name: "description", content: nextDesc });

    // Open Graph
    upsertMeta('meta[property="og:title"]', { property: "og:title", content: nextTitle });
    upsertMeta('meta[property="og:description"]', { property: "og:description", content: nextDesc });
    upsertMeta('meta[property="og:url"]', { property: "og:url", content: nextUrl });
    upsertMeta('meta[property="og:image"]', { property: "og:image", content: nextImage });
    const imageAlt = nextImage === DEFAULT_OG_IMAGE
      ? "Imzaqi Store: Langganan premium gak harus mahal. Budget aman, harga pelajar."
      : nextTitle;
    upsertMeta('meta[property="og:image:alt"]', { property: "og:image:alt", content: imageAlt });
    if (nextImage === DEFAULT_OG_IMAGE) {
      upsertMeta('meta[property="og:image:width"]', { property: "og:image:width", content: "1200" });
      upsertMeta('meta[property="og:image:height"]', { property: "og:image:height", content: "630" });
      upsertMeta('meta[property="og:image:type"]', { property: "og:image:type", content: "image/jpeg" });
    } else {
      // Product logos can have different dimensions and formats.
      for (const property of ["og:image:width", "og:image:height", "og:image:type"]) {
        document.head.querySelector(`meta[property="${property}"]`)?.remove();
      }
    }

    // Twitter Card
    upsertMeta('meta[name="twitter:card"]', { name: "twitter:card", content: "summary_large_image" });
    upsertMeta('meta[name="twitter:title"]', { name: "twitter:title", content: nextTitle });
    upsertMeta('meta[name="twitter:description"]', { name: "twitter:description", content: nextDesc });
    upsertMeta('meta[name="twitter:image"]', { name: "twitter:image", content: nextImage });
    upsertMeta('meta[name="twitter:image:alt"]', { name: "twitter:image:alt", content: imageAlt });

    // Canonical
    upsertLink("canonical", { rel: "canonical", href: canonicalUrl });
  }, [title, description, ogImage]);
}

export default usePageMeta;
