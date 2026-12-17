import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fonnteAutoreply from "../../netlify/functions/fonnte-autoreply.js";
import fonnteDelayedReply from "../../netlify/functions/fonnte-delayed-reply.js";

const {
  handler,
  buildSmartReply,
  buildAutoReply,
  extractOrderCode,
  isGroupMessage,
  detectOutgoingAdminMessage,
} = fonnteAutoreply;

const SAMPLE_CATALOG = [
  {
    id: "prod-netflix",
    slug: "netflix-premium",
    name: "Netflix Premium",
    category: "streaming",
    variants: [
      {
        id: "v1",
        name: "1P1U Anti Limit",
        duration_label: "1 Bulan",
        price_idr: 32000,
        stock: 8,
        is_active: true,
      },
      {
        id: "v2",
        name: "Private 1 Bulan",
        duration_label: "1 Bulan",
        price_idr: 135000,
        stock: 0,
        is_active: true,
      },
    ],
  },
  {
    id: "prod-canva",
    slug: "canva-pro",
    name: "Canva Pro",
    category: "design",
    variants: [
      {
        id: "v3",
        name: "Invite Email",
        duration_label: "1 Bulan",
        price_idr: 10000,
        stock: 15,
        is_active: true,
      },
    ],
  },
];

describe("fonnte smart if/else bot & 30-minute delayed queue", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      WA_API_TOKEN: "test-fonnte-token",
      VITE_SUPABASE_URL: "https://demo.supabase.co",
      VITE_SUPABASE_ANON_KEY: "anon-key",
    };
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.WA_REPLY_DELAY_MINUTES;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("extracts IMZ order code and detects group & outgoing admin payloads", () => {
    expect(
      extractOrderCode("Halo Admin Imzaqi Store, saya sudah bayar.\n\nID Order: IMZ-32DGTV49")
    ).toBe("IMZ-32DGTV49");

    expect(isGroupMessage({ sender: "120363419908579483@g.us" })).toBe(true);
    expect(isGroupMessage({ sender: "6281234", member: "628999" })).toBe(true);
    expect(isGroupMessage({ sender: "6281234" })).toBe(false);

    expect(
      detectOutgoingAdminMessage({
        device: "6283136049987",
        sender: "6282245964007",
        fromMe: true,
      })
    ).toEqual({ isOutgoing: true, customerPhone: "6282245964007" });

    expect(
      detectOutgoingAdminMessage({
        device: "6283136049987",
        sender: "6283136049987",
        target: "6282245964007",
      })
    ).toEqual({ isOutgoing: true, customerPhone: "6282245964007" });

    expect(
      detectOutgoingAdminMessage({
        device: "6283136049987",
        sender: "6282245964007",
      })
    ).toEqual({ isOutgoing: false, customerPhone: "" });
  });

  it("matches smart if/else intents with live product catalog and order lookup", async () => {
    const productRes = await buildSmartReply(
      { name: "Budi", message: "min netflix berapa ya ready ga?" },
      { catalogLookup: async () => SAMPLE_CATALOG }
    );
    expect(productRes.intent).toBe("product_inquiry");
    expect(productRes.text).toContain("Halo kak Budi!");
    expect(productRes.text).toContain("*Netflix Premium*");
    expect(productRes.text).toContain("Rp32.000");
    expect(productRes.text).toContain("Stok: 8");
    expect(productRes.text).toContain("Stok habis");
    expect(productRes.text).toContain("https://imzaqi.store/produk/netflix-premium");

    const catalogRes = await buildSmartReply(
      { message: "min minta list harga produk dong" },
      { catalogLookup: async () => SAMPLE_CATALOG }
    );
    expect(catalogRes.intent).toBe("catalog_inquiry");
    expect(catalogRes.text).toContain("*Netflix Premium* — mulai Rp32.000 (Ready)");
    expect(catalogRes.text).toContain("*Canva Pro* — mulai Rp10.000 (Ready)");

    const orderStatusRes = await buildSmartReply(
      { name: "Siti", message: "cek pesanan IMZ-XYZ999 dong min" },
      {
        orderLookup: async (code) => ({
          order_code: code,
          status: "processing",
          total_idr: 32000,
          admin_note: "Lagi disiapkan akunnya ya kak",
        }),
      }
    );
    expect(orderStatusRes.intent).toBe("order_status");
    expect(orderStatusRes.text).toContain("IMZ-XYZ999");
    expect(orderStatusRes.text).toContain("Sedang Diproses Admin");
    expect(orderStatusRes.text).toContain("Lagi disiapkan akunnya ya kak");

    const warrantyRes = await buildSmartReply({
      message: "min akun netflix aku kena limit gabisa login, klaim garansi IMZ-GAR1",
    });
    expect(warrantyRes.intent).toBe("warranty_claim");
    expect(warrantyRes.text).toContain("IMZ-GAR1");

    const howToRes = await buildSmartReply({ message: "cara order dan bayar pakai qris gimana?" });
    expect(howToRes.intent).toBe("how_to_order");
    expect(howToRes.text).toContain("QRIS");

    const promoRes = await buildSmartReply({ message: "ada kode promo atau diskon ga min?" });
    expect(promoRes.intent).toBe("promo_inquiry");
    expect(promoRes.text).toContain("flash sale");

    const hoursRes = await buildSmartReply({ message: "min masih buka gak? buka jam berapa?" });
    expect(hoursRes.intent).toBe("hours_inquiry");
    expect(hoursRes.text).toContain("08.00–22.00 WIB");

    const greetRes = await buildSmartReply({ message: "halo min" });
    expect(greetRes.intent).toBe("greeting");
    expect(greetRes.text).toContain("Ketik *nama produk*");

    const fallbackRes = await buildSmartReply({ message: "kak mau tanya soal kerjasama kampus" });
    expect(fallbackRes.intent).toBe("fallback_unanswered");
    expect(fallbackRes.text).toContain("Mohon maaf menunggu lama");

    const legacyText = await buildAutoReply({
      message: "Halo Admin Imzaqi Store, saya ingin mengirimkan bukti pembayaran: IMZ-ABC123",
    });
    expect(legacyText).toContain("IMZ-ABC123");
  });

  it("queues incoming customer chat for 30 minutes and keeps original timer on follow-up message", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
    const t0 = new Date("2026-12-17T06:00:00.000Z");
    const t1 = new Date("2026-12-17T06:05:00.000Z");
    let storedRow = null;

    const fetchMock = vi.fn(async (url, init = {}) => {
      if (url.includes("/rest/v1/wa_pending_replies?phone=eq.")) {
        return {
          ok: true,
          json: async () => (storedRow ? [storedRow] : []),
        };
      }
      if (url.includes("/rest/v1/wa_pending_replies?on_conflict=phone")) {
        storedRow = JSON.parse(init.body);
        return {
          ok: true,
          json: async () => [storedRow],
        };
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    // Pesan pertama: "halo min" -> masuk antrean 30 menit, BELUM kirim ke Fonnte
    const res1 = await handler(
      {
        httpMethod: "POST",
        body: JSON.stringify({
          device: "6283136049987",
          sender: "6282245964007",
          name: "Abror",
          message: "halo min",
          inboxid: "101",
        }),
      },
      {},
      { fetchImpl: fetchMock, now: t0, catalogLookup: async () => SAMPLE_CATALOG, enableLog: false }
    );
    const body1 = JSON.parse(res1.body);
    expect(res1.statusCode).toBe(200);
    expect(body1.queued).toBe(true);
    expect(body1.intent).toBe("greeting");
    expect(body1.replyAfter).toBe("2026-12-17T06:30:00.000Z");
    expect(fetchMock.mock.calls.some(([u]) => u.includes("api.fonnte.com"))).toBe(false);

    // Pesan kedua 5 menit kemudian: "canva ready ga?" -> gabungkan pesan, intent naik jadi product_inquiry, timer TETAP 06:30!
    const res2 = await handler(
      {
        httpMethod: "POST",
        body: JSON.stringify({
          device: "6283136049987",
          sender: "6282245964007",
          name: "Abror",
          message: "canva ready ga?",
          inboxid: "102",
        }),
      },
      {},
      { fetchImpl: fetchMock, now: t1, catalogLookup: async () => SAMPLE_CATALOG, enableLog: false }
    );
    const body2 = JSON.parse(res2.body);
    expect(res2.statusCode).toBe(200);
    expect(body2.queued).toBe(true);
    expect(body2.intent).toBe("product_inquiry");
    expect(body2.replyAfter).toBe("2026-12-17T06:30:00.000Z");
    expect(storedRow.last_message).toBe("halo min\ncanva ready ga?");
    expect(storedRow.reply_text).toContain("*Canva Pro*");
  });

  it("cancels pending 30-minute timer when admin replies manually (Quick Reply outgoing webhook)", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
    let patchBody = null;

    const fetchMock = vi.fn(async (url, init = {}) => {
      if (url.includes("/rest/v1/wa_pending_replies?phone=eq.6282245964007&status=eq.pending")) {
        patchBody = JSON.parse(init.body);
        return {
          ok: true,
          json: async () => [{ phone: "6282245964007", status: "cancelled_admin" }],
        };
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const res = await handler(
      {
        httpMethod: "POST",
        body: JSON.stringify({
          device: "6283136049987",
          sender: "6282245964007",
          fromMe: true,
          message: "Halo kak, ready kok Canva Pro-nya!",
        }),
      },
      {},
      { fetchImpl: fetchMock, now: new Date("2026-12-17T06:10:00.000Z"), enableLog: false }
    );

    const body = JSON.parse(res.body);
    expect(res.statusCode).toBe(200);
    expect(body.skipped).toBe(true);
    expect(body.reason).toBe("admin_outgoing_message");
    expect(body.cancelled).toBe(true);
    expect(patchBody.status).toBe("cancelled_admin");
    expect(fetchMock.mock.calls.some(([u]) => u.includes("api.fonnte.com"))).toBe(false);
  });

  it("sends overdue pending replies via scheduled cron fonnte-delayed-reply", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
    const now = new Date("2026-12-17T06:31:00.000Z");
    const sentMessages = [];
    const statusUpdates = [];

    const fetchMock = vi.fn(async (url, init = {}) => {
      if (url.includes("/rest/v1/wa_pending_replies?status=eq.pending&reply_after=lte.")) {
        return {
          ok: true,
          json: async () => [
            {
              phone: "6282245964007",
              sender_name: "Abror",
              last_message: "netflix berapa kak?",
              last_inbox_id: "777",
              matched_intent: "product_inquiry",
              reply_text: "cached reply",
              status: "pending",
              reply_after: "2026-12-17T06:30:00.000Z",
            },
          ],
        };
      }
      if (url.includes("/rest/v1/wa_pending_replies?phone=eq.6282245964007&status=eq.pending")) {
        return {
          ok: true,
          json: async () => [{ phone: "6282245964007", status: "sending" }],
        };
      }
      if (url === "https://api.fonnte.com/send") {
        sentMessages.push(JSON.parse(init.body));
        return { ok: true, json: async () => ({ status: true }) };
      }
      if (url.includes("/rest/v1/wa_pending_replies?phone=eq.6282245964007")) {
        statusUpdates.push(JSON.parse(init.body));
        return { ok: true, json: async () => ({}) };
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const res = await fonnteDelayedReply.handler(
      {},
      {},
      { fetchImpl: fetchMock, now, catalogLookup: async () => SAMPLE_CATALOG }
    );
    const body = JSON.parse(res.body);

    expect(res.statusCode).toBe(200);
    expect(body.processed).toBe(1);
    expect(body.results[0]).toEqual({
      phone: "6282245964007",
      status: "sent",
      intent: "product_inquiry",
    });
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0].target).toBe("6282245964007");
    expect(sentMessages[0].inboxid).toBe("777");
    expect(sentMessages[0].message).toContain("*Netflix Premium*");
    expect(statusUpdates[0].status).toBe("sent");
    expect(statusUpdates[0].sent_at).toBe("2026-12-17T06:31:00.000Z");
  });

  it("keeps backward-compatible immediate reply for payment confirmation when queue env is missing", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: true }),
    });

    const res = await handler(
      {
        httpMethod: "POST",
        body: JSON.stringify({
          device: "6283136049987",
          sender: "6282245964007",
          name: "Abror",
          message:
            "Halo Admin Imzaqi Store, saya sudah bayar.\n\nID Order: IMZ-32DGTV49\nTotal: Rp6.000",
          inboxid: "998877",
        }),
      },
      {},
      { fetchImpl: fetchMock, orderLookup: async () => null, enableLog: false }
    );

    expect(res.statusCode).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent.target).toBe("6282245964007");
    expect(sent.message).toContain("IMZ-32DGTV49");

    // Chat umum tetap di-skip (tidak spam) kalau queue belum dikonfigurasi
    const casualRes = await handler(
      {
        httpMethod: "POST",
        body: JSON.stringify({
          device: "6283136049987",
          sender: "6282245964007",
          name: "Teman",
          message: "Lagi dimana bro?",
        }),
      },
      {},
      { fetchImpl: fetchMock, enableLog: false }
    );
    expect(JSON.parse(casualRes.body).reason).toBe("queue_not_configured");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
