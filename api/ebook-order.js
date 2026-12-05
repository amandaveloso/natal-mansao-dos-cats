import {
  SUPABASE_URL,
  SUPABASE_SECRET_KEY,
  SITE_URL,
  sanitizeText,
  isValidEmail,
  supabaseFetch,
  createSignedReceiptUrl,
  signEbookApprovalToken,
  sendAdminEbookAlertEmail
} from "./_mailer.js";

async function insertEbookOrder(row) {
  const res = await supabaseFetch(`${SUPABASE_URL}/rest/v1/ebook_orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(row)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error("Supabase ebook_orders insert error:", res.status, errText);
    const err = new Error("DB_INSERT_FAILED");
    err.status = res.status;
    err.details = errText;
    throw err;
  }

  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

export async function POST(request) {
  try {
    if (!SUPABASE_SECRET_KEY) {
      console.error("Missing SUPABASE_SECRET_KEY");
      return Response.json(
        { ok: false, message: "Configuração do servidor pendente." },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return Response.json({ ok: false, message: "Requisição inválida." }, { status: 400 });
    }

    const buyerName = sanitizeText(body.buyerName, 80);
    const buyerEmail = typeof body.buyerEmail === "string" ? body.buyerEmail.trim().toLowerCase() : "";
    const amount = Number(body.amount);
    const receiptPath = typeof body.receiptPath === "string" ? body.receiptPath.trim() : "";

    if (!buyerName || buyerName.length < 2) {
      return Response.json({ ok: false, message: "Informe o seu nome completo." }, { status: 400 });
    }
    if (!isValidEmail(buyerEmail)) {
      return Response.json({ ok: false, message: "Informe um e-mail válido para envio do PDF." }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount < 15 || amount > 50000) {
      return Response.json({ ok: false, message: "Valor mínimo do e-book é R$ 15,00." }, { status: 400 });
    }
    if (!/^ebook\/\d+_[a-f0-9]+\.(jpg|jpeg|png|webp|heic|heif|pdf)$/i.test(receiptPath)) {
      return Response.json({ ok: false, message: "Anexe um comprovante válido do Pix." }, { status: 400 });
    }

    const inserted = await insertEbookOrder({
      buyer_name: buyerName,
      buyer_email: buyerEmail,
      amount,
      receipt_path: receiptPath,
      status: "pendente",
      notes: "Aguardando conferência do Pix e envio do PDF."
    });

    const orderId = inserted?.id || null;
    let emailAlertSent = false;
    let alertNote = "";

    try {
      const receiptSignedUrl = await createSignedReceiptUrl(receiptPath, 604800);
      const approveUrl = orderId
        ? `${SITE_URL}/api/approve-ebook?id=${encodeURIComponent(orderId)}&token=${encodeURIComponent(signEbookApprovalToken(orderId, buyerEmail))}`
        : null;

      const mailRes = await sendAdminEbookAlertEmail({
        id: orderId || "?",
        buyerName,
        buyerEmail,
        amount,
        receiptPath,
        receiptSignedUrl,
        approveUrl
      });

      emailAlertSent = Boolean(mailRes?.sent);
      alertNote = emailAlertSent
        ? `Alerta enviado por e-mail (Pedido #${orderId || "?"}).`
        : `Alerta não enviado (${mailRes?.reason || "sem config de e-mail"}).`;
    } catch (mailErr) {
      console.error("Failed to send admin ebook alert:", mailErr);
      alertNote = `Erro SMTP ao enviar alerta: ${sanitizeText(mailErr?.code || mailErr?.message || "desconhecido", 120)}`;
    }

    if (orderId && alertNote) {
      await supabaseFetch(`${SUPABASE_URL}/rest/v1/ebook_orders?id=eq.${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ notes: sanitizeText(alertNote, 240) })
      }).catch(() => {});
    }

    return Response.json({
      ok: true,
      orderId,
      emailAlertSent,
      message: `Recebemos seu comprovante! Assim que nossa equipe confirmar o Pix rapidinho, o e-book completo em PDF será enviado para ${buyerEmail}! 💌🐾`
    });
  } catch (err) {
    console.error("ebook-order POST error:", err);
    return Response.json(
      {
        ok: false,
        debugCode: err.status ? `DB_${err.status}` : "SERVER_ERR",
        message: "Não foi possível registrar seu pedido agora. Tente novamente em instantes."
      },
      { status: 500 }
    );
  }
}
