import {
  SUPABASE_URL,
  SUPABASE_SECRET_KEY,
  SITE_URL,
  EBOOKS_BUCKET,
  EBOOK_PDF_STORAGE_PATH,
  escapeHtml,
  supabaseFetch,
  createSignedReceiptUrl,
  createSignedStorageUrl,
  downloadPrivateStorageFile,
  verifyEbookApprovalToken,
  sendBuyerEbookEmail,
  isValidEmail
} from "./_mailer.js";

function renderPageHtml(title, bodyHtml, accentColor = "#148f9e") {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} | Mansão dos Cats</title>
  <style>
    body { margin: 0; padding: 24px 14px; background: #faf4ea; font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #473222; display: flex; justify-content: center; align-items: center; min-height: 100vh; box-sizing: border-box; }
    .card { max-width: 530px; width: 100%; background: #fffdf9; border-radius: 22px; overflow: hidden; border: 2px solid ${accentColor}; box-shadow: 0 14px 36px rgba(111, 51, 7, 0.14); }
    .header { background: ${accentColor}; color: #ffffff; padding: 24px; text-align: center; }
    .header h1 { margin: 6px 0 0; font-size: 1.35rem; }
    .body { padding: 26px 24px; }
    .info { background: #fdf4dc; border: 1.5px solid #efc86b; border-radius: 14px; padding: 16px; margin-bottom: 20px; font-size: 0.95rem; line-height: 1.65; }
    .btn { display: block; width: 100%; box-sizing: border-box; border: none; border-radius: 12px; padding: 15px 20px; font-size: 1rem; font-weight: 800; cursor: pointer; text-align: center; text-decoration: none; margin-bottom: 10px; }
    .btn-approve { background: linear-gradient(135deg, #10b981, #059669); color: #ffffff; box-shadow: 0 6px 16px rgba(16, 185, 129, 0.3); }
    .btn-secondary { background: #e6f7f9; color: #11555f; border: 1.5px solid #24bdcf; }
    .btn-home { background: #6f3307; color: #ffffff; }
    .muted { color: #78604d; font-size: 0.85rem; text-align: center; line-height: 1.45; margin-top: 12px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div style="font-size: 0.78rem; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; opacity: 0.92;">Mansão dos Cats • Entrega do E-book</div>
      <h1>${escapeHtml(title)}</h1>
    </div>
    <div class="body">${bodyHtml}</div>
  </div>
</body>
</html>`;
}

async function fetchOrderById(id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return null;
  const res = await supabaseFetch(
    `${SUPABASE_URL}/rest/v1/ebook_orders?id=eq.${numId}&select=id,buyer_name,buyer_email,amount,receipt_path,status,delivered_at&limit=1`
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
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

  const order = await fetchOrderById(id);
  if (!order) {
    return new Response(renderPageHtml("Pedido não encontrado", "<p>Este pedido de e-book não foi encontrado (pode já ter sido excluído).</p>", "#dc2626"), {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  }

  if (!verifyEbookApprovalToken(order.id, order.buyer_email, token)) {
    return new Response(renderPageHtml("Link inválido", "<p>Assinatura de segurança inválida. Use apenas o link recebido no seu e-mail oficial de alerta.</p>", "#dc2626"), {
      status: 403,
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  }

  const signedReceiptUrl = await createSignedReceiptUrl(order.receipt_path, 3600);
  const formattedVal = `R$ ${Number(order.amount || 15).toFixed(2).replace(".", ",")}`;

  if (order.status === "aprovado") {
    const body = `
      <p style="font-size:1rem;line-height:1.5;text-align:center;">
        ✅ O pedido #${escapeHtml(order.id)} de <strong>${escapeHtml(order.buyer_name)}</strong> já foi aprovado e o e-book já foi enviado para <strong>${escapeHtml(order.buyer_email)}</strong>!
      </p>
      <form method="POST" action="/api/approve-ebook">
        <input type="hidden" name="id" value="${escapeHtml(order.id)}">
        <input type="hidden" name="token" value="${escapeHtml(token)}">
        <button type="submit" class="btn btn-secondary">🔄 Reenviar E-book em PDF por E-mail</button>
      </form>
      <a href="${escapeHtml(SITE_URL)}/ebook" class="btn btn-home">📖 Abrir Página do E-book</a>
    `;
    return new Response(renderPageHtml("E-book Já Enviado!", body, "#10b981"), {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  }

  const body = `
    <p style="margin-top:0;font-size:0.95rem;line-height:1.5;">
      Confira o comprovante abaixo. Ao clicar em confirmar, o e-book <strong>Gateiros de Primeira Viagem (PDF)</strong> será anexado e enviado automaticamente para o e-mail do(a) comprador(a)!
    </p>
    <div class="info">
      <div><strong>👤 Comprador(a):</strong> ${escapeHtml(order.buyer_name)}</div>
      <div><strong>📧 E-mail de destino:</strong> ${escapeHtml(order.buyer_email)}</div>
      <div style="font-size:1.05rem;color:#148f9e;"><strong>💛 Valor informado:</strong> ${escapeHtml(formattedVal)}</div>
      <div style="font-size:0.85rem;color:#78604d;"><strong># Pedido:</strong> ${escapeHtml(order.id)}</div>
    </div>
    ${signedReceiptUrl ? `<a href="${escapeHtml(signedReceiptUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">🔍 Abrir Comprovante do Pix</a>` : ""}
    <form method="POST" action="/api/approve-ebook">
      <input type="hidden" name="id" value="${escapeHtml(order.id)}">
      <input type="hidden" name="token" value="${escapeHtml(token)}">
      <button type="submit" class="btn btn-approve">✅ Confirmar Pix e Enviar E-book em PDF</button>
    </form>
    <p class="muted">Se o Pix não caiu na conta, basta fechar esta janela e excluir a linha #${escapeHtml(order.id)} na tabela <code>ebook_orders</code> do Supabase.</p>
  `;

  return new Response(renderPageHtml("Confirmar Envio do E-book 📖", body, "#8c440c"), {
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
    const contentType = (request.headers.get("content-type") || "").toLowerCase();
    if (contentType.includes("application/json")) {
      const json = await request.json().catch(() => ({}));
      id = String(json.id || "");
      token = String(json.token || "");
    } else {
      const formData = await request.formData();
      id = String(formData.get("id") || "");
      token = String(formData.get("token") || "");
    }

    const order = await fetchOrderById(id);
    if (!order) {
      return new Response(renderPageHtml("Pedido não encontrado", "<p>Não encontramos este pedido no banco de dados.</p>", "#dc2626"), {
        status: 404,
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }

    if (!verifyEbookApprovalToken(order.id, order.buyer_email, token)) {
      return new Response(renderPageHtml("Token inválido", "<p>Assinatura de segurança inválida.</p>", "#dc2626"), {
        status: 403,
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }

    if (!isValidEmail(order.buyer_email)) {
      return new Response(renderPageHtml("E-mail inválido", "<p>O e-mail cadastrado neste pedido não é válido.</p>", "#dc2626"), {
        status: 400,
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }

    // 1. Baixar o PDF privado do bucket 'ebooks' no Supabase Storage + gerar link assinado de backup (30 dias)
    const [pdfBuffer, pdfSignedUrl] = await Promise.all([
      downloadPrivateStorageFile(EBOOKS_BUCKET, EBOOK_PDF_STORAGE_PATH),
      createSignedStorageUrl(EBOOKS_BUCKET, EBOOK_PDF_STORAGE_PATH, 2592000)
    ]);

    if (!pdfBuffer && !pdfSignedUrl) {
      const missingHtml = `
        <p style="line-height:1.6;">
          ⚠️ Não encontramos o arquivo <code>${escapeHtml(EBOOK_PDF_STORAGE_PATH)}</code> dentro do bucket privado <code>${escapeHtml(EBOOKS_BUCKET)}</code> no Supabase Storage!
        </p>
        <p style="line-height:1.6;">
          Suba o PDF do e-book no Supabase (Storage → bucket <strong>${escapeHtml(EBOOKS_BUCKET)}</strong> → nome <strong>${escapeHtml(EBOOK_PDF_STORAGE_PATH)}</strong>) e clique novamente no botão de aprovar.
        </p>
        <a href="https://supabase.com/dashboard/project/gjuuuknakxnjisgifhzn/storage/buckets" target="_blank" class="btn btn-secondary">☁️ Abrir Storage no Supabase</a>
      `;
      return new Response(renderPageHtml("PDF do E-book não encontrado", missingHtml, "#d97706"), {
        status: 500,
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }

    // 2. Enviar o e-mail bonito com o PDF anexado para o comprador
    const mailRes = await sendBuyerEbookEmail({
      to: order.buyer_email,
      buyerName: order.buyer_name,
      amount: order.amount,
      pdfBuffer,
      pdfSignedUrl
    });

    if (!mailRes?.sent) {
      return new Response(
        renderPageHtml("Erro no envio de e-mail", "<p>O servidor de e-mail (Gmail) não está configurado corretamente no Vercel.</p>", "#dc2626"),
        { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }

    // 3. Atualizar pedido como aprovado e entregue no Supabase
    await supabaseFetch(`${SUPABASE_URL}/rest/v1/ebook_orders?id=eq.${order.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=minimal"
      },
      body: JSON.stringify({
        status: "aprovado",
        delivered_at: new Date().toISOString(),
        notes: mailRes.attached
          ? "Pix confirmado e e-book enviado em PDF anexado por e-mail."
          : "Pix confirmado e link do e-book enviado por e-mail."
      })
    }).catch((err) => console.error("Failed to patch ebook_orders:", err));

    const body = `
      <div style="text-align:center;">
        <div style="font-size:3rem;margin-bottom:8px;">📖💌</div>
        <h2 style="margin:0 0 10px;color:#059669;">E-book enviado com sucesso!</h2>
        <p style="font-size:0.96rem;line-height:1.55;color:#473222;">
          O guia completo <strong>Gateiros de Primeira Viagem</strong> foi enviado ${mailRes.attached ? "<strong>com o PDF anexado</strong>" : "por link seguro"} para <strong>${escapeHtml(order.buyer_email)}</strong> (pedido de <strong>${escapeHtml(order.buyer_name)}</strong>)!
        </p>
        <a href="${escapeHtml(SITE_URL)}/ebook" class="btn btn-home" style="margin-top:18px;">📖 Ver Página do E-book</a>
      </div>
    `;

    return new Response(renderPageHtml("E-book Enviado! 🎉", body, "#10b981"), {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  } catch (err) {
    console.error("approve-ebook POST error:", err);
    return new Response(renderPageHtml("Erro inesperado", "<p>Ocorreu um erro ao processar o envio do e-book. Tente novamente.</p>", "#dc2626"), {
      status: 500,
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  }
}
