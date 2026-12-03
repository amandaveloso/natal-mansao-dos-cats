import crypto from "node:crypto";
import nodemailer from "nodemailer";

export const SUPABASE_URL = (process.env.SUPABASE_URL || "https://gjuuuknakxnjisgifhzn.supabase.co").trim();
export const SUPABASE_SECRET_KEY = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
export const SITE_URL = (process.env.SITE_URL || "https://natal-mansao-dos-cats.vercel.app").replace(/\/$/, "");
export const RECEIPTS_BUCKET = "comprovantes";

const GMAIL_USER = (process.env.GMAIL_USER || "").trim();
const GMAIL_APP_PASSWORD = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "").trim();
const ALERT_EMAIL = (process.env.ALERT_EMAIL || GMAIL_USER).trim();

export function sanitizeText(value, maxLen = 80, fallback = "") {
  if (typeof value !== "string") return fallback;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function isValidEmail(email) {
  if (typeof email !== "string") return false;
  const trimmed = email.trim();
  return trimmed.length >= 5 && trimmed.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function supabaseHeaders(extra = {}, includeBearer = true) {
  const headers = {
    apikey: SUPABASE_SECRET_KEY,
    "User-Agent": "mansao-dos-cats-vercel-backend/1.0",
    ...extra
  };
  if (includeBearer && SUPABASE_SECRET_KEY) {
    headers.Authorization = `Bearer ${SUPABASE_SECRET_KEY}`;
  }
  return headers;
}

export async function supabaseFetch(url, options = {}) {
  const isOpaqueSecret = SUPABASE_SECRET_KEY.startsWith("sb_secret_");
  const primaryBearer = !isOpaqueSecret;
  const extraHeaders = options.headers || {};

  let res = await fetch(url, {
    ...options,
    headers: supabaseHeaders(extraHeaders, primaryBearer)
  });

  // Só tenta Bearer se NÃO for chave opaca sb_secret_ (que nunca é JWT)
  if (!isOpaqueSecret && (res.status === 401 || res.status === 403)) {
    res = await fetch(url, {
      ...options,
      headers: supabaseHeaders(extraHeaders, !primaryBearer)
    });
  }
  return res;
}

export async function createSignedReceiptUrl(receiptPath, expiresInSeconds = 604800) {
  if (!receiptPath) return null;
  try {
    const res = await supabaseFetch(
      `${SUPABASE_URL}/storage/v1/object/sign/${RECEIPTS_BUCKET}/${receiptPath}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expiresIn: expiresInSeconds })
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const signedPath = data?.signedURL || data?.signedUrl;
    if (!signedPath) return null;
    if (signedPath.startsWith("http")) return signedPath;
    return `${SUPABASE_URL}/storage/v1${signedPath.startsWith("/") ? "" : "/"}${signedPath}`;
  } catch (err) {
    console.warn("Could not sign receipt URL:", err.message);
    return null;
  }
}

export function signApprovalToken(id, catKey, chosenName) {
  const secret = SUPABASE_SECRET_KEY || "fallback-secret";
  const payload = `approve:${String(id)}:${String(catKey).toLowerCase()}:${String(chosenName || "")}`;
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export function verifyApprovalToken(id, catKey, chosenName, token) {
  if (!token || typeof token !== "string") return false;
  const expected = signApprovalToken(id, catKey, chosenName);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(token.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isMailerConfigured() {
  return Boolean(GMAIL_USER && GMAIL_APP_PASSWORD);
}

export async function verifyMailerConnection() {
  if (!GMAIL_USER || !GMAIL_APP_PASSWORD) {
    return {
      configured: false,
      gmailUserSet: Boolean(GMAIL_USER),
      gmailPassLen: GMAIL_APP_PASSWORD.length,
      alertEmailSet: Boolean(ALERT_EMAIL),
      smtpOk: false,
      error: "missing_env_vars"
    };
  }
  try {
    const transporter = getTransporter();
    await transporter.verify();
    return {
      configured: true,
      gmailUserSet: true,
      gmailPassLen: GMAIL_APP_PASSWORD.length,
      alertEmailSet: Boolean(ALERT_EMAIL),
      smtpOk: true,
      error: null
    };
  } catch (err) {
    return {
      configured: true,
      gmailUserSet: true,
      gmailPassLen: GMAIL_APP_PASSWORD.length,
      alertEmailSet: Boolean(ALERT_EMAIL),
      smtpOk: false,
      error: sanitizeText(`${err.code || ""} ${err.responseCode || ""} ${err.message || ""}`, 120)
    };
  }
}

function getTransporter() {
  if (!isMailerConfigured()) return null;
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: GMAIL_USER,
      pass: GMAIL_APP_PASSWORD
    }
  });
}

export async function sendAdminNamingAlertEmail({
  id,
  catKey,
  sponsorName,
  sponsorEmail,
  gift,
  amount,
  chosenName,
  receiptPath,
  receiptSignedUrl,
  approveUrl
}) {
  const transporter = getTransporter();
  if (!transporter || !ALERT_EMAIL) {
    console.warn("Gmail mailer not configured (GMAIL_USER / GMAIL_APP_PASSWORD missing).");
    return { sent: false, reason: "not_configured" };
  }

  const safeCat = escapeHtml(catKey);
  const safeSponsor = escapeHtml(sponsorName);
  const safeEmail = escapeHtml(sponsorEmail || "Não informado");
  const safeGift = escapeHtml(gift);
  const safeChosen = escapeHtml(chosenName);
  const safeAmount = `R$ ${Number(amount || 100).toFixed(2).replace(".", ",")}`;
  const safePath = escapeHtml(receiptPath || "");

  const html = `
  <!DOCTYPE html>
  <html lang="pt-BR">
  <body style="margin:0;padding:0;background:#eef9fb;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#124d56;">
    <table width="100%" cellpadding="0" cellspacing="0" style="padding:28px 14px;">
      <tr>
        <td align="center">
          <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden;border:2px solid #f59e0b;box-shadow:0 10px 28px rgba(18,77,86,0.12);">
            <tr>
              <td style="background:linear-gradient(135deg,#f59e0b,#d97706);padding:24px 28px;text-align:center;color:#ffffff;">
                <div style="font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;opacity:0.95;">Mansão dos Cats • Alerta de Batismo</div>
                <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;">🏷️ Novo Pedido de Batismo Recebido!</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 28px;">
                <p style="margin:0 0 18px;font-size:15px;line-height:1.5;color:#334155;">
                  Um(a) padrinho(a) acabou de apadrinhar um <strong>gatinho sem nome</strong> e escolheu um nome para ele! Confira o Pix e aprove com 1 clique abaixo:
                </p>

                <table width="100%" cellpadding="0" cellspacing="0" style="background:#fffbeb;border:1.5px solid #fcd34d;border-radius:14px;padding:16px 18px;margin-bottom:20px;">
                  <tr><td style="padding:4px 0;font-size:14px;"><strong>🐱 Gatinho na planilha:</strong> ${safeCat}</td></tr>
                  <tr><td style="padding:4px 0;font-size:16px;color:#b45309;"><strong>🏷️ Nome escolhido:</strong> ${safeChosen}</td></tr>
                  <tr><td style="padding:4px 0;font-size:14px;"><strong>❤️ Padrinho/Madrinha:</strong> ${safeSponsor}</td></tr>
                  <tr><td style="padding:4px 0;font-size:14px;"><strong>📧 E-mail do padrinho:</strong> ${safeEmail}</td></tr>
                  <tr><td style="padding:4px 0;font-size:14px;"><strong>🎁 Presente:</strong> ${safeGift} (${safeAmount})</td></tr>
                  <tr><td style="padding:4px 0;font-size:12px;color:#64748b;"><strong>📎 Arquivo no Storage:</strong> ${safePath} (ID #${escapeHtml(id)})</td></tr>
                </table>

                ${receiptSignedUrl ? `
                <div style="text-align:center;margin-bottom:14px;">
                  <a href="${escapeHtml(receiptSignedUrl)}" target="_blank" style="display:inline-block;background:#e0f7fa;color:#0e7490;border:1.5px solid #24bdcf;text-decoration:none;font-weight:700;font-size:14px;padding:11px 22px;border-radius:999px;">
                    🔍 Abrir Comprovante do Pix (link válido por 7 dias)
                  </a>
                </div>
                ` : ""}

                ${approveUrl ? `
                <div style="text-align:center;margin:20px 0 12px;">
                  <a href="${escapeHtml(approveUrl)}" target="_blank" style="display:inline-block;background:linear-gradient(135deg,#10b981,#059669);color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;padding:15px 28px;border-radius:12px;box-shadow:0 6px 16px rgba(16,185,129,0.32);">
                    ✅ Aprovar Batismo e Enviar Certificado
                  </a>
                </div>
                ` : `
                <div style="text-align:center;margin:20px 0 12px;">
                  <a href="https://supabase.com/dashboard/project/gjuuuknakxnjisgifhzn/editor" target="_blank" style="display:inline-block;background:linear-gradient(135deg,#10b981,#059669);color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;padding:15px 28px;border-radius:12px;">
                    📊 Abrir Tabela no Supabase para Aprovar
                  </a>
                </div>
                `}

                <p style="margin:14px 0 0;font-size:12px;color:#64748b;text-align:center;line-height:1.45;">
                  Ao clicar em aprovar, você verá uma tela de confirmação rápida. Quando confirmar, o nome <strong>${safeChosen}</strong> entra na hora no site e o Certificado Oficial é enviado automaticamente para <strong>${safeEmail}</strong>!
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>`;

  await transporter.sendMail({
    from: `"Mansão dos Cats 🐾" <${GMAIL_USER}>`,
    to: ALERT_EMAIL,
    subject: `🏷️ Novo Batismo: "${chosenName}" para ${catKey} (por ${sponsorName})`,
    html
  });

  return { sent: true };
}

export async function sendSponsorCertificateEmail({
  to,
  sponsorName,
  catKey,
  chosenName,
  gift,
  amount,
  catPhotoUrl
}) {
  const transporter = getTransporter();
  if (!transporter || !isValidEmail(to)) {
    return { sent: false, reason: "not_configured_or_invalid_email" };
  }

  const safeSponsor = escapeHtml(sponsorName);
  const safeChosen = escapeHtml(chosenName || catKey);
  const safeGift = escapeHtml(gift || "Vacinação Completa (2 Doses)");
  const safeAmount = amount ? `R$ ${Number(amount).toFixed(2).replace(".", ",")}` : "R$ 100,00";
  const photo = catPhotoUrl || `${SITE_URL}/assets/logo-mansao-dos-cats.jpg`;
  const logoUrl = `${SITE_URL}/assets/logo-mansao-dos-cats.jpg`;
  const todayStr = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

  const html = `
  <!DOCTYPE html>
  <html lang="pt-BR">
  <body style="margin:0;padding:0;background:#e8f8fa;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#124d56;">
    <table width="100%" cellpadding="0" cellspacing="0" style="padding:30px 12px;">
      <tr>
        <td align="center">
          <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 14px 36px rgba(18,77,86,0.16);border:3px solid #24bdcf;">
            <!-- Header Festivo -->
            <tr>
              <td style="background:linear-gradient(135deg,#1495a4 0%,#24bdcf 65%,#54d8e6 100%);padding:32px 24px 26px;text-align:center;color:#ffffff;">
                <img src="${escapeHtml(logoUrl)}" alt="Mansão dos Cats" width="76" height="76" style="border-radius:50%;border:3px solid #ffffff;display:block;margin:0 auto 12px;object-fit:cover;">
                <div style="font-size:12px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:#fff4bd;">
                  🐾 Campanha Solidária de Natal • Guarujá/SP 🎄
                </div>
                <h1 style="margin:10px 0 6px;font-size:26px;line-height:1.25;">
                  Obrigado de coração, ${safeSponsor}! ❤️
                </h1>
                <p style="margin:0;font-size:15px;opacity:0.95;">
                  Seu Pix foi confirmado e o batismo já está oficializado no portal!
                </p>
              </td>
            </tr>

            <!-- Certificado Oficial Estilizado -->
            <tr>
              <td style="padding:28px 24px;">
                <table width="100%" cellpadding="0" cellspacing="0" style="background:linear-gradient(180deg,#f0fcfd 0%,#ffffff 100%);border:3px double #f59e0b;border-radius:20px;padding:24px 20px;text-align:center;">
                  <tr>
                    <td>
                      <div style="display:inline-block;background:linear-gradient(135deg,#f59e0b,#d97706);color:#ffffff;font-weight:800;font-size:13px;letter-spacing:1px;padding:7px 20px;border-radius:999px;text-transform:uppercase;margin-bottom:18px;">
                        🏆 Certificado Oficial de Batismo & Padrinho Noel
                      </div>

                      <div style="margin:6px auto 16px;">
                        <img src="${escapeHtml(photo)}" alt="${safeChosen}" width="150" height="150" style="border-radius:50%;border:5px solid #f59e0b;object-fit:cover;display:block;margin:0 auto;box-shadow:0 8px 20px rgba(245,158,11,0.28);">
                      </div>

                      <p style="margin:0 0 4px;font-size:14px;color:#475569;font-weight:600;">
                        Certificamos com muito carinho que
                      </p>
                      <div style="font-size:24px;font-weight:900;color:#b45309;margin:4px 0 12px;">
                        🐾 ${safeSponsor} 🐾
                      </div>

                      <p style="margin:0 0 6px;font-size:14px;color:#475569;font-weight:600;">
                        apadrinhou com <strong>${safeGift}</strong> (${safeAmount}) e batizou oficialmente nosso(a) gatinho(a) como:
                      </p>

                      <div style="font-size:32px;font-weight:900;color:#d9383a;margin:8px 0 16px;">
                        ✨ ${safeChosen} ✨
                      </div>

                      <table width="100%" cellpadding="0" cellspacing="0" style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:12px 14px;margin:10px 0 14px;">
                        <tr>
                          <td style="font-size:13px;color:#92400e;line-height:1.5;">
                            Graças ao seu gesto de amor, <strong>${safeChosen}</strong> agora tem um nome lindo e proteção completa com vacinas para seguir saudável rumo a um lar definitivo! 💉❤️
                          </td>
                        </tr>
                      </table>

                      <div style="font-size:12px;color:#64748b;margin-top:8px;">
                        Emitido em ${escapeHtml(todayStr)} • Mansão dos Cats (Guarujá/SP) • @mansaodoscats
                      </div>
                    </td>
                  </tr>
                </table>

                <div style="text-align:center;margin-top:24px;">
                  <a href="${escapeHtml(SITE_URL)}/#gatinhos" target="_blank" style="display:inline-block;background:linear-gradient(135deg,#d9383a,#b91c1c);color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;padding:14px 28px;border-radius:999px;box-shadow:0 6px 18px rgba(217,56,58,0.3);">
                    🐱 Ver ${safeChosen} no Portal da Campanha
                  </a>
                </div>

                <p style="margin:20px 0 0;font-size:13px;color:#64748b;text-align:center;line-height:1.5;">
                  Fique à vontade para tirar um print deste certificado e marcar a gente nos Stories: <strong>@mansaodoscats</strong>! Cada compartilhamento ajuda mais gatinhos resgatados a terem um Natal feliz. 🎄✨
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>`;

  await transporter.sendMail({
    from: `"Mansão dos Cats 🐾" <${GMAIL_USER}>`,
    to: to.trim(),
    subject: `🎉 Certificado Oficial de Batismo: ${chosenName} ganhou um nome graças a você! 🐾❤️`,
    html
  });

  return { sent: true };
}
