import crypto from "node:crypto";
import {
  SUPABASE_URL,
  SUPABASE_SECRET_KEY,
  SITE_URL,
  sanitizeText,
  isValidEmail,
  supabaseFetch,
  createSignedReceiptUrl,
  signApprovalToken,
  sendAdminNamingAlertEmail,
  verifyMailerConnection
} from "./_mailer.js";

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

// Diagnóstico seguro (sem expor nenhum segredo nem dado pessoal)
export async function GET() {
  const keyType = !SUPABASE_SECRET_KEY
    ? "missing"
    : SUPABASE_SECRET_KEY.startsWith("sb_secret_")
      ? "sb_secret"
      : SUPABASE_SECRET_KEY.startsWith("sb_publishable_")
        ? "sb_publishable_WRONG_KEY"
        : SUPABASE_SECRET_KEY.startsWith("eyJ")
          ? "jwt"
          : "unknown";

  let supabaseAdminReadOk = false;
  let supabaseReadStatus = 0;
  let supabaseReadError = null;
  if (SUPABASE_SECRET_KEY) {
    try {
      const res = await supabaseFetch(`${SUPABASE_URL}/rest/v1/sponsors?select=id,sponsor_email&limit=1`);
      supabaseReadStatus = res.status;
      supabaseAdminReadOk = res.ok;
      if (!res.ok) {
        supabaseReadError = sanitizeText(await res.text().catch(() => ""), 160);
      }
    } catch (e) {
      supabaseReadError = sanitizeText(e.message, 120);
    }
  }

  const mailCheck = await verifyMailerConnection();

  return Response.json({
    ok: supabaseAdminReadOk && mailCheck.smtpOk,
    supabaseKeyType: keyType,
    supabaseAdminReadOk,
    supabaseReadStatus,
    supabaseReadError,
    mail: mailCheck
  });
}

async function findApprovedCatName(catKey) {
  const url = `${SUPABASE_URL}/rest/v1/sponsors?cat_key=eq.${encodeURIComponent(catKey)}&status=eq.aprovado&chosen_name=not.is.null&select=id,chosen_name,sponsor_name&limit=1`;
  const res = await supabaseFetch(url);
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function insertSponsorRow(row, wantId = false) {
  const res = await supabaseFetch(`${SUPABASE_URL}/rest/v1/sponsors`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: wantId ? "return=representation" : "return=minimal"
    },
    body: JSON.stringify(row)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error("Supabase insert error:", res.status, errText);
    const err = new Error("DB_INSERT_FAILED");
    err.status = res.status;
    err.details = errText;
    throw err;
  }

  if (wantId) {
    const rows = await res.json().catch(() => []);
    return Array.isArray(rows) && rows[0] ? rows[0] : { ok: true };
  }
  return { ok: true };
}

async function findRowIdByReceiptPath(receiptPath) {
  const url = `${SUPABASE_URL}/rest/v1/sponsors?receipt_path=eq.${encodeURIComponent(receiptPath)}&select=id&order=id.desc&limit=1`;
  const res = await supabaseFetch(url);
  if (!res.ok) return null;
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows[0] ? rows[0].id : null;
}

export async function POST(request) {
  try {
    if (!SUPABASE_SECRET_KEY) {
      console.error("Missing SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY");
      return Response.json(
        { ok: false, decision: "not_configured", message: "Configuração do servidor pendente." },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return Response.json({ ok: false, decision: "rejected", message: "Requisição inválida." }, { status: 400 });
    }

    const catKey = sanitizeText(body.catKey, 60).toLowerCase();
    const sponsorName = sanitizeText(body.sponsorName, 80, "Padrinho Noel Anônimo");
    const gift = sanitizeText(body.gift, 80, "Presente de Natal");
    const expectedAmount = Number(body.expectedAmount);
    const receiptPath = typeof body.receiptPath === "string" ? body.receiptPath.trim() : "";
    const isUnnamed = Boolean(body.isUnnamed);
    let chosenName = isUnnamed ? sanitizeText(body.chosenName, 40) : "";
    const rawEmail = typeof body.sponsorEmail === "string" ? body.sponsorEmail.trim().toLowerCase() : "";
    const sponsorEmail = isValidEmail(rawEmail) ? rawEmail : null;

    if (!catKey || catKey.length < 2 || catKey.startsWith("_")) {
      return Response.json({ ok: false, decision: "rejected", message: "Gatinho inválido." }, { status: 400 });
    }
    if (!Number.isFinite(expectedAmount) || expectedAmount < 5 || expectedAmount > 50000) {
      return Response.json({ ok: false, decision: "rejected", message: "Valor de presente inválido." }, { status: 400 });
    }
    if (!/^[a-z0-9-]+\/\d+_[a-f0-9]+\.(jpg|jpeg|png|webp|heic|heif|pdf)$/i.test(receiptPath)) {
      return Response.json({ ok: false, decision: "rejected", message: "Anexe o comprovante do Pix." }, { status: 400 });
    }
    if (chosenName && expectedAmount < 100) {
      chosenName = "";
    }

    // Hash SHA-256 opcional para auditoria interna (nunca trava o doador)
    let receiptHash = null;
    if (typeof body.fileBase64 === "string" && body.fileBase64.length > 0) {
      try {
        const cleanedB64 = body.fileBase64.replace(/^data:[^;]+;base64,/, "").trim();
        const buffer = Buffer.from(cleanedB64, "base64");
        if (buffer.length > 0 && buffer.length <= MAX_RECEIPT_BYTES) {
          receiptHash = crypto.createHash("sha256").update(buffer).digest("hex");
        }
      } catch (_) {}
    }

    // Se for batismo de gatinho sem nome, evitar sobrescrever caso já tenha sido batizado
    let alreadyNamedNote = "";
    if (chosenName) {
      const existingName = await findApprovedCatName(catKey).catch(() => null);
      if (existingName && existingName.chosen_name) {
        alreadyNamedNote = `Gatinho já batizado como ${existingName.chosen_name}.`;
        chosenName = "";
      }
    }

    // Gatinho sem nome COM pedido de batismo -> entra como 'pendente' e dispara alerta por e-mail com aprovação de 1 clique!
    // Todos os demais apadrinhamentos -> entram direto como 'aprovado' e liberam o Certificado na hora!
    const requiresManualNamingApproval = Boolean(isUnnamed && chosenName);
    const status = requiresManualNamingApproval ? "pendente" : "aprovado";

    const row = {
      cat_key: catKey,
      sponsor_name: sponsorName,
      gift,
      amount: expectedAmount,
      receipt_path: receiptPath,
      receipt_hash: receiptHash,
      status,
      ai_verified: false,
      ai_notes: sanitizeText(
        requiresManualNamingApproval
          ? `Aguardando aprovação manual do batismo ("${chosenName}").`
          : `Comprovante anexado no bucket privado. ${alreadyNamedNote}`,
        240
      ),
      chosen_name: chosenName || null
    };
    if (sponsorEmail) {
      row.sponsor_email = sponsorEmail;
    }

    let inserted = null;
    try {
      inserted = await insertSponsorRow(row, requiresManualNamingApproval);
    } catch (err) {
      // Fallback caso coluna sponsor_email ainda não tenha sido criada ou hash repetido
      if (typeof err.details === "string" && err.details.includes("sponsor_email")) {
        delete row.sponsor_email;
        inserted = await insertSponsorRow(row, requiresManualNamingApproval);
      } else if (err.status === 409 || (typeof err.details === "string" && err.details.includes("23505"))) {
        row.receipt_hash = null;
        inserted = await insertSponsorRow(row, requiresManualNamingApproval);
      } else if (requiresManualNamingApproval && (err.status === 401 || err.status === 403)) {
        inserted = await insertSponsorRow(row, false);
      } else {
        throw err;
      }
    }

    if (requiresManualNamingApproval) {
      const rowId = inserted?.id || (await findRowIdByReceiptPath(receiptPath).catch(() => null));
      let emailAlertSent = false;
      let emailStatusNote = "";

      try {
        const receiptSignedUrl = await createSignedReceiptUrl(receiptPath, 604800);
        const approveUrl = rowId
          ? `${SITE_URL}/api/approve-naming?id=${encodeURIComponent(rowId)}&token=${encodeURIComponent(signApprovalToken(rowId, catKey, chosenName))}`
          : null;
        const mailRes = await sendAdminNamingAlertEmail({
          id: rowId || "?",
          catKey,
          sponsorName,
          sponsorEmail,
          gift,
          amount: expectedAmount,
          chosenName,
          receiptPath,
          receiptSignedUrl,
          approveUrl
        });
        emailAlertSent = Boolean(mailRes?.sent);
        emailStatusNote = emailAlertSent
          ? `Alerta enviado por e-mail (ID #${rowId || "?"}).`
          : `E-mail não enviado (${mailRes?.reason || "sem config GMAIL_USER/GMAIL_APP_PASSWORD"}).`;
      } catch (mailErr) {
        console.error("Failed to send admin naming alert email:", mailErr);
        emailStatusNote = `Erro SMTP ao enviar alerta: ${sanitizeText(mailErr?.code || mailErr?.message || "desconhecido", 120)}`;
      }

      if (rowId && emailStatusNote) {
        await supabaseFetch(`${SUPABASE_URL}/rest/v1/sponsors?id=eq.${rowId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({
            ai_notes: sanitizeText(`Batismo ("${chosenName}"). ${emailStatusNote}`, 240)
          })
        }).catch(() => {});
      }

      return Response.json({
        ok: true,
        decision: "pending_naming",
        chosenName,
        sponsorEmail,
        emailAlertSent,
        emailStatusNote,
        message: sponsorEmail
          ? `Recebemos seu comprovante e o pedido de batismo como "${chosenName}"! Assim que nossa equipe confirmar o Pix, o nome entra no portal e enviaremos o Certificado Oficial diretamente para ${sponsorEmail}! 💌🐾`
          : `Recebemos seu comprovante e o pedido de batismo como "${chosenName}"! Assim que nossa equipe confirmar o Pix, o nome aparecerá oficialmente no portal! 🐾`
      });
    }

    return Response.json({
      ok: true,
      decision: "approved",
      chosenName: chosenName || null,
      alreadyNamedNote: alreadyNamedNote || null,
      sponsor: {
        name: sponsorName,
        gift,
        chosenName: chosenName || null
      }
    });
  } catch (err) {
    console.error("verify-receipt unexpected error:", err);
    return Response.json(
      {
        ok: false,
        decision: "error",
        debugCode: err.status ? `DB_${err.status}` : "SERVER_ERR",
        message: "Erro ao registrar no servidor."
      },
      { status: 500 }
    );
  }
}
