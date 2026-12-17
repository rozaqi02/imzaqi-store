const {
  DEFAULT_DELAY_MINUTES,
  normalizeDigits,
  extractOrderCode,
  isGroupMessage,
  detectOutgoingAdminMessage,
  getSupabaseQueueConfig,
  buildSmartReply,
  sendFonnteMessage,
  getPendingReply,
  isLikelyBotEcho,
  upsertPendingReply,
  cancelPendingReply,
} = require("./lib/wa-bot-engine");

const LEGACY_IMMEDIATE_INTENTS = new Set([
  "payment_confirmation",
  "order_status",
  "warranty_claim",
]);

function parseDelayMinutes(rawValue) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
    return DEFAULT_DELAY_MINUTES;
  }
  const n = Number(rawValue);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_DELAY_MINUTES;
  return n;
}

/**
 * Helper kompatibilitas untuk unit test sinkron/asinkron.
 */
async function buildAutoReply(payload, options = {}) {
  const result = await buildSmartReply(payload, options);
  return result ? result.text : null;
}

exports.extractOrderCode = extractOrderCode;
exports.isGroupMessage = isGroupMessage;
exports.detectOutgoingAdminMessage = detectOutgoingAdminMessage;
exports.buildSmartReply = buildSmartReply;
exports.buildAutoReply = buildAutoReply;

exports.handler = async (event, _context, deps = {}) => {
  if (event?.httpMethod === "GET") {
    const delayMinutes = parseDelayMinutes(process.env.WA_REPLY_DELAY_MINUTES);
    const queueCfg = getSupabaseQueueConfig(process.env);
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ok: true,
        service: "fonnte-autoreply",
        delayMinutes,
        queueReady: Boolean(queueCfg.url && queueCfg.serviceKey),
      }),
    };
  }

  if (event?.httpMethod && event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method Not Allowed" }) };
  }

  let payload;
  try {
    payload = typeof event?.body === "string" ? JSON.parse(event.body || "{}") : (event?.body || {});
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: "Invalid JSON payload" }) };
  }

  const fetchImpl = deps.fetchImpl || fetch;
  const now = deps.now || new Date();
  const queueCfg = getSupabaseQueueConfig(process.env);
  const hasQueue = Boolean(queueCfg.url && queueCfg.serviceKey);

  // Log metadata aman (tanpa token/isi pesan sensitif) untuk verifikasi Quick Reply Fonnte di Netlify Logs
  if (deps.enableLog !== false) {
    console.log(
      "[fonnte-autoreply] webhook",
      JSON.stringify({
        keys: Object.keys(payload || {}),
        isGroup: isGroupMessage(payload),
        hasSender: Boolean(payload?.sender),
        hasDevice: Boolean(payload?.device),
        hasTarget: Boolean(payload?.target || payload?.receiver || payload?.recipient || payload?.to),
        fromMe: payload?.fromMe ?? payload?.from_me ?? payload?.me ?? null,
      })
    );
  }

  if (isGroupMessage(payload)) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skipped: true, reason: "group_message" }),
    };
  }

  // 1. Jika webhook berasal dari pesan keluar admin sendiri (Quick Reply: On),
  //    batalkan timer 30 menit untuk customer tersebut dan JANGAN balas (cegah loop).
  const outgoing = detectOutgoingAdminMessage(payload);
  if (outgoing.isOutgoing) {
    let cancelled = false;
    if (hasQueue && outgoing.customerPhone) {
      try {
        const cancelRes = await cancelPendingReply({
          supabaseUrl: queueCfg.url,
          serviceKey: queueCfg.serviceKey,
          phone: outgoing.customerPhone,
          now,
          fetchImpl,
        });
        cancelled = cancelRes.cancelled;
      } catch (err) {
        console.error("[fonnte-autoreply] cancelPendingReply error:", err?.message || err);
      }
    }
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        skipped: true,
        reason: "admin_outgoing_message",
        customerPhone: outgoing.customerPhone || null,
        cancelled,
      }),
    };
  }

  const sender = normalizeDigits(payload?.sender);
  const device = normalizeDigits(payload?.device);
  if (!sender || (device && sender === device)) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skipped: true, reason: "invalid_or_self_sender" }),
    };
  }

  const rawMessage = String(payload?.message || payload?.text || "").trim();
  if (!rawMessage) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skipped: true, reason: "empty_message" }),
    };
  }

  const delayMinutes = parseDelayMinutes(process.env.WA_REPLY_DELAY_MINUTES);

  // 2. Mode antrean 30 menit (default, jika SUPABASE_SERVICE_ROLE_KEY tersedia)
  if (delayMinutes > 0 && hasQueue) {
    try {
      const existingRow = await getPendingReply({
        supabaseUrl: queueCfg.url,
        serviceKey: queueCfg.serviceKey,
        phone: sender,
        fetchImpl,
      });

      if (isLikelyBotEcho(existingRow, rawMessage, now.getTime())) {
        return {
          statusCode: 200,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ skipped: true, reason: "bot_echo_guard" }),
        };
      }

      const combinedMessage =
        existingRow && existingRow.status === "pending" && existingRow.last_message
          ? `${existingRow.last_message}\n${rawMessage}`.slice(-600)
          : rawMessage;

      const smartReply = await buildSmartReply(
        {
          ...payload,
          message: combinedMessage,
        },
        {
          fetchImpl,
          catalogLookup: deps.catalogLookup,
          orderLookup: deps.orderLookup,
        }
      );

      if (!smartReply?.text) {
        return {
          statusCode: 200,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ skipped: true, reason: "no_reply_generated" }),
        };
      }

      const saved = await upsertPendingReply({
        supabaseUrl: queueCfg.url,
        serviceKey: queueCfg.serviceKey,
        phone: sender,
        senderName: String(payload?.name || "").trim() || null,
        message: combinedMessage,
        inboxId: payload?.inboxid || null,
        intent: smartReply.intent,
        replyText: smartReply.text,
        delayMinutes,
        now,
        existingRow,
        fetchImpl,
      });

      return {
        statusCode: 200,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ok: true,
          queued: true,
          phone: sender,
          intent: smartReply.intent,
          replyAfter: saved?.reply_after || null,
        }),
      };
    } catch (err) {
      return {
        statusCode: 502,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          error: err?.message || "Gagal menyimpan antrean balasan 30 menit",
        }),
      };
    }
  }

  // 3. Mode langsung balas (jika WA_REPLY_DELAY_MINUTES=0, atau fallback aman jika queue belum dikonfigurasi)
  const smartReply = await buildSmartReply(payload, {
    fetchImpl,
    catalogLookup: deps.catalogLookup,
    orderLookup: deps.orderLookup,
  });

  if (!smartReply?.text) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skipped: true, reason: "no_reply_generated" }),
    };
  }

  // Jika user menginginkan jeda 30 menit tapi SUPABASE_SERVICE_ROLE_KEY belum dipasang,
  // hanya balas langsung intent penting (order/bayar/garansi) agar tidak spam chat umum.
  if (delayMinutes > 0 && !hasQueue && !LEGACY_IMMEDIATE_INTENTS.has(smartReply.intent)) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        skipped: true,
        reason: "queue_not_configured",
        intent: smartReply.intent,
        hint: "Tambahkan SUPABASE_SERVICE_ROLE_KEY di Netlify untuk mengaktifkan antrean 30 menit.",
      }),
    };
  }

  const token = String(process.env.WA_API_TOKEN || "").trim();
  if (!token) {
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "WA_API_TOKEN belum diatur di environment variables." }),
    };
  }

  try {
    await sendFonnteMessage({
      target: sender,
      message: smartReply.text,
      inboxid: payload?.inboxid,
      token,
      fetchImpl,
    });

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ok: true,
        queued: false,
        repliedTo: sender,
        intent: smartReply.intent,
      }),
    };
  } catch (err) {
    return {
      statusCode: 502,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: err?.message || "Gagal mengirim balasan otomatis" }),
    };
  }
};
