/**
 * E-BOOK "GATEIROS DE PRIMEIRA VIAGEM" — MANSÃO DOS CATS
 * Chave Pix Oficial: padrinhogatos@gmail.com
 * Titular: FERNANDA GAGLIANO ALVES
 * Fluxo: Dados + E-mail -> Pix BR Code -> Upload Comprovante -> Alerta e Aprovação com PDF por E-mail
 */

const SUPABASE_URL = "https://gjuuuknakxnjisgifhzn.supabase.co";
const SUPABASE_KEY = "sb_publishable_7AXb42ptkywCM6k4BChrQw_1OUvEmbf";
const RECEIPTS_BUCKET = "comprovantes";
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB
const MIN_EBOOK_AMOUNT = 15;

const ALLOWED_RECEIPT_TYPES = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/pdf": "pdf"
};

const orderState = {
  buyerName: "",
  buyerEmail: "",
  amount: 15,
  receiptFile: null,
  receiptPreviewUrl: null,
  isSubmitting: false
};

let qrcodeInstance = null;
let toastTimer = null;

function sanitizeField(value, maxLen = 80) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function isValidEmail(email) {
  if (typeof email !== "string") return false;
  const trimmed = email.trim();
  return trimmed.length >= 5 && trimmed.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function formatBRL(val) {
  return `R$ ${Number(val || 15).toFixed(2).replace(".", ",")}`;
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function showToast(message) {
  const el = document.getElementById("ebook-toast");
  if (!el) return;
  el.textContent = message;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3400);
}

function copyText(text, btnEl) {
  if (!text) return;
  const done = () => {
    showToast("Copiado! Agora é só colar no app do seu banco 💛");
    if (btnEl) {
      const prev = btnEl.innerHTML;
      btnEl.innerHTML = `<i class="fa-solid fa-check"></i> Copiado!`;
      setTimeout(() => { btnEl.innerHTML = prev; }, 2000);
    }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else {
    fallbackCopy(text, done);
  }
}

function fallbackCopy(text, cb) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand("copy"); } catch (_) {}
  document.body.removeChild(ta);
  if (cb) cb();
}

// =================================================================
// PIX BR CODE (EMV) — PADRÃO BANCO CENTRAL
// =================================================================
function computeCrc16(str) {
  let crc = 0xFFFF;
  for (let c = 0; c < str.length; c++) {
    crc ^= str.charCodeAt(c) << 8;
    for (let i = 0; i < 8; i++) {
      if ((crc & 0x8000) !== 0) {
        crc = (crc << 1) ^ 0x1021;
      } else {
        crc = crc << 1;
      }
      crc &= 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function buildPixPayload(amount, txid = "EBOOKMANSAO") {
  const pixKey = "padrinhogatos@gmail.com";
  const merchantName = "FERNANDA GAGLIANO ALVES";
  const merchantCity = "GUARUJA";
  const formattedAmount = Number(amount || 15).toFixed(2);

  const f = (id, val) => `${id}${String(val.length).padStart(2, "0")}${val}`;

  const gui = f("00", "br.gov.bcb.pix");
  const keyField = f("01", pixKey);
  const accountInfo = f("26", `${gui}${keyField}`);
  const catCode = f("52", "0000");
  const currency = f("53", "986");
  const amountField = f("54", formattedAmount);
  const country = f("58", "BR");
  const nameField = f("59", merchantName.substring(0, 25));
  const cityField = f("60", merchantCity);
  const txidField = f("05", txid.replace(/[^A-Za-z0-9]/g, "").substring(0, 20) || "EBOOKMANSAO");
  const addData = f("62", txidField);

  const raw = `000201${accountInfo}${catCode}${currency}${amountField}${country}${nameField}${cityField}${addData}6304`;
  return `${raw}${computeCrc16(raw)}`;
}

function renderQrCode(payload) {
  const container = document.getElementById("ebook-qrcode");
  if (!container || typeof QRCode === "undefined") return;
  container.innerHTML = "";
  qrcodeInstance = new QRCode(container, {
    text: payload,
    width: 174,
    height: 174,
    colorDark: "#11555f",
    colorLight: "#ffffff",
    correctLevel: QRCode.CorrectLevel.M
  });
}

// =================================================================
// CONTROLE DO MODAL E PASSOS
// =================================================================
function switchStep(stepNum) {
  for (let i = 1; i <= 3; i++) {
    const panel = document.getElementById(`ebook-step-${i}`);
    const dot = document.getElementById(`step-dot-${i}`);
    if (panel) panel.classList.toggle("active", i === stepNum);
    if (dot) {
      dot.classList.remove("active", "done");
      if (i < stepNum) dot.classList.add("done");
      if (i === stepNum) dot.classList.add("active");
    }
  }
}

function openBuyModal() {
  const modal = document.getElementById("ebook-modal");
  if (!modal) return;
  setStep1Error("");
  resetReceiptState();
  switchStep(1);
  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
  setTimeout(() => document.getElementById("buyer-name-input")?.focus(), 120);
}

function closeBuyModal() {
  const modal = document.getElementById("ebook-modal");
  if (!modal) return;
  modal.classList.add("hidden");
  document.body.style.overflow = "auto";
}

function openConfirmedModal(buyerName, buyerEmail) {
  const modal = document.getElementById("ebook-confirmed-modal");
  if (!modal) return;

  const lead = document.getElementById("confirmed-lead-text");
  const note = document.getElementById("confirmed-email-note");

  if (lead) {
    lead.textContent = `Obrigado de coração, ${buyerName}! Recebemos o seu comprovante com segurança e 100% do valor vai ajudar os gatinhos da Mansão dos Cats.`;
  }
  if (note) {
    note.textContent = `Assim que nossa equipe confirmar o Pix rapidinho, o e-book completo "Gateiros de Primeira Viagem" (PDF de 54 páginas) chegará no e-mail ${buyerEmail}!`;
  }

  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";

  if (typeof confetti === "function") {
    confetti({
      particleCount: 90,
      spread: 75,
      origin: { y: 0.62 },
      colors: ["#24bdcf", "#efc86b", "#e6aba8", "#c75a16"]
    });
  }
}

function closeConfirmedModal() {
  const modal = document.getElementById("ebook-confirmed-modal");
  if (!modal) return;
  modal.classList.add("hidden");
  document.body.style.overflow = "auto";
}

function setStep1Error(msg) {
  const el = document.getElementById("step1-error");
  if (!el) return;
  if (!msg) {
    el.textContent = "";
    el.classList.add("hidden");
  } else {
    el.textContent = msg;
    el.classList.remove("hidden");
  }
}

function handleGoToStep2() {
  const nameInput = document.getElementById("buyer-name-input");
  const emailInput = document.getElementById("buyer-email-input");
  const customInput = document.getElementById("custom-ebook-amount");
  const selectedRadio = document.querySelector("input[name='ebook-amount']:checked");

  const buyerName = sanitizeField(nameInput?.value || "", 80);
  const buyerEmail = (emailInput?.value || "").trim().toLowerCase();

  if (buyerName.length < 2) {
    setStep1Error("Por favor, informe o seu nome para prepararmos o seu pedido.");
    nameInput?.focus();
    return;
  }

  if (!isValidEmail(buyerEmail)) {
    setStep1Error("Informe um e-mail válido — é para lá que enviaremos o PDF do e-book!");
    emailInput?.focus();
    return;
  }

  let amount = 15;
  if (selectedRadio) {
    if (selectedRadio.value === "custom") {
      const parsed = parseFloat(String(customInput?.value || "").replace(",", "."));
      if (!Number.isFinite(parsed) || parsed < MIN_EBOOK_AMOUNT) {
        setStep1Error("O valor mínimo solidário do e-book é R$ 15,00.");
        customInput?.focus();
        return;
      }
      amount = Math.min(parsed, 50000);
    } else {
      amount = Math.max(MIN_EBOOK_AMOUNT, parseFloat(selectedRadio.value) || 15);
    }
  }

  setStep1Error("");
  orderState.buyerName = buyerName;
  orderState.buyerEmail = buyerEmail;
  orderState.amount = amount;

  const amountEl = document.getElementById("pix-amount-display");
  const emailLabel = document.getElementById("pix-buyer-email-label");
  const step3Email = document.getElementById("step3-email-confirm");
  const textarea = document.getElementById("ebook-pix-copiacola");

  if (amountEl) amountEl.textContent = formatBRL(amount);
  if (emailLabel) emailLabel.textContent = `Envio para: ${buyerEmail}`;
  if (step3Email) step3Email.textContent = buyerEmail;

  const pixPayload = buildPixPayload(amount, "EBOOKMANSAO");
  if (textarea) textarea.value = pixPayload;
  renderQrCode(pixPayload);

  switchStep(2);
}

// =================================================================
// UPLOAD PRIVADO DO COMPROVANTE (SUPABASE STORAGE: comprovantes/ebook/...)
// =================================================================
function resolveReceiptMeta(file) {
  if (!file) return null;
  const mime = (file.type || "").toLowerCase();
  if (ALLOWED_RECEIPT_TYPES[mime]) {
    return { contentType: mime, ext: ALLOWED_RECEIPT_TYPES[mime] };
  }
  const name = (file.name || "").toLowerCase();
  const extMatch = name.match(/\.(jpg|jpeg|png|webp|heic|heif|pdf)$/);
  if (!extMatch) return null;
  const ext = extMatch[1] === "jpeg" ? "jpg" : extMatch[1];
  const fallbackMime = ext === "pdf" ? "application/pdf" : `image/${ext === "jpg" ? "jpeg" : ext}`;
  return { contentType: fallbackMime, ext };
}

function setUploadStatus(msg, type = "error") {
  const el = document.getElementById("ebook-upload-status");
  if (!el) return;
  if (!msg) {
    el.textContent = "";
    el.className = "upload-status hidden";
    return;
  }
  el.textContent = msg;
  el.className = `upload-status ${type}`;
}

function resetReceiptState() {
  if (orderState.receiptPreviewUrl && orderState.receiptPreviewUrl.startsWith("blob:")) {
    URL.revokeObjectURL(orderState.receiptPreviewUrl);
  }
  orderState.receiptFile = null;
  orderState.receiptPreviewUrl = null;

  const fileInput = document.getElementById("ebook-receipt-input");
  const dropzone = document.getElementById("ebook-dropzone");
  const preview = document.getElementById("ebook-receipt-preview");
  const previewImg = document.getElementById("ebook-preview-img");
  const previewPdf = document.getElementById("ebook-preview-pdf");
  const submitBtn = document.getElementById("btn-submit-ebook-order");

  if (fileInput) fileInput.value = "";
  if (dropzone) dropzone.classList.remove("hidden");
  if (preview) preview.classList.add("hidden");
  if (previewImg) {
    previewImg.src = "";
    previewImg.classList.add("hidden");
  }
  if (previewPdf) previewPdf.classList.add("hidden");
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> Enviar Comprovante e Pedir E-book`;
  }
  setUploadStatus("");
}

function handleFileSelected(file) {
  setUploadStatus("");
  const meta = resolveReceiptMeta(file);
  if (!meta) {
    setUploadStatus("Formato não aceito. Envie uma foto (JPG, PNG, WEBP, HEIC) ou PDF.", "error");
    return;
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    setUploadStatus("O arquivo passou de 5 MB. Tente enviar um print mais leve!", "error");
    return;
  }

  if (orderState.receiptPreviewUrl && orderState.receiptPreviewUrl.startsWith("blob:")) {
    URL.revokeObjectURL(orderState.receiptPreviewUrl);
  }
  orderState.receiptFile = file;

  const dropzone = document.getElementById("ebook-dropzone");
  const preview = document.getElementById("ebook-receipt-preview");
  const previewImg = document.getElementById("ebook-preview-img");
  const previewPdf = document.getElementById("ebook-preview-pdf");
  const nameEl = document.getElementById("ebook-file-name");
  const sizeEl = document.getElementById("ebook-file-size");
  const submitBtn = document.getElementById("btn-submit-ebook-order");

  if (nameEl) nameEl.textContent = file.name || "comprovante";
  if (sizeEl) sizeEl.textContent = formatFileSize(file.size);

  if (meta.contentType === "application/pdf") {
    orderState.receiptPreviewUrl = null;
    previewImg?.classList.add("hidden");
    previewPdf?.classList.remove("hidden");
  } else {
    const objUrl = URL.createObjectURL(file);
    orderState.receiptPreviewUrl = objUrl;
    if (previewImg) {
      previewImg.src = objUrl;
      previewImg.classList.remove("hidden");
    }
    previewPdf?.classList.add("hidden");
  }

  dropzone?.classList.add("hidden");
  preview?.classList.remove("hidden");
  if (submitBtn) submitBtn.disabled = false;
  showToast("Comprovante anexado! Agora clique em Enviar Comprovante 💌");
}

async function uploadEbookReceiptToSupabase(file) {
  const meta = resolveReceiptMeta(file);
  if (!meta) throw new Error("Formato inválido. Envie uma imagem ou PDF.");
  if (file.size > MAX_RECEIPT_BYTES) throw new Error("Arquivo acima de 5 MB.");

  const randomHex = Array.from(crypto.getRandomValues(new Uint8Array(6)))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
  const storagePath = `ebook/${Date.now()}_${randomHex}.${meta.ext}`;

  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${RECEIPTS_BUCKET}/${storagePath}`, {
    method: "POST",
    headers: {
      "apikey": SUPABASE_KEY,
      "Authorization": `Bearer ${SUPABASE_KEY}`,
      "Content-Type": meta.contentType,
      "x-upsert": "false"
    },
    body: file
  });

  if (!res.ok) {
    throw new Error("Não foi possível enviar o comprovante agora. Tente novamente em instantes.");
  }

  return storagePath;
}

async function submitEbookOrder() {
  if (orderState.isSubmitting) return;
  if (!orderState.receiptFile) {
    setUploadStatus("Por favor, anexe o print ou PDF do comprovante do Pix.", "error");
    return;
  }

  const submitBtn = document.getElementById("btn-submit-ebook-order");
  const backBtn = document.getElementById("btn-back-step-2");

  orderState.isSubmitting = true;
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Enviando pedido...`;
  }
  if (backBtn) backBtn.disabled = true;
  setUploadStatus("Enviando seu comprovante com segurança...", "info");

  try {
    const receiptPath = await uploadEbookReceiptToSupabase(orderState.receiptFile);

    const apiRes = await fetch("/api/ebook-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        buyerName: orderState.buyerName,
        buyerEmail: orderState.buyerEmail,
        amount: orderState.amount,
        receiptPath
      })
    });

    const data = await apiRes.json().catch(() => null);
    if (!apiRes.ok || !data || !data.ok) {
      throw new Error(data?.message || "Erro ao registrar pedido. Tente novamente em instantes.");
    }

    closeBuyModal();
    openConfirmedModal(orderState.buyerName, orderState.buyerEmail);
    showToast("Pedido enviado com sucesso! Fique de olho no seu e-mail 💌🐾");
  } catch (err) {
    console.error("Erro ao enviar pedido do e-book:", err);
    setUploadStatus(err.message || "Erro ao enviar comprovante. Tente novamente.", "error");
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> Tentar Enviar Novamente`;
    }
  } finally {
    orderState.isSubmitting = false;
    if (backBtn) backBtn.disabled = false;
  }
}

// =================================================================
// INICIALIZAÇÃO DE EVENTOS
// =================================================================
document.addEventListener("DOMContentLoaded", () => {
  // Todos os botões CTA abrem o modal de compra
  document.querySelectorAll("[data-open-buy]").forEach(btn => {
    btn.addEventListener("click", openBuyModal);
  });

  // Fechar modais
  document.getElementById("btn-close-ebook-modal")?.addEventListener("click", closeBuyModal);
  document.getElementById("btn-close-confirmed")?.addEventListener("click", closeConfirmedModal);
  document.getElementById("btn-done-confirmed")?.addEventListener("click", closeConfirmedModal);

  document.getElementById("ebook-modal")?.addEventListener("click", (e) => {
    if (e.target.id === "ebook-modal") closeBuyModal();
  });
  document.getElementById("ebook-confirmed-modal")?.addEventListener("click", (e) => {
    if (e.target.id === "ebook-confirmed-modal") closeConfirmedModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeBuyModal();
      closeConfirmedModal();
    }
  });

  // Seleção de valor solidário
  const amountCards = document.querySelectorAll(".amount-option");
  const customInput = document.getElementById("custom-ebook-amount");
  amountCards.forEach(card => {
    card.addEventListener("click", () => {
      const radio = card.querySelector("input[type='radio']");
      if (!radio) return;
      radio.checked = true;
      amountCards.forEach(c => c.classList.remove("selected"));
      card.classList.add("selected");
      if (customInput) {
        const isCustom = radio.value === "custom";
        customInput.disabled = !isCustom;
        if (isCustom) customInput.focus();
      }
    });
  });

  // Navegação dos passos
  document.getElementById("btn-ebook-step-2")?.addEventListener("click", handleGoToStep2);
  document.getElementById("btn-back-step-1")?.addEventListener("click", () => switchStep(1));
  document.getElementById("btn-ebook-step-3")?.addEventListener("click", () => switchStep(3));
  document.getElementById("btn-back-step-2")?.addEventListener("click", () => switchStep(2));
  document.getElementById("btn-submit-ebook-order")?.addEventListener("click", submitEbookOrder);

  // Botões de copiar Pix
  document.getElementById("btn-copy-pix-key")?.addEventListener("click", (e) => {
    copyText("padrinhogatos@gmail.com", e.currentTarget);
  });
  document.getElementById("btn-copy-pix-code")?.addEventListener("click", (e) => {
    const ta = document.getElementById("ebook-pix-copiacola");
    if (ta) copyText(ta.value, e.currentTarget);
  });

  // Upload de comprovante (click + drag & drop)
  const dropzone = document.getElementById("ebook-dropzone");
  const fileInput = document.getElementById("ebook-receipt-input");
  const changeBtn = document.getElementById("btn-change-ebook-file");

  dropzone?.addEventListener("click", () => fileInput?.click());
  dropzone?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput?.click();
    }
  });
  changeBtn?.addEventListener("click", () => fileInput?.click());
  fileInput?.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleFileSelected(file);
  });

  ["dragenter", "dragover"].forEach(evt => {
    dropzone?.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
  });
  ["dragleave", "drop"].forEach(evt => {
    dropzone?.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    });
  });
  dropzone?.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files && e.dataTransfer.files[0];
    if (file) handleFileSelected(file);
  });
});
