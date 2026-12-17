const {
  getSupabaseQueueConfig,
  buildSmartReply,
  sendFonnteMessage,
  listDuePendingReplies,
  claimPendingReply,
  markPendingReplyResult,
} = require("./lib/wa-bot-engine");

/**
 * Scheduled Netlify Function (diatur tiap 5 menit di netlify.toml).
 * Mengecek tabel public.wa_pending_replies untuk chat yang belum dibalas admin
 * selama >= 30 menit (reply_after <= now), lalu mengirim balasan pintar via Fonnte.
 */
exports.handler = async (_event, _context, deps = {}) => {
  const fetchImpl = deps.fetchImpl || fetch;
  const now = deps.now || new Date();
  const queueCfg = getSupabaseQueueConfig(process.env);
  const token = String(process.env.WA_API_TOKEN || "").trim();

  if (!queueCfg.url || !queueCfg.serviceKey) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ok: true,
        skipped: true,
        reason: "missing_supabase_service_role_key",
      }),
    };
  }

  if (!token) {
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "WA_API_TOKEN belum diatur di environment variables." }),
    };
  }

  let dueRows;
  try {
    dueRows = await listDuePendingReplies({
      supabaseUrl: queueCfg.url,
      serviceKey: queueCfg.serviceKey,
      now,
      limit: 20,
      fetchImpl,
    });
  } catch (err) {
    return {
      statusCode: 502,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: err?.message || "Gagal membaca antrean wa_pending_replies" }),
    };
  }

  const results = [];

  for (const row of dueRows) {
    const claimed = await claimPendingReply({
      supabaseUrl: queueCfg.url,
      serviceKey: queueCfg.serviceKey,
      phone: row.phone,
      now,
      fetchImpl,
    });
    if (!claimed) continue;

    let finalReplyText = row.reply_text;
    let finalIntent = row.matched_intent;

    // Refresh balasan agar stok, harga, dan status order selalu paling baru saat dikirim
    try {
      const fresh = await buildSmartReply(
        {
          sender: row.phone,
          name: row.sender_name || "",
          message: row.last_message || "",
        },
        {
          fetchImpl,
          catalogLookup: deps.catalogLookup,
          orderLookup: deps.orderLookup,
        }
      );
      if (fresh?.text) {
        finalReplyText = fresh.text;
        finalIntent = fresh.intent;
      }
    } catch {
      // Gunakan reply_text yang sudah disimpan saat pesan masuk
    }

    try {
      await sendFonnteMessage({
        target: row.phone,
        message: finalReplyText,
        inboxid: row.last_inbox_id || undefined,
        token,
        fetchImpl,
      });

      await markPendingReplyResult({
        supabaseUrl: queueCfg.url,
        serviceKey: queueCfg.serviceKey,
        phone: row.phone,
        status: "sent",
        replyText: finalReplyText,
        intent: finalIntent,
        now,
        fetchImpl,
      });

      results.push({ phone: row.phone, status: "sent", intent: finalIntent });
    } catch (err) {
      const errMsg = err?.message || "Gagal mengirim balasan via Fonnte";
      try {
        await markPendingReplyResult({
          supabaseUrl: queueCfg.url,
          serviceKey: queueCfg.serviceKey,
          phone: row.phone,
          status: "failed",
          errorMessage: errMsg,
          now,
          fetchImpl,
        });
      } catch {}
      results.push({ phone: row.phone, status: "failed", error: errMsg });
    }
  }

  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ok: true,
      processed: results.length,
      results,
    }),
  };
};
