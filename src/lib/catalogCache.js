let products = null;

export function getCatalogProductsCache() {
  return products;
}

export function setCatalogProductsCache(data) {
  products = Array.isArray(data) ? data : null;
}

export function hasCatalogProductsCache() {
  return Array.isArray(products) && products.length > 0;
}

export function saleDiscounts(sales) {
  const discounts = new Map();
  for (const sale of sales || []) {
    if (sale.variant_id && !discounts.has(sale.variant_id)) {
      discounts.set(sale.variant_id, sale.discount_percent);
    }
  }
  return discounts;
}
