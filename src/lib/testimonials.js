import { resolveTestimonialCategory } from "./productCategories";

// The schema requires image_url even for a text-only review.
export const TEXT_REVIEW_IMAGE = "/icon.png#review";

function parseStructuredCaption(caption) {
  const raw = String(caption || "").trim();
  if (!raw) return {};
  const result = {};
  const ratingMatch = raw.match(/^\[([1-5])\/5\]\s*/);
  let rest = raw;
  if (ratingMatch) {
    result.rating = Number(ratingMatch[1]);
    rest = rest.slice(ratingMatch[0].length);
  }
  const adminMatch = rest.match(/^(.*)\s*·\s*Dari\s+([^(]+?)(?:\s*\(([^)]+)\))?\s*$/i);
  if (adminMatch) {
    result.cleanCaption = adminMatch[1].replace(/^["“]|["”]$/g, "").trim();
    result.customerName = adminMatch[2].trim();
    if (adminMatch[3]) result.productName = adminMatch[3].trim();
    return result;
  }
  const reviewMatch = rest.match(/^"([^"]+)"\s*,\s*([^()]+?)(?:\s*\(#([A-Z0-9-]+)\))?\s*$/i);
  if (reviewMatch) {
    result.cleanCaption = reviewMatch[1].trim();
    result.customerName = reviewMatch[2].trim();
    return result;
  }
  return result;
}

export function enrichTestimonial(item) {
  if (!item || typeof item !== "object") return item;
  const parsed = item.rating ? {} : parseStructuredCaption(item.caption);
  const productName = String(item.product_name || parsed.productName || "").trim();
  const categoryMeta = resolveTestimonialCategory({
    ...item,
    product_name: productName,
  });

  return {
    ...item,
    textOnly: item.image_url === TEXT_REVIEW_IMAGE,
    display_caption: parsed.cleanCaption || String(item.caption || "").trim(),
    product_name: productName,
    customer_name: String(item.customer_name || parsed.customerName || "").trim(),
    rating: Number(item.rating || parsed.rating || 0) || null,
    category_meta: categoryMeta,
    category_key: categoryMeta?.key || "uncategorized",
    category_label: categoryMeta?.label || "",
  };
}


export function matchesReview(item, product) {
  if (item.product_id && product.id) return String(item.product_id) === String(product.id);
  const name = String(product.name || "").trim().toLowerCase();
  return Boolean(name && item.product_name?.trim().toLowerCase() === name);
}

export function reviewLink(id, name) {
  const params = new URLSearchParams({ produk: name || "" });
  if (id) params.set("produk_id", id);
  return "/testimoni?" + params;
}

// Older rows without a product still need a separate place in the gallery.
export function groupReviews(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.product_id || item.product_name?.toLowerCase() || "row-" + item.id;
    if (!groups.has(key)) groups.set(key, { item, count: 0 });
    groups.get(key).count++;
  }
  return Array.from(groups.values());
}
