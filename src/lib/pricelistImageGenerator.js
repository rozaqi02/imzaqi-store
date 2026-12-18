import { formatGuaranteeLabel, formatIDR, isKnownOutOfStock, packDisplayName } from "./format";

const SANS = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

function loadImage(src, { crossOrigin = true, timeoutMs = 4000 } = {}) {
  return new Promise((resolve) => {
    if (!src || typeof Image === "undefined") {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    if (crossOrigin) img.crossOrigin = "anonymous";
    img.onload = () => {
      clearTimeout(timer);
      done(img.naturalWidth > 0 ? img : null);
    };
    img.onerror = () => {
      clearTimeout(timer);
      done(null);
    };
    img.src = src;
  });
}

function canExportImage(img) {
  if (!img || typeof document === "undefined") return false;
  try {
    const probe = document.createElement("canvas");
    probe.width = 2;
    probe.height = 2;
    const pctx = probe.getContext("2d");
    if (!pctx) return false;
    pctx.drawImage(img, 0, 0, 2, 2);
    probe.toDataURL("image/png");
    return true;
  } catch {
    return false;
  }
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, rad);
  } else {
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
}

function drawConvexCard(ctx, x, y, w, h, r, palette, { highlight = false, dimmed = false } = {}) {
  ctx.save();
  if (dimmed) ctx.globalAlpha = 0.72;

  // Ambient drop shadow (neumorphic lower-right)
  ctx.shadowColor = palette.shadow;
  ctx.shadowBlur = 24;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fillStyle = highlight ? palette.cardSelected : palette.card;
  ctx.fill();

  // Reset shadow for crisp rim border
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.lineWidth = highlight ? 2.5 : 1.5;
  ctx.strokeStyle = highlight ? palette.selectedEdge : palette.edge;
  ctx.stroke();

  // Top inner ceramic specular highlight
  drawRoundedRect(ctx, x + 1.5, y + 1.5, w - 3, h - 3, Math.max(2, r - 1.5));
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = palette.rim;
  ctx.stroke();
  ctx.restore();
}

function drawPill(ctx, text, x, y, { bg, fg, border, fontSize = 19, weight = 750, padX = 16, height = 34 } = {}) {
  ctx.save();
  ctx.font = `${weight} ${fontSize}px ${SANS}`;
  const textW = ctx.measureText(text).width;
  const w = Math.ceil(textW + padX * 2);
  drawRoundedRect(ctx, x, y, w, height, height / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = border;
    ctx.stroke();
  }
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + padX, y + height / 2 + 0.5);
  ctx.restore();
  return w;
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || "").trim();
  if (!str) return "";
  if (ctx.measureText(str).width <= maxWidth) return str;
  let out = str;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}…`;
}

function parseDurationDays(text) {
  const s = String(text || "").toLowerCase();
  const yearMatch = s.match(/(\d+)\s*(?:thn|tahun|year)/);
  if (yearMatch) return parseInt(yearMatch[1], 10) * 365;
  const monthMatch = s.match(/(\d+)\s*(?:bln|bulan|month)/);
  if (monthMatch) return parseInt(monthMatch[1], 10) * 30;
  const weekMatch = s.match(/(\d+)\s*(?:mgg|minggu|week)/);
  if (weekMatch) return parseInt(weekMatch[1], 10) * 7;
  const dayMatch = s.match(/(\d+)\s*(?:hr|hari|day)/);
  if (dayMatch) return parseInt(dayMatch[1], 10);
  return 0;
}

function getPerDayPrice(variant, price) {
  if (!variant || !price || price <= 0) return null;
  const days = parseDurationDays(`${variant.duration_label || ""} ${variant.name || ""}`);
  if (!Number.isFinite(days) || days < 7 || days > 3660) return null;
  const raw = price / days;
  if (!Number.isFinite(raw) || raw < 50) return null;
  return raw >= 500 ? Math.round(raw / 100) * 100 : Math.round(raw / 50) * 50;
}

const PALETTES = {
  light: {
    bgTop: "#f3f8f5",
    bgBottom: "#e7f1ec",
    card: "#f9fcfa",
    cardSelected: "#e1f2ea",
    bed: "#e5efe9",
    edge: "rgba(18, 52, 40, 0.11)",
    selectedEdge: "rgba(7, 95, 70, 0.38)",
    rim: "rgba(255, 255, 255, 0.88)",
    shadow: "rgba(18, 46, 34, 0.10)",
    ink: "#152b23",
    muted: "#526761",
    accent: "#075f46",
    accentPillBg: "#e1f2ea",
    accentPillBorder: "rgba(7, 95, 70, 0.24)",
    soldOutBg: "#e6ece9",
    soldOutFg: "#647570",
    flashBg: "#dc2626",
    ctaStart: "#00835e",
    ctaEnd: "#00694a",
    ctaBorder: "rgba(0, 79, 59, 0.55)",
  },
  dark: {
    bgTop: "#131917",
    bgBottom: "#0e1311",
    card: "#1a221f",
    cardSelected: "#152922",
    bed: "#121715",
    edge: "rgba(255, 255, 255, 0.08)",
    selectedEdge: "rgba(176, 221, 200, 0.36)",
    rim: "rgba(255, 255, 255, 0.05)",
    shadow: "rgba(0, 0, 0, 0.48)",
    ink: "#f0f5f2",
    muted: "#a5b8b0",
    accent: "#b0ddc8",
    accentPillBg: "#152922",
    accentPillBorder: "rgba(176, 221, 200, 0.24)",
    soldOutBg: "#212926",
    soldOutFg: "#8fa29a",
    flashBg: "#dc2626",
    ctaStart: "#138367",
    ctaEnd: "#006e51",
    ctaBorder: "rgba(176, 221, 200, 0.28)",
  },
};

export async function generatePricelistPng({
  product,
  variants = [],
  flashSaleMap = new Map(),
  topSellerVariantId = null,
  categoryLabel = "",
  soldTotal = 0,
  guaranteePreview = "Garansi sesuai paket",
  theme = "light",
} = {}) {
  if (typeof document === "undefined" || !product) {
    throw new Error("Tidak dapat membuat gambar pricelist di lingkungan ini.");
  }

  if (document.fonts?.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 800))]);
  }

  const palette = PALETTES[theme === "dark" ? "dark" : "light"];
  const sortedVariants = variants.slice().sort((a, b) => {
    const outDiff = Number(isKnownOutOfStock(a)) - Number(isKnownOutOfStock(b));
    if (outDiff !== 0) return outDiff;
    if (topSellerVariantId) {
      if (a.id === topSellerVariantId) return -1;
      if (b.id === topSellerVariantId) return 1;
    }
    return (a.sort_order || 0) - (b.sort_order || 0);
  });

  const MAX_ROWS = 9;
  const shownVariants = sortedVariants.slice(0, MAX_ROWS);
  const hiddenCount = Math.max(0, sortedVariants.length - shownVariants.length);

  const W = 1080;
  const PAD = 56;
  const CONTENT_W = W - PAD * 2;
  const TOP_BAR_H = 84;
  const HERO_H = 196;
  const ROW_H = 126;
  const ROW_GAP = 18;
  const MORE_NOTE_H = hiddenCount > 0 ? 44 : 0;
  const FOOTER_H = 114;

  const rowsBlockH =
    shownVariants.length > 0
      ? shownVariants.length * ROW_H + (shownVariants.length - 1) * ROW_GAP
      : 120;

  const H = Math.max(
    1020,
    PAD + TOP_BAR_H + 26 + HERO_H + 34 + rowsBlockH + MORE_NOTE_H + 36 + FOOTER_H + PAD
  );

  const [logoImgRaw, productImgRaw] = await Promise.all([
    loadImage("/imzaqistore_logo.png", { crossOrigin: false }),
    product.icon_url ? loadImage(product.icon_url, { crossOrigin: true }) : Promise.resolve(null),
  ]);

  const logoImg = canExportImage(logoImgRaw) ? logoImgRaw : null;
  const productImg = canExportImage(productImgRaw) ? productImgRaw : null;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak tersedia.");

  // 1. Background parchment/obsidian gradient
  const bgGrad = ctx.createLinearGradient(0, 0, W * 0.35, H);
  bgGrad.addColorStop(0, palette.bgTop);
  bgGrad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  let y = PAD;

  // 2. Top Brand Header (crop transparent vertical margin of square logo asset so badge is bold & crisp)
  if (logoImg) {
    const srcW = logoImg.naturalWidth;
    const srcH = logoImg.naturalHeight;
    const cropY = Math.round(srcH * 0.22);
    const cropH = Math.round(srcH * 0.56);
    const cropX = Math.round(srcW * 0.06);
    const cropW = Math.round(srcW * 0.88);
    const destH = 64;
    const destW = Math.round((cropW / Math.max(1, cropH)) * destH);
    const destY = y + Math.round((TOP_BAR_H - destH) / 2);
    ctx.drawImage(logoImg, cropX, cropY, cropW, cropH, PAD, destY, destW, destH);

    ctx.save();
    ctx.font = `800 30px ${SANS}`;
    ctx.fillStyle = palette.ink;
    ctx.textBaseline = "middle";
    ctx.fillText("imzaqi.store", PAD + destW + 18, y + TOP_BAR_H / 2 + 1);
    ctx.restore();
  } else {
    ctx.save();
    ctx.font = `800 34px ${SANS}`;
    ctx.fillStyle = palette.accent;
    ctx.textBaseline = "middle";
    ctx.fillText("imzaqi.store", PAD, y + TOP_BAR_H / 2);
    ctx.restore();
  }

  // Right-side "PRICELIST" tactile badge
  ctx.save();
  ctx.font = `700 20px ${MONO}`;
  const tagText = "PRICELIST";
  const tagW = Math.ceil(ctx.measureText(tagText).width + 34);
  const tagX = W - PAD - tagW;
  const tagY = y + Math.round((TOP_BAR_H - 42) / 2);
  drawRoundedRect(ctx, tagX, tagY, tagW, 42, 21);
  ctx.fillStyle = palette.bed;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = palette.edge;
  ctx.stroke();
  ctx.fillStyle = palette.accent;
  ctx.textBaseline = "middle";
  ctx.fillText(tagText, tagX + 17, tagY + 21.5);
  ctx.restore();

  y += TOP_BAR_H + 26;

  // 3. Hero Product Card
  drawConvexCard(ctx, PAD, y, CONTENT_W, HERO_H, 34, palette);

  const iconSize = 122;
  const iconX = PAD + 36;
  const iconY = y + Math.round((HERO_H - iconSize) / 2);
  const iconR = Math.round(iconSize * 0.22);

  ctx.save();
  ctx.shadowColor = palette.shadow;
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, iconX, iconY, iconSize, iconSize, iconR);
  ctx.fillStyle = palette.bed;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.clip();
  if (productImg) {
    ctx.drawImage(productImg, iconX, iconY, iconSize, iconSize);
  } else {
    const initGrad = ctx.createLinearGradient(iconX, iconY, iconX + iconSize, iconY + iconSize);
    initGrad.addColorStop(0, palette.ctaStart);
    initGrad.addColorStop(1, palette.ctaEnd);
    ctx.fillStyle = initGrad;
    ctx.fillRect(iconX, iconY, iconSize, iconSize);
    ctx.font = `800 56px ${SANS}`;
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(product.name || "P").slice(0, 1).toUpperCase(), iconX + iconSize / 2, iconY + iconSize / 2 + 2);
  }
  ctx.restore();

  // Product title & metadata
  const copyX = iconX + iconSize + 30;
  const copyMaxW = W - PAD - 34 - copyX;

  let titleY = y + 52;
  if (categoryLabel) {
    drawPill(ctx, String(categoryLabel).toUpperCase(), copyX, y + 32, {
      bg: palette.accentPillBg,
      fg: palette.accent,
      border: palette.accentPillBorder,
      fontSize: 16,
      weight: 800,
      padX: 14,
      height: 30,
    });
    titleY = y + 98;
  }

  ctx.save();
  let titleSize = 42;
  ctx.font = `800 ${titleSize}px ${SANS}`;
  while (ctx.measureText(String(product.name || "")).width > copyMaxW && titleSize > 28) {
    titleSize -= 2;
    ctx.font = `800 ${titleSize}px ${SANS}`;
  }
  ctx.fillStyle = palette.ink;
  ctx.textBaseline = "middle";
  ctx.fillText(truncateText(ctx, product.name, copyMaxW), copyX, titleY);

  const metaParts = [];
  if (soldTotal > 0) metaParts.push(`${soldTotal}+ terjual`);
  if (guaranteePreview) metaParts.push(guaranteePreview);
  ctx.font = `600 21px ${SANS}`;
  ctx.fillStyle = palette.muted;
  ctx.fillText(truncateText(ctx, metaParts.join(" · "), copyMaxW), copyX, titleY + 42);
  ctx.restore();

  y += HERO_H + 34;

  // 4. Variant Pricelist Cards
  for (const variant of shownVariants) {
    const out = isKnownOutOfStock(variant);
    const flashDiscount = Number(flashSaleMap?.get?.(variant.id) || 0);
    const effectivePrice =
      flashDiscount > 0
        ? Math.round(variant.price_idr * (1 - flashDiscount / 100))
        : variant.price_idr;
    const isTop = !out && variant.id === topSellerVariantId;
    const isHighlight = !out && (flashDiscount > 0 || isTop);

    drawConvexCard(ctx, PAD, y, CONTENT_W, ROW_H, 26, palette, {
      highlight: isHighlight,
      dimmed: out,
    });

    const displayName = packDisplayName(variant, variants);
    const durationLabel = String(variant.duration_label || "").replace(/^durasi\s+/i, "").trim();
    const guaranteeLabel = formatGuaranteeLabel(variant.guarantee_text);
    const perDay = getPerDayPrice(variant, effectivePrice);

    const priceColW = 290;
    const leftX = PAD + 30;
    const leftMaxW = CONTENT_W - 60 - priceColW - 18;
    const rightEdgeX = PAD + CONTENT_W - 30;

    // Left: Name + Badge + Facts
    ctx.save();
    let badgeText = "";
    let badgeOpts = null;
    if (out) {
      badgeText = "STOK HABIS";
      badgeOpts = { bg: palette.soldOutBg, fg: palette.soldOutFg, fontSize: 14, weight: 800, padX: 12, height: 26 };
    } else if (flashDiscount > 0) {
      badgeText = `−${flashDiscount}%`;
      badgeOpts = { bg: palette.flashBg, fg: "#ffffff", fontSize: 15, weight: 800, padX: 11, height: 26 };
    } else if (isTop) {
      badgeText = "PALING LARIS";
      badgeOpts = {
        bg: palette.card,
        fg: palette.accent,
        border: palette.accentPillBorder,
        fontSize: 14,
        weight: 800,
        padX: 12,
        height: 26,
      };
    }

    ctx.font = `750 28px ${SANS}`;
    const reserveBadgeW = badgeText ? 148 : 0;
    const fittedName = truncateText(ctx, displayName, Math.max(180, leftMaxW - reserveBadgeW));
    const nameW = ctx.measureText(fittedName).width;
    ctx.fillStyle = palette.ink;
    ctx.textBaseline = "middle";
    ctx.fillText(fittedName, leftX, y + 46);

    if (badgeText && badgeOpts) {
      drawPill(ctx, badgeText, leftX + nameW + 14, y + 33, badgeOpts);
    }

    const facts = [durationLabel, guaranteeLabel].filter(Boolean).join(" · ");
    ctx.font = `500 21px ${SANS}`;
    ctx.fillStyle = palette.muted;
    ctx.fillText(truncateText(ctx, facts || "Siap diproses via QRIS", leftMaxW), leftX, y + 86);
    ctx.restore();

    // Right: Price + Per-day or Old Price
    ctx.save();
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    ctx.font = `800 35px ${SANS}`;
    ctx.fillStyle = out ? palette.muted : palette.accent;
    ctx.fillText(formatIDR(effectivePrice), rightEdgeX, y + 47);

    if (flashDiscount > 0) {
      const oldLabel = formatIDR(variant.price_idr);
      ctx.font = `600 20px ${SANS}`;
      ctx.fillStyle = palette.muted;
      const oldW = ctx.measureText(oldLabel).width;
      const subY = y + 86;
      ctx.fillText(oldLabel, rightEdgeX, subY);
      ctx.strokeStyle = palette.muted;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(rightEdgeX - oldW, subY);
      ctx.lineTo(rightEdgeX, subY);
      ctx.stroke();
    } else if (perDay) {
      ctx.font = `600 20px ${SANS}`;
      ctx.fillStyle = palette.muted;
      ctx.fillText(`≈ ${formatIDR(perDay)}/hr`, rightEdgeX, y + 86);
    } else if (!out) {
      const stockNum = variant.stock == null || variant.stock === "" ? null : Number(variant.stock);
      const stockCopy = stockNum != null && Number.isFinite(stockNum) && stockNum <= 5
        ? `Sisa ${stockNum}`
        : "Tersedia";
      ctx.font = `600 19px ${SANS}`;
      ctx.fillStyle = palette.muted;
      ctx.fillText(stockCopy, rightEdgeX, y + 86);
    }
    ctx.restore();

    y += ROW_H + ROW_GAP;
  }

  if (hiddenCount > 0) {
    ctx.save();
    ctx.font = `600 21px ${SANS}`;
    ctx.fillStyle = palette.muted;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`+${hiddenCount} paket lainnya tersedia di imzaqi.store`, W / 2, y + 14);
    ctx.restore();
    y += MORE_NOTE_H;
  }

  y += 18;

  // 5. Bottom Jade-Teal CTA Footer Strip
  const footerY = Math.max(y, H - PAD - FOOTER_H);
  ctx.save();
  ctx.shadowColor = palette.shadow;
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, PAD, footerY, CONTENT_W, FOOTER_H, 28);
  const ctaGrad = ctx.createLinearGradient(PAD, footerY, PAD + CONTENT_W, footerY + FOOTER_H);
  ctaGrad.addColorStop(0, palette.ctaStart);
  ctaGrad.addColorStop(1, palette.ctaEnd);
  ctx.fillStyle = ctaGrad;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = palette.ctaBorder;
  ctx.stroke();

  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
  ctx.font = `600 20px ${SANS}`;
  ctx.fillText("Order mandiri 24 jam via QRIS", PAD + 34, footerY + 39);

  ctx.fillStyle = "#ffffff";
  ctx.font = `800 30px ${SANS}`;
  ctx.fillText("imzaqi.store", PAD + 34, footerY + 77);

  // Right frosted pill
  const rightPillText = "Proses 5–30 menit";
  ctx.font = `700 20px ${SANS}`;
  const rpW = Math.ceil(ctx.measureText(rightPillText).width + 38);
  const rpX = PAD + CONTENT_W - 30 - rpW;
  const rpY = footerY + Math.round((FOOTER_H - 48) / 2);
  drawRoundedRect(ctx, rpX, rpY, rpW, 48, 24);
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.30)";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(rightPillText, rpX + 19, rpY + 24.5);
  ctx.restore();

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Gagal mengonversi gambar pricelist.");
  const slug = String(product.slug || product.name || "produk")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return {
    blob,
    filename: `pricelist-${slug || "produk"}-imzaqi.png`,
  };
}
