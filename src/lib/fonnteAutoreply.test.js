import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fonnteAutoreply from "../../netlify/functions/fonnte-autoreply.js";

const { handler, buildAutoReply, extractOrderCode, isGroupMessage } = fonnteAutoreply;

describe("fonnte-autoreply function", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      WA_API_TOKEN: "test-fonnte-token",
    };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("extracts IMZ order code from customer payment message", () => {
    expect(
      extractOrderCode("Halo Admin Imzaqi Store, saya sudah bayar.\n\nID Order: IMZ-32DGTV49")
    ).toBe("IMZ-32DGTV49");
  });

  it("ignores group messages and unrelated personal chats", async () => {
    expect(isGroupMessage({ sender: "120363419908579483@g.us" })).toBe(true);
    expect(isGroupMessage({ sender: "6281234", member: "628999" })).toBe(true);

    const fetchMock = vi.fn();

    const groupRes = await handler(
      {
        httpMethod: "POST",
        body: JSON.stringify({
          device: "6283136049987",
          sender: "120363419908579483@g.us",
          member: "6282245964007",
          message: "Halo Admin Imzaqi Store, saya sudah bayar.",
        }),
      },
      {},
      { fetchImpl: fetchMock }
    );
    expect(groupRes.statusCode).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();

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
      { fetchImpl: fetchMock }
    );
    expect(casualRes.statusCode).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("auto-replies to Imzaqi Store payment confirmation with order code and status link", async () => {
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
      { fetchImpl: fetchMock }
    );

    expect(res.statusCode).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.fonnte.com/send");
    expect(init.headers.Authorization).toBe("test-fonnte-token");
    const sent = JSON.parse(init.body);
    expect(sent.target).toBe("6282245964007");
    expect(sent.message).toContain("Halo kak Abror!");
    expect(sent.message).toContain("IMZ-32DGTV49");
    expect(sent.message).toContain("https://imzaqi.store/status?order=IMZ-32DGTV49");
  });

  it("matches proof upload, order check, and warranty claim messages", () => {
    expect(
      buildAutoReply({
        message: "Halo Admin Imzaqi Store, saya ingin mengirimkan bukti pembayaran: IMZ-ABC123",
      })
    ).toContain("IMZ-ABC123");

    expect(
      buildAutoReply({
        message: "Halo admin, saya ingin cek order. ID Order: IMZ-XYZ999",
      })
    ).toContain("cek status pesanan *IMZ-XYZ999*");

    expect(
      buildAutoReply({
        message: "Halo Admin Imzaqi Store, saya ingin klaim garansi / kendala akun: IMZ-GAR1",
      })
    ).toContain("kendala/garansi untuk pesanan *IMZ-GAR1*");
  });
});
