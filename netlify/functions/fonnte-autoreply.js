const STATUS_BASE_URL = "https://imzaqi.store/status";

function extractOrderCode(text) {
  const match = String(text || "").match(/\b(IMZ-[A-Z0-9-]+)\b/i);
  return match ? match[1].toUpperCase() : "";
}

function isGroupMessage(payload) {
  const sender = String(payload?.sender || "").trim();
  const member = String(payload?.member || "").trim();
  return sender.includes("@g.us") || Boolean(member);
}

function buildAutoReply(payload) {
  const rawMessage = String(payload?.message || payload?.text || "").trim();
  if (!rawMessage) return null;

  const lower = rawMessage.toLowerCase();
  const senderName = String(payload?.name || "").trim();
  const greeting = senderName ? `Halo kak ${senderName}!` : "Halo kak!";
  const orderCode = extractOrderCode(rawMessage);
  const statusUrl = orderCode
    ? `${STATUS_BASE_URL}?order=${encodeURIComponent(orderCode)}`
    : STATUS_BASE_URL;

  if (
    lower.includes("saya sudah bayar") ||
    lower.includes("mengirimkan bukti pembayaran")
  ) {
    const orderPart = orderCode ? ` untuk pesanan *${orderCode}*` : "";
    return [
      `${greeting} Terima kasih sudah order di Imzaqi Store.`,
      "",
      `Konfirmasi pembayaranmu${orderPart} sudah masuk. Admin akan segera cek dan proses begitu online ya.`,
      "",
      "Sambil menunggu, kamu bisa pantau progres pesananmu di:",
      statusUrl,
    ].join("\n");
  }

  if (lower.includes("saya ingin cek order")) {
    const orderPart = orderCode ? ` *${orderCode}*` : "";
    return [
      `${greeting} Pesanmu sudah masuk.`,
      "",
      `Admin akan segera cek status pesanan${orderPart} begitu online ya. Kamu juga bisa pantau progresnya langsung di:`,
      statusUrl,
    ].join("\n");
  }

  if (lower.includes("klaim garansi")) {
    const orderPart = orderCode ? ` untuk pesanan *${orderCode}*` : "";
    return [
      `${greeting} Laporan kendala/garansi${orderPart} sudah kami terima.`,
      "",
      "Mohon ditunggu ya, admin akan segera bantu proses begitu online.",
    ].join("\n");
  }

  return null;
}

exports.extractOrderCode = extractOrderCode;
exports.isGroupMessage = isGroupMessage;
exports.buildAutoReply = buildAutoReply;

exports.handler = async (event, _context, deps = {}) => {
  if (event?.httpMethod === "GET") {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true, service: "fonnte-autoreply" }),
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

  if (isGroupMessage(payload)) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skipped: true, reason: "group_message" }),
    };
  }

  const sender = String(payload?.sender || "").replace(/\D/g, "");
  const device = String(payload?.device || "").replace(/\D/g, "");
  if (!sender || (device && sender === device)) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skipped: true, reason: "invalid_or_self_sender" }),
    };
  }

  const replyText = buildAutoReply(payload);
  if (!replyText) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skipped: true, reason: "no_keyword_match" }),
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

  const fetchImpl = deps.fetchImpl || fetch;
  try {
    const bodyPayload = {
      target: sender,
      message: replyText,
    };
    if (payload?.inboxid) {
      bodyPayload.inboxid = String(payload.inboxid);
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

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true, repliedTo: sender }),
    };
  } catch (err) {
    return {
      statusCode: 502,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: err?.message || "Gagal mengirim balasan otomatis" }),
    };
  }
};
