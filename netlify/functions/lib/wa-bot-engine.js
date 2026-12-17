const SITE_URL = "https://imzaqi.store";
const CATALOG_URL = `${SITE_URL}/produk`;
const STATUS_BASE_URL = `${SITE_URL}/status`;
const SUPPORT_HOURS = "08.00–22.00 WIB";
const ORDER_PROCESSING_ESTIMATE = "5–30 menit";
const DEFAULT_DELAY_MINUTES = 30;
const ECHO_GUARD_WINDOW_MS = 5 * 60 * 1000;

const ORDER_STATUS_LABELS = {
  pending: "Menunggu Pembayaran",
  pending_payment: "Menunggu Pembayaran",
  paid_reported: "Pembayaran Dilaporkan (Menunggu Verifikasi Admin)",
  processing: "Sedang Diproses Admin",
  done: "Selesai / Sukses",
  cancelled: "Dibatalkan",
  expired: "Kedaluwarsa",
};

const PRODUCT_ALIAS_KEYWORDS = {
  netflix: ["netflix", "nf", "netflik"],
  spotify: ["spotify", "spotipi"],
  canva: ["canva", "kanva"],
  chatgpt: ["chatgpt", "chat gpt", "gpt", "openai"],
  youtube: ["youtube", "yt", "yutub"],
  disney: ["disney", "disney+", "hotstar"],
  capcut: ["capcut", "cap cut"],
  vidio: ["vidio"],
  viu: ["viu"],
  wetv: ["wetv", "we tv"],
  iqiyi: ["iqiyi"],
  prime: ["prime", "amazon prime", "prime video"],
  turnitin: ["turnitin"],
  grammarly: ["grammarly", "gramarly"],
  quillbot: ["quillbot", "quilbot"],
  scribd: ["scribd"],
  zoom: ["zoom"],
  duolingo: ["duolingo"],
  perplexity: ["perplexity"],
  claude: ["claude"],
  gemini: ["gemini"],
  office: ["office", "microsoft", "ms office", "365"],
  bstation: ["bstation", "bilibili"],
  crunchyroll: ["crunchyroll"],
  hbo: ["hbo", "max"],
  apple: ["apple tv", "apple music", "icloud"],
};

function normalizeDigits(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  return digits;
}

function formatIdr(amount) {
  const n = Number(amount || 0);
  if (!Number.isFinite(n)) return "Rp0";
  return `Rp${new Intl.NumberFormat("id-ID").format(Math.round(n))}`;
}

function extractOrderCode(text) {
  const match = String(text || "").match(/\b(IMZ-[A-Z0-9-]+)\b/i);
  return match ? match[1].toUpperCase() : "";
}

function isGroupMessage(payload) {
  const sender = String(payload?.sender || "").trim();
  const member = String(payload?.member || "").trim();
  const target = String(payload?.target || payload?.chat || "").trim();
  return sender.includes("@g.us") || target.includes("@g.us") || Boolean(member);
}

function toBoolFlag(value) {
  if (value === true || value === 1) return true;
  const s = String(value ?? "").trim().toLowerCase();
  return s === "true" || s === "1" || s === "yes";
}

/**
 * Deteksi apakah payload webhook berasal dari pesan keluar admin sendiri
 * (saat fitur Quick Reply / "reply to your own message" di Fonnte aktif).
 */
function detectOutgoingAdminMessage(payload) {
  const device = normalizeDigits(payload?.device);
  const sender = normalizeDigits(payload?.sender);
  const candidateTarget = normalizeDigits(
    payload?.target ||
      payload?.receiver ||
      payload?.recipient ||
      payload?.to ||
      payload?.chat ||
      payload?.remoteJid ||
      payload?.remote_jid
  );

  const direction = String(payload?.direction || payload?.type || "").trim().toLowerCase();
  const explicitFromMe =
    toBoolFlag(payload?.fromMe) ||
    toBoolFlag(payload?.from_me) ||
    toBoolFlag(payload?.isMe) ||
    toBoolFlag(payload?.is_me) ||
    toBoolFlag(payload?.me) ||
    direction === "out" ||
    direction === "outgoing";

  const senderIsDevice = Boolean(device && sender && sender === device);

  if (!explicitFromMe && !senderIsDevice) {
    return { isOutgoing: false, customerPhone: "" };
  }

  let customerPhone = "";
  if (candidateTarget && candidateTarget !== device) {
    customerPhone = candidateTarget;
  } else if (sender && sender !== device) {
    customerPhone = sender;
  }

  return { isOutgoing: true, customerPhone };
}

function hasAnyKeyword(lowerText, keywords) {
  return keywords.some((kw) => lowerText.includes(kw));
}

function hasWordMatch(lowerText, token) {
  const escaped = String(token || "")
    .trim()
    .toLowerCase()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!escaped) return false;
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, "i").test(lowerText);
}

function getSupabaseReadConfig(env = process.env) {
  const url = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const key = String(
    env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || ""
  ).trim();
  return { url, key };
}

function getSupabaseQueueConfig(env = process.env) {
  const url = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return { url, serviceKey };
}

async function fetchActiveCatalog({ supabaseUrl, supabaseKey, fetchImpl = fetch } = {}) {
  if (!supabaseUrl || !supabaseKey) return [];
  try {
    const endpoint =
      `${supabaseUrl}/rest/v1/products` +
      `?select=id,slug,name,category,sort_order,product_variants(id,name,duration_label,price_idr,stock,is_active,sort_order,guarantee_text)` +
      `&is_active=eq.true&order=sort_order.asc`;
    const res = await fetchImpl(endpoint, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
    });
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows.map((product) => ({
      ...product,
      variants: (Array.isArray(product.product_variants) ? product.product_variants : [])
        .filter((v) => v && v.is_active !== false)
        .sort((a, b) => Number(a.sort_order ?? 100) - Number(b.sort_order ?? 100)),
    }));
  } catch {
    return [];
  }
}

async function fetchOrderPublic({ supabaseUrl, supabaseKey, orderCode, fetchImpl = fetch } = {}) {
  if (!supabaseUrl || !supabaseKey || !orderCode) return null;
  try {
    const res = await fetchImpl(`${supabaseUrl}/rest/v1/rpc/get_order_public`, {
      method: "POST",
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_order_code: orderCode }),
    });
    if (!res.ok) return null;
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) return rows[0];
    if (rows && typeof rows === "object" && rows.order_code) return rows;
    return null;
  } catch {
    return null;
  }
}

function findMentionedProducts(lowerText, catalog) {
  if (!Array.isArray(catalog) || catalog.length === 0) return [];
  const matches = [];

  for (const product of catalog) {
    const nameLower = String(product?.name || "").toLowerCase();
    const slugLower = String(product?.slug || "").toLowerCase().replace(/-/g, " ");
    let matched = false;

    if (nameLower && hasWordMatch(lowerText, nameLower)) {
      matched = true;
    } else if (slugLower && hasWordMatch(lowerText, slugLower)) {
      matched = true;
    } else {
      const nameTokens = nameLower.split(/\s+/).filter((t) => t.length >= 3);
      if (nameTokens.some((token) => hasWordMatch(lowerText, token))) {
        matched = true;
      }
    }

    if (!matched) {
      for (const [canonical, aliases] of Object.entries(PRODUCT_ALIAS_KEYWORDS)) {
        const productMatchesCanonical =
          nameLower.includes(canonical) || slugLower.includes(canonical);
        if (productMatchesCanonical && aliases.some((alias) => hasWordMatch(lowerText, alias))) {
          matched = true;
          break;
        }
      }
    }

    if (matched) matches.push(product);
  }

  return matches.slice(0, 3);
}

function mentionsAnyProductAlias(lowerText) {
  return Object.values(PRODUCT_ALIAS_KEYWORDS).some((aliases) =>
    aliases.some((alias) => hasWordMatch(lowerText, alias))
  );
}

function formatProductDetailsMessage(greeting, products) {
  const sections = products.map((product) => {
    const variants = Array.isArray(product.variants) ? product.variants : [];
    const lines = [`*${product.name}*`];
    if (variants.length === 0) {
      lines.push("• Lihat pilihan paket di website.");
    } else {
      for (const v of variants.slice(0, 6)) {
        const stockText = Number(v.stock || 0) > 0 ? `Stok: ${v.stock}` : "Stok habis";
        const duration = v.duration_label ? ` (${v.duration_label})` : "";
        lines.push(`• ${v.name}${duration} — *${formatIdr(v.price_idr)}* (${stockText})`);
      }
      if (variants.length > 6) {
        lines.push(`• ...dan ${variants.length - 6} paket lainnya`);
      }
    }
    if (product.slug) {
      lines.push(`Link order: ${CATALOG_URL}/${product.slug}`);
    }
    return lines.join("\n");
  });

  return [
    `${greeting} Berikut info paket & harga terbaru di *Imzaqi Store*:`,
    "",
    sections.join("\n\n"),
    "",
    `Kamu bisa langsung checkout mandiri 24 jam lewat link di atas ya. Kalau masih bingung, tinggal balas chat ini — admin siap bantu saat online (${SUPPORT_HOURS}).`,
  ].join("\n");
}

function formatCatalogSummaryMessage(greeting, catalog) {
  const activeWithVariants = (Array.isArray(catalog) ? catalog : []).filter(
    (p) => Array.isArray(p.variants) && p.variants.length > 0
  );

  if (activeWithVariants.length === 0) {
    return [
      `${greeting} Kamu bisa cek daftar lengkap produk, harga, dan stok real-time *Imzaqi Store* di:`,
      CATALOG_URL,
      "",
      "Kalau mau tanya produk tertentu (misal Netflix, Spotify, Canva, ChatGPT, dll), tinggal ketik nama produknya ya!",
    ].join("\n");
  }

  const lines = activeWithVariants.slice(0, 10).map((product) => {
    const minPrice = Math.min(...product.variants.map((v) => Number(v.price_idr || 0)));
    const hasStock = product.variants.some((v) => Number(v.stock || 0) > 0);
    const badge = hasStock ? "Ready" : "Habis";
    return `• *${product.name}* — mulai ${formatIdr(minPrice)} (${badge})`;
  });

  if (activeWithVariants.length > 10) {
    lines.push(`• ...dan ${activeWithVariants.length - 10} produk lainnya`);
  }

  return [
    `${greeting} Berikut katalog produk *Imzaqi Store* yang tersedia:`,
    "",
    lines.join("\n"),
    "",
    `Lihat detail varian & order langsung di:\n${CATALOG_URL}`,
    "",
    "Ketik nama produknya kalau mau lihat rincian harga paketnya ya!",
  ].join("\n");
}

/**
 * Mesin if/else pintar untuk menghasilkan balasan WhatsApp sesuai maksud chat.
 * Mengembalikan { intent, text } (selalu mengembalikan balasan untuk delayed reply,
 * termasuk fallback sopan bila chat belum dibalas admin selama 30 menit).
 */
async function buildSmartReply(payload, options = {}) {
  const rawMessage = String(payload?.message || payload?.text || "").trim();
  if (!rawMessage) return null;

  const lower = rawMessage.toLowerCase();
  const senderName = String(payload?.name || "").trim();
  const greeting = senderName ? `Halo kak ${senderName}!` : "Halo kak!";
  const orderCode = extractOrderCode(rawMessage);
  const statusUrl = orderCode
    ? `${STATUS_BASE_URL}?order=${encodeURIComponent(orderCode)}`
    : STATUS_BASE_URL;

  const fetchImpl = options.fetchImpl || fetch;
  const readCfg = options.supabaseConfig || getSupabaseReadConfig(options.env || process.env);

  // 1. Konfirmasi pembayaran / sudah transfer
  if (
    hasAnyKeyword(lower, [
      "saya sudah bayar",
      "sudah bayar",
      "udah bayar",
      "sdh bayar",
      "sudah tf",
      "udah tf",
      "sdh tf",
      "sudah transfer",
      "udah transfer",
      "bukti bayar",
      "bukti pembayaran",
      "bukti transfer",
      "bukti tf",
      "mengirimkan bukti pembayaran",
    ])
  ) {
    const orderPart = orderCode ? ` untuk pesanan *${orderCode}*` : "";
    let liveStatusLine = "";
    if (orderCode) {
      const order =
        options.orderLookup
          ? await options.orderLookup(orderCode)
          : await fetchOrderPublic({
              supabaseUrl: readCfg.url,
              supabaseKey: readCfg.key,
              orderCode,
              fetchImpl,
            });
      if (order?.status) {
        const label = ORDER_STATUS_LABELS[String(order.status).toLowerCase()] || order.status;
        liveStatusLine = `\nStatus saat ini: *${label}*`;
      }
    }

    return {
      intent: "payment_confirmation",
      text: [
        `${greeting} Terima kasih sudah order di *Imzaqi Store*.`,
        "",
        `Konfirmasi pembayaranmu${orderPart} sudah masuk.${liveStatusLine}`,
        `Admin akan segera cek dan proses begitu online ya (estimasi ${ORDER_PROCESSING_ESTIMATE} di jam layanan ${SUPPORT_HOURS}).`,
        "",
        "Sambil menunggu, kamu bisa pantau progres pesananmu di:",
        statusUrl,
      ].join("\n"),
    };
  }

  // 2. Klaim garansi / akun kendala / error
  if (
    hasAnyKeyword(lower, [
      "klaim garansi",
      "garansi",
      "kendala",
      "gabisa login",
      "ga bisa login",
      "tidak bisa login",
      "gak bisa login",
      "password salah",
      "sandi salah",
      "ke logout",
      "kelogout",
      "terlogout",
      "kena limit",
      "suspend",
      "banned",
      "replace",
      "akun error",
      "akun eror",
      "akun bermasalah",
      "akun mati",
      "akunnya error",
      "akunnya eror",
    ])
  ) {
    const orderPart = orderCode ? ` untuk pesanan *${orderCode}*` : "";
    const askOrderLine = orderCode
      ? "Sertakan juga screenshot kendalanya ya agar admin lebih cepat bantu replace/perbaikan."
      : "Boleh sekalian kirimkan *ID Order (IMZ-...)* dan screenshot kendalanya ya agar admin langsung bantu begitu online.";

    return {
      intent: "warranty_claim",
      text: [
        `${greeting} Laporan kendala/garansi${orderPart} sudah kami terima.`,
        "",
        askOrderLine,
        "",
        `Mohon ditunggu ya, admin akan segera bantu proses begitu online (jam layanan ${SUPPORT_HOURS}).`,
      ].join("\n"),
    };
  }

  // 3. Cek status order / menanyakan pesanan / menyebut kode IMZ-...
  if (
    orderCode ||
    hasAnyKeyword(lower, [
      "cek order",
      "cek pesanan",
      "status order",
      "status pesanan",
      "pesanan saya",
      "orderan saya",
      "pesanan ku",
      "orderanku",
      "sudah diproses",
      "udah diproses",
      "belum diproses",
      "belum masuk",
      "mana akunnya",
      "akunnya mana",
      "kapan diproses",
    ])
  ) {
    if (orderCode) {
      const order =
        options.orderLookup
          ? await options.orderLookup(orderCode)
          : await fetchOrderPublic({
              supabaseUrl: readCfg.url,
              supabaseKey: readCfg.key,
              orderCode,
              fetchImpl,
            });

      if (order) {
        const statusKey = String(order.status || "pending").toLowerCase();
        const statusLabel = ORDER_STATUS_LABELS[statusKey] || order.status;
        const lines = [
          `${greeting} Berikut status terbaru pesanan *${order.order_code}*:`,
          "",
          `Status: *${statusLabel}*`,
          `Total: *${formatIdr(order.total_idr)}*`,
        ];

        if (order.admin_note) {
          lines.push(`Catatan Admin: ${String(order.admin_note).trim()}`);
        }

        if (statusKey === "done") {
          lines.push("", "Pesanan ini sudah berstatus *Selesai*. Kalau ada kendala akun, balas saja chat ini ya!");
        } else if (statusKey === "cancelled" || statusKey === "expired") {
          lines.push("", `Pesanan ini berstatus *${statusLabel}*. Jika ingin order ulang, silakan langsung lewat ${CATALOG_URL}.`);
        } else {
          lines.push(
            "",
            `Admin akan segera memproses pesananmu begitu online (estimasi ${ORDER_PROCESSING_ESTIMATE} di jam layanan ${SUPPORT_HOURS}).`
          );
        }

        lines.push("", "Detail lengkap pesanan:", statusUrl);
        return { intent: "order_status", text: lines.join("\n") };
      }

      return {
        intent: "order_status",
        text: [
          `${greeting} Pesanmu sudah masuk.`,
          "",
          `Admin akan segera cek status pesanan *${orderCode}* begitu online ya. Kamu juga bisa pantau progresnya langsung di:`,
          statusUrl,
        ].join("\n"),
      };
    }

    return {
      intent: "order_status",
      text: [
        `${greeting} Untuk cek status pesanan, kamu bisa kirimkan *ID Order* (format *IMZ-XXXXXXXX*) di chat ini atau cek langsung di:`,
        STATUS_BASE_URL,
        "",
        `Admin juga akan segera membalas chat ini begitu online (${SUPPORT_HOURS}).`,
      ].join("\n"),
    };
  }

  // 4. Tanya jam operasional / buka tutup / admin online (sebelum "berapa" agar "jam berapa" tidak masuk katalog)
  const mentionsProduct = mentionsAnyProductAlias(lower);
  if (
    !mentionsProduct &&
    hasAnyKeyword(lower, [
      "jam buka",
      "jam operasional",
      "jam layanan",
      "masih buka",
      "buka ga",
      "buka gak",
      "buka nggak",
      "buka jam berapa",
      "tutup jam berapa",
      "jam berapa buka",
      "jam berapa tutup",
      "fast respon",
      "fast response",
      "admin online",
      "lagi online",
    ])
  ) {
    return {
      intent: "hours_inquiry",
      text: [
        `${greeting} Jam layanan admin *Imzaqi Store* setiap hari pukul *${SUPPORT_HOURS}* (estimasi proses ${ORDER_PROCESSING_ESTIMATE}).`,
        "",
        `Website tetap buka *24 jam* — kamu bisa langsung checkout kapan saja di ${CATALOG_URL}, nanti pesanan akan langsung diproses begitu admin online ya!`,
      ].join("\n"),
    };
  }

  // 5. Tanya promo / diskon / voucher (sebelum katalog umum agar "promo ada ga" tepat sasaran)
  if (
    !mentionsProduct &&
    hasAnyKeyword(lower, ["promo", "diskon", "voucher", "kupon", "kode promo", "potongan"])
  ) {
    return {
      intent: "promo_inquiry",
      text: [
        `${greeting} Untuk promo & flash sale terbaru *Imzaqi Store*, kamu bisa langsung cek di:`,
        CATALOG_URL,
        "",
        "Kalau kamu punya kode promo, tinggal masukkan di halaman checkout nanti totalnya langsung terpotong otomatis ya!",
      ].join("\n"),
    };
  }

  // 6. Tanya produk, harga, stok, atau katalog
  const asksCatalogOrPrice = hasAnyKeyword(lower, [
    "harga",
    "berapa",
    "brp",
    "ready",
    "stok",
    "stock",
    "list",
    "katalog",
    "daftar",
    "produk",
    "paket",
    "jual apa",
    "ada ga",
    "ada gak",
    "ada nggak",
    "masih ada",
    "tersedia",
    "pricelist",
    "price list",
  ]);

  if (asksCatalogOrPrice || mentionsProduct) {
    const catalog =
      options.catalogLookup
        ? await options.catalogLookup()
        : await fetchActiveCatalog({
            supabaseUrl: readCfg.url,
            supabaseKey: readCfg.key,
            fetchImpl,
          });

    const matchedProducts = findMentionedProducts(lower, catalog);
    if (matchedProducts.length > 0) {
      return {
        intent: "product_inquiry",
        text: formatProductDetailsMessage(greeting, matchedProducts),
      };
    }

    if (asksCatalogOrPrice || mentionsProduct) {
      return {
        intent: "catalog_inquiry",
        text: formatCatalogSummaryMessage(greeting, catalog),
      };
    }
  }

  // 7. Cara order / pembayaran / QRIS
  if (
    hasAnyKeyword(lower, [
      "cara order",
      "cara beli",
      "cara pesan",
      "cara bayar",
      "pembayaran",
      "metode bayar",
      "qris",
      "transfer",
      "rekening",
      "no rek",
      "norek",
      "dana",
      "ovo",
      "gopay",
      "shopeepay",
      "seabank",
      "bca",
      "bri",
      "bni",
      "mandiri",
      "ewallet",
      "e-wallet",
      "order dimana",
      "beli dimana",
      "pesan dimana",
      "link web",
      "website",
    ])
  ) {
    return {
      intent: "how_to_order",
      text: [
        `${greeting} Cara order di *Imzaqi Store* gampang banget:`,
        "",
        `1. Buka katalog di ${CATALOG_URL}`,
        "2. Pilih produk & varian paket yang diinginkan",
        "3. Isi nomor WhatsApp (dan email jika paket memerlukannya)",
        "4. Bayar via *QRIS* (bisa pakai DANA, GoPay, OVO, ShopeePay, atau Mobile Banking apa saja)",
        "5. Tekan *Saya sudah bayar* dan simpan ID Order (*IMZ-...*)",
        "",
        `Estimasi proses ${ORDER_PROCESSING_ESTIMATE} pada jam layanan ${SUPPORT_HOURS}.`,
      ].join("\n"),
    };
  }

  // 8. Sapaan umum (halo, p, min, permisi, assalamualaikum)
  const greetingWords = [
    "halo",
    "hallo",
    "hai",
    "hi",
    "hey",
    "p",
    "permisi",
    "assalamualaikum",
    "assalamu'alaikum",
    "asalamualaikum",
    "selamat pagi",
    "selamat siang",
    "selamat sore",
    "selamat malam",
    "pagi",
    "siang",
    "sore",
    "malam",
    "min",
    "admin",
    "kak",
    "bang",
    "mas",
    "mba",
    "mbak",
    "gan",
  ];
  const words = lower
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const isShortGreeting =
    words.length > 0 &&
    words.length <= 3 &&
    rawMessage.length <= 30 &&
    greetingWords.some((w) => hasWordMatch(lower, w));

  if (isShortGreeting) {
    return {
      intent: "greeting",
      text: [
        `${greeting} Mohon maaf admin sedang belum sempat membalas langsung.`,
        "",
        "Sambil menunggu admin online, aku bisa bantu cepat — coba balas dengan:",
        "• Ketik *nama produk* (misal: `netflix`, `canva`, `chatgpt`, `spotify`) untuk cek harga & stok",
        "• Ketik *katalog* untuk lihat semua produk",
        "• Kirim *ID Order (IMZ-...)* untuk cek status pesanan",
        "• Ketik *cara order* untuk panduan pembayaran QRIS",
        "",
        `Atau langsung cek website kami di ${SITE_URL}`,
      ].join("\n"),
    };
  }

  // 9. Fallback pintar jika pesan umum belum dibalas admin setelah 30 menit
  return {
    intent: "fallback_unanswered",
    text: [
      `${greeting} Mohon maaf menunggu lama — admin *Imzaqi Store* sedang sibuk/belum sempat membuka chat ini.`,
      "",
      "Pesanmu sudah kami terima dan akan segera dibalas admin begitu online (jam layanan " +
        `${SUPPORT_HOURS}).`,
      "",
      "Sambil menunggu, kamu bisa:",
      `• Cek katalog & order mandiri 24 jam: ${CATALOG_URL}`,
      `• Cek status pesanan: ${STATUS_BASE_URL}`,
      "• Atau balas dengan *nama produk* / *ID Order (IMZ-...)* biar aku bantu jawab otomatis!",
    ].join("\n"),
  };
}

async function sendFonnteMessage({ target, message, inboxid, token, fetchImpl = fetch }) {
  const bodyPayload = {
    target,
    message,
  };
  if (inboxid) {
    bodyPayload.inboxid = String(inboxid);
  }

  const res = await fetchImpl("https://api.fonnte.com/send", {
    method: "POST",
    headers: {
      Authorization: token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(bodyPayload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.status === false) {
    throw new Error(data?.reason || data?.detail || `Fonnte error (${res.status})`);
  }
  return data;
}

// ── Supabase Queue Helpers (wa_pending_replies) ──────────────────────────────

function queueHeaders(serviceKey, extra = {}) {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function getPendingReply({ supabaseUrl, serviceKey, phone, fetchImpl = fetch }) {
  const res = await fetchImpl(
    `${supabaseUrl}/rest/v1/wa_pending_replies?phone=eq.${encodeURIComponent(phone)}&limit=1`,
    { headers: queueHeaders(serviceKey) }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase read queue error (${res.status}): ${errText}`);
  }
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

function isLikelyBotEcho(existingRow, incomingMessage, nowMs = Date.now()) {
  if (!existingRow || existingRow.status !== "sent") return false;
  const sentMs = existingRow.sent_at ? Date.parse(existingRow.sent_at) : NaN;
  if (!Number.isFinite(sentMs) || nowMs - sentMs > ECHO_GUARD_WINDOW_MS) return false;
  const a = String(existingRow.reply_text || "").trim();
  const b = String(incomingMessage || "").trim();
  return Boolean(a && b && a === b);
}

async function upsertPendingReply({
  supabaseUrl,
  serviceKey,
  phone,
  senderName,
  message,
  inboxId,
  intent,
  replyText,
  delayMinutes = DEFAULT_DELAY_MINUTES,
  now = new Date(),
  existingRow = null,
  fetchImpl = fetch,
}) {
  const nowIso = now.toISOString();
  const keepExistingTimer = existingRow && existingRow.status === "pending" && existingRow.reply_after;
  const receivedAt = keepExistingTimer && existingRow.received_at ? existingRow.received_at : nowIso;
  const replyAfter = keepExistingTimer
    ? existingRow.reply_after
    : new Date(now.getTime() + Math.max(0, Number(delayMinutes)) * 60 * 1000).toISOString();

  const row = {
    phone,
    sender_name: senderName || existingRow?.sender_name || null,
    last_message: String(message || "").slice(-600),
    last_inbox_id: inboxId ? String(inboxId) : existingRow?.last_inbox_id || null,
    matched_intent: intent || null,
    reply_text: replyText,
    received_at: receivedAt,
    reply_after: replyAfter,
    status: "pending",
    sent_at: null,
    cancelled_at: null,
    error_message: null,
    updated_at: nowIso,
  };

  const res = await fetchImpl(`${supabaseUrl}/rest/v1/wa_pending_replies?on_conflict=phone`, {
    method: "POST",
    headers: queueHeaders(serviceKey, {
      Prefer: "resolution=merge-duplicates,return=representation",
    }),
    body: JSON.stringify(row),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase upsert queue error (${res.status}): ${errText}`);
  }
  const rows = await res.json().catch(() => [row]);
  return Array.isArray(rows) ? rows[0] : rows;
}

async function cancelPendingReply({
  supabaseUrl,
  serviceKey,
  phone,
  now = new Date(),
  fetchImpl = fetch,
}) {
  if (!phone) return { cancelled: false };
  const nowIso = now.toISOString();
  const res = await fetchImpl(
    `${supabaseUrl}/rest/v1/wa_pending_replies?phone=eq.${encodeURIComponent(phone)}&status=eq.pending`,
    {
      method: "PATCH",
      headers: queueHeaders(serviceKey, { Prefer: "return=representation" }),
      body: JSON.stringify({
        status: "cancelled_admin",
        cancelled_at: nowIso,
        updated_at: nowIso,
      }),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase cancel queue error (${res.status}): ${errText}`);
  }
  const rows = await res.json().catch(() => []);
  return { cancelled: Array.isArray(rows) && rows.length > 0, count: Array.isArray(rows) ? rows.length : 0 };
}

async function listDuePendingReplies({
  supabaseUrl,
  serviceKey,
  now = new Date(),
  limit = 20,
  fetchImpl = fetch,
}) {
  const nowIso = now.toISOString();
  const endpoint =
    `${supabaseUrl}/rest/v1/wa_pending_replies` +
    `?status=eq.pending&reply_after=lte.${encodeURIComponent(nowIso)}` +
    `&order=reply_after.asc&limit=${Number(limit) || 20}`;
  const res = await fetchImpl(endpoint, { headers: queueHeaders(serviceKey) });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase list due error (${res.status}): ${errText}`);
  }
  const rows = await res.json();
  return Array.isArray(rows) ? rows : [];
}

async function claimPendingReply({
  supabaseUrl,
  serviceKey,
  phone,
  now = new Date(),
  fetchImpl = fetch,
}) {
  const nowIso = now.toISOString();
  const res = await fetchImpl(
    `${supabaseUrl}/rest/v1/wa_pending_replies?phone=eq.${encodeURIComponent(phone)}&status=eq.pending`,
    {
      method: "PATCH",
      headers: queueHeaders(serviceKey, { Prefer: "return=representation" }),
      body: JSON.stringify({
        status: "sending",
        updated_at: nowIso,
      }),
    }
  );
  if (!res.ok) return false;
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length > 0;
}

async function markPendingReplyResult({
  supabaseUrl,
  serviceKey,
  phone,
  status,
  replyText,
  intent,
  errorMessage = null,
  now = new Date(),
  fetchImpl = fetch,
}) {
  const nowIso = now.toISOString();
  const patch = {
    status,
    updated_at: nowIso,
    error_message: errorMessage,
  };
  if (replyText) patch.reply_text = replyText;
  if (intent) patch.matched_intent = intent;
  if (status === "sent") patch.sent_at = nowIso;

  const res = await fetchImpl(
    `${supabaseUrl}/rest/v1/wa_pending_replies?phone=eq.${encodeURIComponent(phone)}`,
    {
      method: "PATCH",
      headers: queueHeaders(serviceKey),
      body: JSON.stringify(patch),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase mark result error (${res.status}): ${errText}`);
  }
}

module.exports = {
  SITE_URL,
  CATALOG_URL,
  STATUS_BASE_URL,
  SUPPORT_HOURS,
  ORDER_PROCESSING_ESTIMATE,
  DEFAULT_DELAY_MINUTES,
  ORDER_STATUS_LABELS,
  normalizeDigits,
  formatIdr,
  extractOrderCode,
  isGroupMessage,
  detectOutgoingAdminMessage,
  getSupabaseReadConfig,
  getSupabaseQueueConfig,
  fetchActiveCatalog,
  fetchOrderPublic,
  findMentionedProducts,
  buildSmartReply,
  sendFonnteMessage,
  getPendingReply,
  isLikelyBotEcho,
  upsertPendingReply,
  cancelPendingReply,
  listDuePendingReplies,
  claimPendingReply,
  markPendingReplyResult,
};
