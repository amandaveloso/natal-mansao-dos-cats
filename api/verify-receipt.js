import crypto from "node:crypto";

const SUPABASE_URL = (process.env.SUPABASE_URL || "https://gjuuuknakxnjisgifhzn.supabase.co").trim();
const SUPABASE_SECRET_KEY = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL || "gemini-flash-latest").trim();
const RECEIPTS_BUCKET = "comprovantes";
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

const EXT_TO_MIME = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  pdf: "application/pdf"
};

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

// Tenta com o cabeçalho ideal para o formato da chave (sb_secret_ ou JWT) e faz fallback automático se der 401/403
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

async function downloadReceiptFromStorage(receiptPath) {
  const endpoints = [
    `${SUPABASE_URL}/storage/v1/object/${RECEIPTS_BUCKET}/${receiptPath}`,
    `${SUPABASE_URL}/storage/v1/object/authenticated/${RECEIPTS_BUCKET}/${receiptPath}`
  ];

  let lastStatus = 0;
  let lastErrBody = "";

  for (const url of endpoints) {
    const res = await supabaseFetch(url);
    if (res.ok) {
      const arrayBuf = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.length === 0 || buffer.length > MAX_RECEIPT_BYTES) {
        throw new Error("INVALID_FILE_SIZE");
      }
      const ext = (receiptPath.split(".").pop() || "").toLowerCase();
      const headerMime = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const mimeType = EXT_TO_MIME[ext] || headerMime || "image/jpeg";
      return { buffer, mimeType };
    }
    lastStatus = res.status;
    lastErrBody = await res.text().catch(() => "");
  }

  throw new Error(`STORAGE_FETCH_FAILED_${lastStatus}:${lastErrBody.slice(0, 160)}`);
}

async function findDuplicateReceiptHash(receiptHash) {
  const url = `${SUPABASE_URL}/rest/v1/sponsors?receipt_hash=eq.${encodeURIComponent(receiptHash)}&select=id,status&limit=1`;
  const res = await supabaseFetch(url);
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function findApprovedCatName(catKey) {
  const url = `${SUPABASE_URL}/rest/v1/sponsors?cat_key=eq.${encodeURIComponent(catKey)}&status=eq.aprovado&chosen_name=not.is.null&select=id,chosen_name,sponsor_name&limit=1`;
  const res = await supabaseFetch(url);
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function discoverLiveGeminiFlashModels() {
  const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const res = await fetch(listUrl, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) return [];
  const data = await res.json();
  const models = Array.isArray(data?.models) ? data.models : [];
  const valid = models
    .filter(m =>
      Array.isArray(m.supportedGenerationMethods) &&
      m.supportedGenerationMethods.includes("generateContent") &&
      typeof m.name === "string" &&
      /flash/i.test(m.name) &&
      !/(tts|audio|image|embedding|live|robotics|computer-use)/i.test(m.name)
    )
    .map(m => m.name.replace(/^models\//, ""));
  valid.sort((a, b) => b.localeCompare(a));
  return valid;
}

async function callGeminiGenerateContent(modelId, payload) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000)
  });
}

function parseExtractedAmount(val) {
  if (typeof val === "number" && Number.isFinite(val)) {
    return Number(val.toFixed(2));
  }
  if (typeof val === "string") {
    const cleaned = val.replace(/[^\d.,]/g, "").trim();
    if (!cleaned) return null;
    // Formato brasileiro (ex: "1.200,50" ou "100,00") vs formato ponto ("100.00")
    const normalized = cleaned.includes(",")
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned;
    const parsed = Number(normalized);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Number(parsed.toFixed(2));
    }
  }
  return null;
}

function recipientMatchesByText(recipient) {
  if (typeof recipient !== "string" || !recipient.trim()) return false;
  const norm = recipient
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (norm.includes("padrinhogatos")) return true;
  if (norm.includes("mansao dos cats")) return true;
  if (norm.includes("456.798") || norm.includes("456798")) return true;
  if (norm.includes("fernanda") && (norm.includes("gagliano") || norm.includes("alves") || /\bfernanda\s+g\b/.test(norm))) {
    return true;
  }
  return false;
}

async function analyzeReceiptWithGemini(buffer, mimeType, expectedAmount) {
  const prompt = [
    "Você analisa comprovantes de Pix brasileiros de QUALQUER banco (Nubank, Itaú, Bradesco, Santander, Banco do Brasil, Caixa, Inter, C6, PicPay, Mercado Pago, PagBank, Sicredi, Sicoob, Neon, BTG, etc.) para a ONG Mansão dos Cats.",
    "Seja prático e tolerante a cortes de tela e layouts diferentes entre bancos. Responda APENAS em JSON válido:",
    '- "is_payment_receipt": boolean (true se for qualquer comprovante/print/PDF de transferência Pix ou pagamento bancário; false apenas se claramente NÃO for comprovante, como foto de pessoa, gato ou meme).',
    '- "is_completed": boolean (true se parecer um comprovante já enviado/realizado — ex: "Pix enviado", "Transferência enviada/realizada", "Pagamento realizado", "Comprovante Pix", ou tem data/hora/ID de transação; false APENAS se disser claramente "Agendado", "Cancelado", "Recusado", "Falhou" ou for tela ANTES de pagar com botão "Confirmar/Pagar").',
    '- "recipient_matches": boolean (true se o destinatário/recebedor/favorecido tiver "Fernanda" junto com "Gagliano" ou "Alves" mesmo abreviado, OU chave "padrinhogatos@gmail.com", OU CPF com "456.798", OU "Mansão dos Cats").',
    '- "extracted_recipient": string ou null (nome, CPF parcial ou chave do destinatário lido).',
    '- "extracted_amount": number ou null (valor pago em reais como número decimal, ex: 100.0 ou 15.0).',
    '- "confidence": "high" | "medium" | "low".',
    '- "reason": string curta em português (máximo 120 caracteres) resumindo banco, valor e recebedor.',
    `Valor mínimo esperado: R$ ${expectedAmount.toFixed(2)}.`
  ].join("\n");

  const payload = {
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: mimeType,
              data: buffer.toString("base64")
            }
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json"
    }
  };

  // Começa pelo Flash Lite (mais rápido e com muito mais cota gratuita contra 429/503) e faz failover pro Flash padrão + descoberta automática
  const candidates = ["gemini-flash-lite-latest", GEMINI_MODEL];
  const tried = new Set();
  let lastStatus = 0;
  let lastErrBody = "";

  const tryModels = async (modelList) => {
    for (const modelId of modelList) {
      if (!modelId || tried.has(modelId)) continue;
      tried.add(modelId);
      try {
        const res = await callGeminiGenerateContent(modelId, payload);
        if (res.ok) return res;
        lastStatus = res.status;
        lastErrBody = await res.text().catch(() => "");
        console.warn(`Gemini model ${modelId} returned ${res.status}, trying fallback...`);
        // Só continua tentando outros modelos em erros de sobrecarga/indisponibilidade/404
        if (![404, 429, 500, 502, 503, 504].includes(res.status)) {
          break;
        }
      } catch (err) {
        console.warn(`Gemini model ${modelId} failed:`, err.message);
        lastStatus = 504;
      }
    }
    return null;
  };

  let okRes = await tryModels(candidates);

  if (!okRes && [404, 429, 500, 502, 503, 504].includes(lastStatus)) {
    const discovered = await discoverLiveGeminiFlashModels().catch(() => []);
    if (discovered.length > 0) {
      okRes = await tryModels(discovered.slice(0, 3));
    }
  }

  if (!okRes) {
    console.error("Gemini API error after fallbacks:", lastStatus, lastErrBody.slice(0, 300));
    throw new Error(`GEMINI_HTTP_${lastStatus || "ERR"}`);
  }

  const data = await okRes.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  const cleanedJson = rawText.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  return JSON.parse(cleanedJson);
}

async function insertSponsorRow(row) {
  // Usa Prefer: return=minimal para nunca esbarrar em política SELECT RLS em linhas 'pendente'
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
          message: "Verificação do servidor aguardando configuração de ambiente."
        },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return Response.json({ ok: false, decision: "rejected", message: "Requisição inválida." }, { status: 400 });
    }

    const catKey = sanitizeText(body.catKey, 60).toLowerCase();
    const sponsorName = sanitizeText(body.sponsorName, 80);
    const gift = sanitizeText(body.gift, 80, "Presente de Natal");
    const expectedAmount = Number(body.expectedAmount);
    const receiptPath = typeof body.receiptPath === "string" ? body.receiptPath.trim() : "";
    const isUnnamed = Boolean(body.isUnnamed);
    let chosenName = isUnnamed ? sanitizeText(body.chosenName, 40) : "";

    if (!catKey || catKey.length < 2 || catKey.startsWith("_")) {
      return Response.json({ ok: false, decision: "rejected", message: "Gatinho inválido." }, { status: 400 });
    }
    if (!sponsorName || sponsorName.length < 2) {
      return Response.json({ ok: false, decision: "rejected", message: "Informe seu nome para o apadrinhamento." }, { status: 400 });
    }
    if (!Number.isFinite(expectedAmount) || expectedAmount < 5 || expectedAmount > 50000) {
      return Response.json({ ok: false, decision: "rejected", message: "Valor de presente inválido." }, { status: 400 });
    }
    if (!/^[a-z0-9-]+\/\d+_[a-f0-9]+\.(jpg|jpeg|png|webp|heic|heif|pdf)$/i.test(receiptPath)) {
      return Response.json({ ok: false, decision: "rejected", message: "Caminho de comprovante inválido." }, { status: 400 });
    }
    if (chosenName && expectedAmount < 100) {
      chosenName = "";
    }

    // 1. Obter os bytes do comprovante (direto do payload base64 ou baixando do Storage para arquivos maiores)
    let fileData = null;
    if (typeof body.fileBase64 === "string" && body.fileBase64.length > 0) {
      const cleanedB64 = body.fileBase64.replace(/^data:[^;]+;base64,/, "").trim();
      const buffer = Buffer.from(cleanedB64, "base64");
      if (buffer.length > 0 && buffer.length <= MAX_RECEIPT_BYTES) {
        const ext = (receiptPath.split(".").pop() || "").toLowerCase();
        const rawMime = typeof body.fileMimeType === "string" ? body.fileMimeType.trim().toLowerCase() : "";
        const mimeType = EXT_TO_MIME[ext] || rawMime || "image/jpeg";
        fileData = { buffer, mimeType };
      }
    }

    if (!fileData) {
      try {
        fileData = await downloadReceiptFromStorage(receiptPath);
      } catch (err) {
        console.error("Failed to fetch uploaded receipt:", err.message);
        return Response.json(
          { ok: false, decision: "rejected", message: "Não encontramos o arquivo do comprovante. Tente anexar novamente." },
          { status: 400 }
        );
      }
    }

    const receiptHash = crypto.createHash("sha256").update(fileData.buffer).digest("hex");

    // 2. Bloquear reutilização do mesmo arquivo de comprovante
    const existingDuplicate = await findDuplicateReceiptHash(receiptHash);
    if (existingDuplicate) {
      return Response.json(
        {
          ok: false,
          decision: "rejected",
          message: "Este mesmo arquivo de comprovante já foi utilizado em outro apadrinhamento. Envie o comprovante do novo Pix!"
        },
        { status: 409 }
      );
    }

    // 3. Se for batismo de gatinho sem nome, checar se já foi batizado antes
    let alreadyNamedNote = "";
    if (chosenName) {
      const existingName = await findApprovedCatName(catKey);
      if (existingName && existingName.chosen_name) {
        alreadyNamedNote = `Gatinho já batizado como ${existingName.chosen_name}.`;
        chosenName = "";
      }
    }

    // 4. Rodar verificação inteligente com Gemini Vision (modo híbrido)
    let aiResult = null;
    let aiError = "";

    if (GEMINI_API_KEY) {
      try {
        aiResult = await analyzeReceiptWithGemini(fileData.buffer, fileData.mimeType, expectedAmount);
      } catch (err) {
        aiError = err.message || "Erro na leitura automática";
        console.error("Gemini verification failed, falling back to manual review:", aiError);
      }
    } else {
      aiError = "GEMINI_API_KEY não configurada";
    }

    // 5. Decisão híbrida: rejeitar se claramente não for comprovante; aprovar se tudo bater; senão -> pendente
    if (aiResult && aiResult.is_payment_receipt === false && aiResult.confidence === "high") {
      return Response.json(
        {
          ok: false,
          decision: "rejected",
          message: "O arquivo enviado não parece ser um comprovante de Pix. Por favor, anexe o print ou PDF do comprovante bancário!"
        },
        { status: 422 }
      );
    }

    const extractedAmount = aiResult ? parseExtractedAmount(aiResult.extracted_amount) : null;
    const recipientOk = Boolean(
      aiResult && (aiResult.recipient_matches === true || recipientMatchesByText(aiResult.extracted_recipient))
    );

    const amountOk = extractedAmount !== null && extractedAmount >= expectedAmount - 0.01;
    const namingAmountOk = !chosenName || (extractedAmount !== null && extractedAmount >= 99.99);

    const autoApproved = Boolean(
      aiResult &&
      aiResult.is_payment_receipt === true &&
      aiResult.is_completed === true &&
      recipientOk &&
      amountOk &&
      namingAmountOk
    );

    let aiNotes = "";
    if (autoApproved) {
      aiNotes = sanitizeText(
        `Aprovado automaticamente pela IA (R$ ${extractedAmount.toFixed(2)}). ${aiResult.reason || ""} ${alreadyNamedNote}`,
        240
      );
    } else if (aiError) {
      aiNotes = sanitizeText(`Revisão manual necessária (${aiError}).`, 240);
    } else if (aiResult) {
      const reasons = [];
      if (!aiResult.is_payment_receipt) reasons.push("documento não identificado claramente como comprovante");
      if (!aiResult.is_completed) reasons.push("pagamento não aparece como concluído");
      if (!recipientOk) reasons.push(`recebedor lido: ${aiResult.extracted_recipient || "não identificado"}`);
      if (!amountOk) {
        reasons.push(
          extractedAmount !== null
            ? `valor lido R$ ${extractedAmount.toFixed(2)} menor que o selecionado R$ ${expectedAmount.toFixed(2)}`
            : "valor pago não legível"
        );
      }
      aiNotes = sanitizeText(`Revisão manual: ${reasons.join("; ")}. ${aiResult.reason || ""}`, 240);
    } else {
      aiNotes = "Revisão manual necessária.";
    }

    const finalStatus = autoApproved ? "aprovado" : "pendente";

    const inserted = await insertSponsorRow({
      cat_key: catKey,
      sponsor_name: sponsorName,
      gift,
      amount: expectedAmount,
      extracted_amount: extractedAmount,
      receipt_path: receiptPath,
      receipt_hash: receiptHash,
      status: finalStatus,
      ai_verified: autoApproved,
      ai_notes: aiNotes,
      chosen_name: chosenName || null
    });

    if (autoApproved) {
      return Response.json({
        ok: true,
        decision: "approved",
        extractedAmount,
        chosenName: chosenName || null,
        alreadyNamedNote: alreadyNamedNote || null,
        sponsor: {
          id: inserted?.id,
          name: sponsorName,
          gift,
          chosenName: chosenName || null
        }
      });
    }

    return Response.json({
      ok: true,
      decision: "pending",
      extractedAmount,
      chosenName: chosenName || null,
      message:
        "Recebemos o seu comprovante com segurança! Como nossa leitura automática não conseguiu confirmar todos os dados na imagem, ele foi enviado para conferência rápida da equipe da Mansão dos Cats. Assim que validado, seu nome aparecerá no mural oficial!"
    });
  } catch (err) {
    console.error("verify-receipt unexpected error:", err);
    if (err.status === 400 && typeof err.details === "string" && err.details.includes("Muitas solicita")) {
      return Response.json(
        {
          ok: false,
          decision: "rejected",
          message: "Muitos envios em pouco tempo. Aguarde 1 minutinho e tente novamente!"
        },
        { status: 429 }
      );
    }
    if (err.status === 409 || (typeof err.details === "string" && err.details.includes("23505"))) {
      return Response.json(
        {
          ok: false,
          decision: "rejected",
          message: "Este mesmo arquivo de comprovante já foi utilizado em outro apadrinhamento. Envie o comprovante do novo Pix!"
        },
        { status: 409 }
      );
    }
    return Response.json(
      {
        ok: false,
        decision: "error",
        debugCode: err.status ? `DB_${err.status}` : "SERVER_ERR",
        message: "Erro temporário ao validar o comprovante. Tente novamente em instantes."
      },
      { status: 500 }
    );
  }
}
