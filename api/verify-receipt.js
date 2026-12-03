import crypto from "node:crypto";

const SUPABASE_URL = (process.env.SUPABASE_URL || "https://gjuuuknakxnjisgifhzn.supabase.co").trim();
const SUPABASE_SECRET_KEY = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

function sanitizeText(value, maxLen = 80, fallback = "") {
  if (typeof value !== "string") return fallback;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

function supabaseHeaders(extra = {}, includeBearer = true) {
  const headers = {
    apikey: SUPABASE_SECRET_KEY,
    ...extra
  };
  if (includeBearer && SUPABASE_SECRET_KEY) {
    headers.Authorization = `Bearer ${SUPABASE_SECRET_KEY}`;
  }
  return headers;
}

async function supabaseFetch(url, options = {}) {
  const isOpaqueSecret = SUPABASE_SECRET_KEY.startsWith("sb_secret_");
  const primaryBearer = !isOpaqueSecret;
  const extraHeaders = options.headers || {};

  let res = await fetch(url, {
    ...options,
    headers: supabaseHeaders(extraHeaders, primaryBearer)
  });

  if (res.status === 401 || res.status === 403) {
    res = await fetch(url, {
      ...options,
      headers: supabaseHeaders(extraHeaders, !primaryBearer)
    });
  }
  return res;
}

async function findApprovedCatName(catKey) {
  const url = `${SUPABASE_URL}/rest/v1/sponsors?cat_key=eq.${encodeURIComponent(catKey)}&status=eq.aprovado&chosen_name=not.is.null&select=id,chosen_name,sponsor_name&limit=1`;
  const res = await supabaseFetch(url);
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function insertSponsorRow(row) {
  const res = await supabaseFetch(`${SUPABASE_URL}/rest/v1/sponsors`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=minimal"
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

  return { ok: true };
}

export async function POST(request) {
  try {
    if (!SUPABASE_SECRET_KEY) {
      console.error("Missing SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY");
      return Response.json(
        {
          ok: false,
          decision: "not_configured",
          message: "Configuração do servidor pendente."
        },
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

    // Calcular hash SHA-256 apenas para registro interno (sem bloquear ou travar o fluxo)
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

    const row = {
      cat_key: catKey,
      sponsor_name: sponsorName,
      gift,
      amount: expectedAmount,
      receipt_path: receiptPath,
      receipt_hash: receiptHash,
      status: "aprovado",
      ai_verified: false,
      ai_notes: sanitizeText(`Comprovante anexado no bucket privado. ${alreadyNamedNote}`, 240),
      chosen_name: chosenName || null
    };

    try {
      await insertSponsorRow(row);
    } catch (err) {
      // Se o mesmo arquivo já tiver sido enviado (hash duplicado na unique index), salva sem hash para nunca travar o doador
      if (err.status === 409 || (typeof err.details === "string" && err.details.includes("23505"))) {
        row.receipt_hash = null;
        row.ai_notes = sanitizeText(`Comprovante anexado (arquivo repetido — conferir no Storage). ${alreadyNamedNote}`, 240);
        await insertSponsorRow(row);
      } else {
        throw err;
      }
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
