import {
  SUPABASE_URL,
  SUPABASE_SECRET_KEY,
  SITE_URL,
  escapeHtml,
  supabaseFetch,
  createSignedReceiptUrl,
  verifyApprovalToken,
  sendSponsorCertificateEmail,
  sendAdminNamingStoryCardEmail,
  isValidEmail
} from "./_mailer.js";
import { generateNamingStoryCardPng } from "./_story-card.js";

function renderPageHtml(title, bodyHtml, accentColor = "#24bdcf") {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} | Mansão dos Cats</title>
  <style>
    body { margin: 0; padding: 24px 14px; background: #eef9fb; font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #124d56; display: flex; justify-content: center; align-items: center; min-height: 100vh; box-sizing: border-box; }
    .card { max-width: 520px; width: 100%; background: #ffffff; border-radius: 22px; overflow: hidden; border: 2px solid ${accentColor}; box-shadow: 0 14px 36px rgba(18, 77, 86, 0.14); }
    .header { background: ${accentColor}; color: #ffffff; padding: 24px; text-align: center; }
    .header h1 { margin: 6px 0 0; font-size: 1.35rem; }
    .body { padding: 26px 24px; }
    .info { background: #fffbeb; border: 1.5px solid #fcd34d; border-radius: 14px; padding: 16px; margin-bottom: 20px; font-size: 0.95rem; line-height: 1.65; }
    .btn { display: block; width: 100%; box-sizing: border-box; border: none; border-radius: 12px; padding: 15px 20px; font-size: 1rem; font-weight: 800; cursor: pointer; text-align: center; text-decoration: none; margin-bottom: 10px; }
    .btn-approve { background: linear-gradient(135deg, #10b981, #059669); color: #ffffff; box-shadow: 0 6px 16px rgba(16, 185, 129, 0.3); }
    .btn-secondary { background: #e0f7fa; color: #0e7490; border: 1.5px solid #24bdcf; }
    .btn-home { background: #124d56; color: #ffffff; }
    .muted { color: #64748b; font-size: 0.85rem; text-align: center; line-height: 1.45; margin-top: 12px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div style="font-size: 0.78rem; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; opacity: 0.92;">Mansão dos Cats • Painel Rápido</div>
      <h1>${escapeHtml(title)}</h1>
    </div>
    <div class="body">${bodyHtml}</div>
  </div>
</body>
</html>`;
}

async function fetchSponsorById(id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return null;
  const res = await supabaseFetch(
    `${SUPABASE_URL}/rest/v1/sponsors?id=eq.${numId}&select=id,cat_key,sponsor_name,sponsor_email,gift,amount,chosen_name,receipt_path,status&limit=1`
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function resolveCatPhotoUrl(catKey) {
  const fallback = `${SITE_URL}/assets/logo-mansao-dos-cats.jpg`;
  if (!catKey) return fallback;

  const trimmed = String(catKey).trim();
  const capFirst = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  const titleCase = trimmed.replace(/\b\w/g, (c) => c.toUpperCase());
  const variants = [...new Set([capFirst, titleCase, trimmed])];
  const folders = ["fotos gatos", "assets/gatos"];
  const exts = ["jpeg", "jpg", "png", "webp"];

  for (const folder of folders) {
    for (const v of variants) {
      for (const ext of exts) {
        const candidate = `${SITE_URL}/${encodeURI(`${folder}/${v}.${ext}`)}`;
        try {
          const headRes = await fetch(candidate, { method: "HEAD", signal: AbortSignal.timeout(2500) });
          if (headRes.ok) return candidate;
        } catch (_) {}
      }
    }
  }
  return fallback;
}

export async function GET(request) {
  if (!SUPABASE_SECRET_KEY) {
    return new Response(renderPageHtml("Configuração pendente", "<p>Variável SUPABASE_SECRET_KEY não configurada no Vercel.</p>", "#dc2626"), {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id") || "";
  const token = url.searchParams.get("token") || "";

  const row = await fetchSponsorById(id);
  if (!row) {
    return new Response(renderPageHtml("Registro não encontrado", "<p>Este pedido de batismo não foi encontrado (pode já ter sido excluído).</p>", "#dc2626"), {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  }

  if (!verifyApprovalToken(row.id, row.cat_key, row.chosen_name, token)) {
    return new Response(renderPageHtml("Link inválido", "<p>Assinatura de segurança inválida. Use apenas o link recebido no seu e-mail oficial de alerta.</p>", "#dc2626"), {
      status: 403,
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  }

  if (row.status === "aprovado") {
    const body = `
      <p style="font-size:1rem;line-height:1.5;text-align:center;">
        ✅ O batismo de <strong>${escapeHtml(row.chosen_name || row.cat_key)}</strong> (por <strong>${escapeHtml(row.sponsor_name)}</strong>) já foi aprovado anteriormente e já está no ar no portal!
      </p>
      <form method="POST" action="/api/approve-naming">
        <input type="hidden" name="id" value="${escapeHtml(row.id)}">
        <input type="hidden" name="token" value="${escapeHtml(token)}">
        <input type="hidden" name="action" value="send_story_card">
        <button type="submit" class="btn btn-secondary">📸 Enviar Card de Stories (Instagram) para Meu E-mail</button>
      </form>
      <a href="${escapeHtml(SITE_URL)}/#gatinhos" class="btn btn-home">🐱 Abrir Portal Mansão dos Cats</a>
    `;
    return new Response(renderPageHtml("Já Aprovado!", body, "#10b981"), {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  }

  const signedReceiptUrl = await createSignedReceiptUrl(row.receipt_path, 3600);
  const formattedVal = row.amount ? `R$ ${Number(row.amount).toFixed(2).replace(".", ",")}` : "R$ 100,00";

  const body = `
    <p style="margin-top:0;font-size:0.95rem;line-height:1.5;">
      Confira os dados do batismo abaixo. Ao confirmar, o nome entra no portal, o Certificado Oficial é enviado ao padrinho e o <strong>card pronto para Stories</strong> vai direto para o seu e-mail!
    </p>
    <div class="info">
      <div><strong>🐱 Gatinho:</strong> ${escapeHtml(row.cat_key)}</div>
      <div style="font-size:1.08rem;color:#b45309;"><strong>🏷️ Novo Nome:</strong> ${escapeHtml(row.chosen_name || "(não informado)")}</div>
      <div><strong>❤️ Padrinho/Madrinha:</strong> ${escapeHtml(row.sponsor_name)}</div>
      <div><strong>📧 E-mail p/ Certificado:</strong> ${escapeHtml(row.sponsor_email || "Não informado")}</div>
      <div><strong>🎁 Presente:</strong> ${escapeHtml(row.gift)} (${escapeHtml(formattedVal)})</div>
    </div>
    ${signedReceiptUrl ? `<a href="${escapeHtml(signedReceiptUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">🔍 Abrir Comprovante do Pix</a>` : ""}
    <form method="POST" action="/api/approve-naming">
      <input type="hidden" name="id" value="${escapeHtml(row.id)}">
      <input type="hidden" name="token" value="${escapeHtml(token)}">
      <button type="submit" class="btn btn-approve">✅ Confirmar Pix, Batizar no Site e Enviar Certificado</button>
    </form>
    <p class="muted">Se o Pix não caiu na conta, basta fechar esta janela e excluir a linha #${escapeHtml(row.id)} no Supabase.</p>
  `;

  return new Response(renderPageHtml("Confirmar Batismo 🏷️", body, "#f59e0b"), {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" }
  });
}

export async function POST(request) {
  try {
    if (!SUPABASE_SECRET_KEY) {
      return new Response(renderPageHtml("Erro de configuração", "<p>SUPABASE_SECRET_KEY não configurada.</p>", "#dc2626"), {
        status: 503,
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }

    let id = "";
    let token = "";
    let action = "approve";
    const contentType = (request.headers.get("content-type") || "").toLowerCase();
    if (contentType.includes("application/json")) {
      const json = await request.json().catch(() => ({}));
      id = String(json.id || "");
      token = String(json.token || "");
      action = String(json.action || "approve");
    } else {
      const formData = await request.formData();
      id = String(formData.get("id") || "");
      token = String(formData.get("token") || "");
      action = String(formData.get("action") || "approve");
    }

    const row = await fetchSponsorById(id);
    if (!row) {
      return new Response(renderPageHtml("Registro não encontrado", "<p>Não encontramos este registro no banco de dados.</p>", "#dc2626"), {
        status: 404,
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }

    if (!verifyApprovalToken(row.id, row.cat_key, row.chosen_name, token)) {
      return new Response(renderPageHtml("Token inválido", "<p>Assinatura de segurança inválida.</p>", "#dc2626"), {
        status: 403,
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }

    const catPhotoUrl = await resolveCatPhotoUrl(row.cat_key);

    // Ação opcional: gerar e enviar apenas o Card de Stories para o e-mail da equipe (para batismos já aprovados)
    if (action === "send_story_card") {
      try {
        const pngBuffer = await generateNamingStoryCardPng({
          chosenName: row.chosen_name || row.cat_key,
          sponsorName: row.sponsor_name,
          catPhotoUrl
        });
        const cardRes = await sendAdminNamingStoryCardEmail({
          chosenName: row.chosen_name || row.cat_key,
          sponsorName: row.sponsor_name,
          catKey: row.cat_key,
          pngBuffer
        });
        const body = `
          <div style="text-align:center;">
            <div style="font-size:3rem;margin-bottom:8px;">📸🐾</div>
            <h2 style="margin:0 0 10px;color:#059669;">Card de Stories enviado!</h2>
            <p style="font-size:0.96rem;line-height:1.5;color:#334155;">
              O card 1080×1920 de <strong>${escapeHtml(row.chosen_name || row.cat_key)}</strong> (por <strong>${escapeHtml(row.sponsor_name)}</strong>) foi enviado em anexo para <strong>${escapeHtml(cardRes.to || "seu e-mail")}</strong>!
            </p>
            <a href="${escapeHtml(SITE_URL)}/#gatinhos" class="btn btn-home" style="margin-top:18px;">🐱 Abrir Portal Mansão dos Cats</a>
          </div>
        `;
        return new Response(renderPageHtml("Card Enviado! 📸", body, "#10b981"), {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" }
        });
      } catch (cardErr) {
        console.error("Failed to resend story card:", cardErr);
        return new Response(renderPageHtml("Erro ao gerar card", "<p>Não foi possível gerar ou enviar o card agora. Tente novamente em instantes.</p>", "#dc2626"), {
          status: 500,
          headers: { "Content-Type": "text/html; charset=utf-8" }
        });
      }
    }

    // 1. Aprovar a linha no Supabase
    const patchRes = await supabaseFetch(`${SUPABASE_URL}/rest/v1/sponsors?id=eq.${row.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=minimal"
      },
      body: JSON.stringify({
        status: "aprovado",
        ai_notes: "Batismo aprovado via link de e-mail"
      })
    });

    if (!patchRes.ok) {
      const errText = await patchRes.text().catch(() => "");
      console.error("Failed to approve row:", patchRes.status, errText);
      return new Response(renderPageHtml("Erro ao aprovar", "<p>Não foi possível atualizar o status no Supabase. Tente aprovar direto pelo Table Editor.</p>", "#dc2626"), {
        status: 500,
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }

    // 2. Enviar o e-mail bonito com Certificado Oficial para o padrinho (se houver e-mail válido)
    let emailStatusHtml = "";
    if (isValidEmail(row.sponsor_email)) {
      try {
        const mailRes = await sendSponsorCertificateEmail({
          to: row.sponsor_email,
          sponsorName: row.sponsor_name,
          catKey: row.cat_key,
          chosenName: row.chosen_name || row.cat_key,
          gift: row.gift,
          amount: row.amount,
          catPhotoUrl
        });
        if (mailRes.sent) {
          emailStatusHtml = `<p style="color:#059669;font-weight:700;">💌 E-mail com o Certificado Oficial enviado com sucesso para <strong>${escapeHtml(row.sponsor_email)}</strong>!</p>`;
        } else {
          emailStatusHtml = `<p style="color:#b45309;">⚠️ O batismo foi aprovado no site, mas o envio de e-mail não está configurado (verifique GMAIL_USER e GMAIL_APP_PASSWORD no Vercel).</p>`;
        }
      } catch (mailErr) {
        console.error("Failed to send sponsor certificate email:", mailErr);
        emailStatusHtml = `<p style="color:#b45309;">⚠️ O batismo já está no ar no site, mas houve um erro ao enviar o e-mail para ${escapeHtml(row.sponsor_email)}.</p>`;
      }
    } else {
      emailStatusHtml = `<p class="muted">Nenhum e-mail de padrinho informado neste registro (batismo publicado normalmente no site).</p>`;
    }

    // 3. Gerar e enviar automaticamente o Card de Stories (1080x1920) para o e-mail da equipe (amandavelosoamorim@gmail.com)
    let storyCardStatusHtml = "";
    try {
      const pngBuffer = await generateNamingStoryCardPng({
        chosenName: row.chosen_name || row.cat_key,
        sponsorName: row.sponsor_name,
        catPhotoUrl
      });
      const cardRes = await sendAdminNamingStoryCardEmail({
        chosenName: row.chosen_name || row.cat_key,
        sponsorName: row.sponsor_name,
        catKey: row.cat_key,
        pngBuffer
      });
      if (cardRes.sent) {
        storyCardStatusHtml = `<p style="color:#0e7490;font-weight:700;">📸 Card pronto para Stories do Instagram enviado para <strong>${escapeHtml(cardRes.to)}</strong>!</p>`;
      }
    } catch (cardErr) {
      console.error("Failed to generate/send admin Story card:", cardErr);
      storyCardStatusHtml = `<p style="color:#b45309;font-size:0.9rem;">⚠️ Não foi possível enviar o card de Stories automaticamente (você pode tentar de novo abrindo este mesmo link).</p>`;
    }

    const body = `
      <div style="text-align:center;">
        <div style="font-size:3rem;margin-bottom:8px;">🎉🐾</div>
        <h2 style="margin:0 0 10px;color:#059669;">${escapeHtml(row.chosen_name || row.cat_key)} foi batizado(a) com sucesso!</h2>
        <p style="font-size:0.96rem;line-height:1.5;color:#334155;">
          O nome escolhido por <strong>${escapeHtml(row.sponsor_name)}</strong> já está ao vivo no mural oficial do portal!
        </p>
        ${emailStatusHtml}
        ${storyCardStatusHtml}
        <a href="${escapeHtml(SITE_URL)}/#gatinhos" class="btn btn-home" style="margin-top:18px;">🐱 Ver no Portal Mansão dos Cats</a>
      </div>
    `;

    return new Response(renderPageHtml("Batismo Aprovado! 🎉", body, "#10b981"), {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  } catch (err) {
    console.error("approve-naming POST error:", err);
    return new Response(renderPageHtml("Erro inesperado", "<p>Ocorreu um erro ao processar a aprovação.</p>", "#dc2626"), {
      status: 500,
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  }
}
