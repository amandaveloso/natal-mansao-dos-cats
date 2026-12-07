/**
 * NATAL MANSÃO DOS CATS - GUARUJÁ/SP 🐾🎄
 * Chave Pix Oficial: padrinhogatos@gmail.com
 * Titular da Conta: FERNANDA GAGLIANO ALVES
 * Instagram: https://www.instagram.com/mansaodoscats/
 */

// =================================================================
// 1. DADOS DOS GATINHOS & CONEXÃO COM GOOGLE SHEETS EM TEMPO REAL
// =================================================================
// Planilha Oficial da Campanha:
const GOOGLE_SHEETS_CSV_URL = "https://docs.google.com/spreadsheets/d/1vAGwYnNTb5Moai2OmlGK8pNMdQvZbxtlDKEPJ9Ly_2s/gviz/tq?tqx=out:csv";

// Armazenamento Oficial em Nuvem dos Padrinhos e Comprovantes Privados (Supabase):
const SUPABASE_URL = "https://gjuuuknakxnjisgifhzn.supabase.co";
const SUPABASE_KEY = "sb_publishable_7AXb42ptkywCM6k4BChrQw_1OUvEmbf";
const SUPABASE_RECEIPTS_BUCKET = "comprovantes";
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_RECEIPT_TYPES = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/pdf": "pdf"
};

// Helper de Higienização de Segurança (Prevenção contra XSS)
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Mapa de resolução direta para links de páginas do ImgBB (ibb.co -> i.ibb.co)
const IMGBB_DIRECT_MAP = {
  "5gFjLrcH": "https://i.ibb.co/W4tzfkKJ/Rosinha.png",
  "kVXK7c18": "https://i.ibb.co/gbJy2gVT/Oliver-e-Amora.png",
  "B5cDwPQk": "https://i.ibb.co/nN62R0Yp/Aurora.png",
  "7JpKWYV7": "https://i.ibb.co/KjsWq07C/Spike.png",
  "dw0gv41H": "https://i.ibb.co/MxD6HkWJ/Carol.png",
  "QFxhhsSD": "https://i.ibb.co/hRTrrpQY/Panda.png",
  "6cZp076d": "https://i.ibb.co/ZRJwzpyZ/Bruno-Mars.png"
};

// Helper para gerar caminhos locais candidatos no repositório (fotos gatos/ e assets/gatos/)
function getLocalPhotoCandidates(catName) {
  if (!catName || typeof catName !== "string") return [];
  const trimmed = catName.trim();
  if (!trimmed) return [];

  const nameVariants = [trimmed];
  const lower = trimmed.toLowerCase();
  if (lower !== trimmed) nameVariants.push(lower);
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  if (!nameVariants.includes(capitalized)) nameVariants.push(capitalized);

  const folders = ["fotos gatos", "assets/gatos"];
  const exts = ["jpeg", "jpg", "png", "webp"];
  const candidates = [];

  for (const folder of folders) {
    for (const variant of nameVariants) {
      for (const ext of exts) {
        const candidate = encodeURI(`${folder}/${variant}.${ext}`);
        if (!candidates.includes(candidate)) {
          candidates.push(candidate);
        }
      }
    }
  }
  return candidates;
}

// Fallback em cascata para imagens dos gatinhos (testa automaticamente .jpg, .png, .jpeg, .webp nas pastas do GitHub)
function handleCatImageError(imgEl, catId) {
  if (!imgEl) return;
  const cat = catsList.find(c => c.id === catId);
  const catName = cat ? cat.name : (imgEl.alt || "");
  const candidates = getLocalPhotoCandidates(catName);

  const nextIdx = parseInt(imgEl.dataset.fallbackIdx || "0", 10);
  const currentSrc = imgEl.getAttribute("src") || "";

  // Pular candidatos iguais ao que acabou de falhar
  let idx = nextIdx;
  const safeDecode = (s) => { try { return decodeURI(s); } catch { return s; } };
  while (idx < candidates.length && (candidates[idx] === currentSrc || safeDecode(candidates[idx]) === safeDecode(currentSrc))) {
    idx++;
  }

  if (idx < candidates.length) {
    imgEl.dataset.fallbackIdx = String(idx + 1);
    imgEl.src = candidates[idx];
  } else {
    imgEl.onerror = null;
    imgEl.src = "assets/logo-mansao-dos-cats.jpg";
  }
}

// Quando uma foto carrega com sucesso, atualiza cat.photo e aplica o fundo desfocado harmônico no card
function handleCatImageLoad(imgEl, catId) {
  if (!imgEl || !imgEl.getAttribute("src")) return;
  const loadedSrc = imgEl.getAttribute("src");
  if (loadedSrc === "assets/logo-mansao-dos-cats.jpg") return;

  const media = imgEl.closest(".cat-card-media");
  if (media) {
    const safeBgUrl = loadedSrc.replace(/["\\]/g, "\\$&");
    media.style.setProperty("--cat-photo-bg", `url("${safeBgUrl}")`);
  }

  const cat = catsList.find(c => c.id === catId);
  if (cat && cat.photo !== loadedSrc) {
    cat.photo = loadedSrc;
  }
}

// Lightbox de visualização expandida da foto inteira do gatinho
function openPhotoLightbox(catId) {
  const cat = catsList.find(c => c.id === catId);
  if (!cat) return;

  const lightbox = document.getElementById("photo-lightbox");
  const img = document.getElementById("lightbox-img");
  const nameEl = document.getElementById("lightbox-cat-name");
  const ageEl = document.getElementById("lightbox-cat-age");
  if (!lightbox || !img) return;

  const displayName = getCatDisplayName(cat);
  img.src = cat.photo || "assets/logo-mansao-dos-cats.jpg";
  img.alt = displayName;
  if (nameEl) nameEl.textContent = (cat.isUnnamed && !cat.chosenName) ? "✨ Aguardando seu nome!" : displayName;
  if (ageEl) ageEl.textContent = cat.age || "";

  lightbox.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closePhotoLightbox() {
  const lightbox = document.getElementById("photo-lightbox");
  if (!lightbox || lightbox.classList.contains("hidden")) return;
  lightbox.classList.add("hidden");
  document.body.style.overflow = "auto";
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closePhotoLightbox();
    closeMatchModal();
  }
});

// Helper para converter links do Google Drive, GitHub, ImgBB e arquivos locais para imagem direta com validação de protocolo
function formatPhotoUrl(url, catName = "") {
  const defaultLocal = catName ? getLocalPhotoCandidates(catName)[0] : "assets/logo-mansao-dos-cats.jpg";
  if (!url || typeof url !== "string") return defaultLocal || "assets/logo-mansao-dos-cats.jpg";
  const trimmed = url.trim();
  if (!trimmed) return defaultLocal || "assets/logo-mansao-dos-cats.jpg";

  // Se a pessoa digitou apenas o nome do arquivo (ex: "Kyara.jpg" ou "Mingau.png")
  if (/^[a-zA-Z0-9À-ÿ _.-]+\.(jpg|jpeg|png|webp|gif)$/i.test(trimmed)) {
    return encodeURI(`fotos gatos/${trimmed}`);
  }

  // Se já for caminho relativo válido no repositório (assets/ ou fotos gatos/)
  if (/^(assets\/|fotos gatos\/|fotos%20gatos\/)/i.test(trimmed)) {
    try { return encodeURI(decodeURI(trimmed)); } catch { return encodeURI(trimmed); }
  }

  // Prevenção contra injeção de esquemas maliciosos (javascript:, data:text/html, etc.)
  if (!/^https?:\/\/|^data:image\//i.test(trimmed)) {
    return defaultLocal || "assets/logo-mansao-dos-cats.jpg";
  }

  // Se for link de página do GitHub (github.com/.../blob/... -> raw.githubusercontent.com/...)
  const ghBlobMatch = trimmed.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
  if (ghBlobMatch) {
    return `https://raw.githubusercontent.com/${ghBlobMatch[1]}/${ghBlobMatch[2]}/${ghBlobMatch[3]}`;
  }

  // Se já for imagem direta i.ibb.co
  if (trimmed.includes("i.ibb.co")) {
    return trimmed;
  }

  // Se for link de página do ImgBB (ex: https://ibb.co/5gFjLrcH)
  const ibbMatch = trimmed.match(/ibb\.co\/([a-zA-Z0-9]+)/);
  if (ibbMatch && ibbMatch[1]) {
    if (IMGBB_DIRECT_MAP[ibbMatch[1]]) {
      return IMGBB_DIRECT_MAP[ibbMatch[1]];
    }
    // Link ibb.co sem "i." é uma página HTML, não uma imagem direta — usa a foto local do GitHub pelo nome do gatinho!
    if (defaultLocal) {
      return defaultLocal;
    }
  }

  // Se for link do Google Drive (file/d/... ou id=...)
  const driveMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || trimmed.match(/id=([a-zA-Z0-9_-]+)/);
  if (driveMatch && driveMatch[1]) {
    return `https://drive.google.com/thumbnail?id=${driveMatch[1]}&sz=w1000`;
  }

  // Se for link do Dropbox
  if (trimmed.includes("dropbox.com")) {
    return trimmed.replace("dl=0", "raw=1");
  }
  return trimmed;
}

// Gatinhos Reais da Mansão dos Cats (vindos da Planilha Oficial)
const defaultCatsData = [
  {
    id: 1,
    name: "Rosinha",
    age: "3 anos",
    category: "aguardando",
    type: "adulto",
    tags: ["Carinhosa", "Gosta de Colo", "Aceita Pets"],
    photo: "https://i.ibb.co/W4tzfkKJ/Rosinha.png",
    bio: "Rosinha, essa doçura de gata! Castrada, aceita outros pets e ama um colinho e muito carinho.",
    sponsorsCount: 0,
    sponsors: []
  },
  {
    id: 2,
    name: "Oliver e Amora",
    age: "3 anos",
    category: "aguardando",
    type: "adulto",
    tags: ["Dupla de Irmãos", "Carinhosos", "Dóceis"],
    photo: "https://i.ibb.co/gbJy2gVT/Oliver-e-Amora.png",
    bio: "Dois gatinhos adultos cheios de amor e carinho, que vão encher o seu dia de alegria! Podem ser adotados juntos ou separados.",
    sponsorsCount: 0,
    sponsors: []
  },
  {
    id: 3,
    name: "Aurora",
    age: "Entre 4 e 6 anos",
    category: "aguardando",
    type: "adulto",
    tags: ["Calma", "Sossegada", "Companheira"],
    photo: "https://i.ibb.co/nN62R0Yp/Aurora.png",
    bio: "Aurora foi resgatada durante a desapropriação de Carapicuíba junto com seus 6 filhotes. Ela cuidou deles e agora espera a sua vez de ter um lar!",
    sponsorsCount: 0,
    sponsors: []
  },
  {
    id: 4,
    name: "Spike",
    age: "5 anos",
    category: "aguardando",
    type: "adulto",
    tags: ["Calmo", "Derrete de Carinho", "Fiv/Felv -"],
    photo: "https://i.ibb.co/KjsWq07C/Spike.png",
    bio: "Spike parece sério, mas quando ganha carinho se derrete como sorvete! Castrado, testado FIV/FELV negativos e pronto para ser o seu melhor amigo.",
    sponsorsCount: 0,
    sponsors: []
  },
  {
    id: 5,
    name: "Carol",
    age: "1 ano",
    category: "aguardando",
    type: "adulto",
    tags: ["Dócil", "Carinhosa", "Companheira"],
    photo: "https://i.ibb.co/MxD6HkWJ/Carol.png",
    bio: "Extremamente dócil, carinhosa e daquelas que adoram estar por perto oferecendo companhia. Já castrada e convive muito bem com outros pets.",
    sponsorsCount: 0,
    sponsors: []
  },
  {
    id: 6,
    name: "Panda",
    age: "1 ano",
    category: "aguardando",
    type: "adulto",
    tags: ["Tímida", "Doce", "Cheia de Afeto"],
    photo: "https://i.ibb.co/hRTrrpQY/Panda.png",
    bio: "Basta um pouco de carinho para descobrir uma gatinha doce e delicada. Castrada, FIV/FELV negativa e pronta para uma família amorosa.",
    sponsorsCount: 0,
    sponsors: []
  },
  {
    id: 7,
    name: "Bruno Mars",
    age: "1 ano e 8 meses",
    category: "aguardando",
    type: "adulto",
    tags: ["Lindo", "Dócil", "Fiv/Felv -"],
    photo: "https://i.ibb.co/ZRJwzpyZ/Bruno-Mars.png",
    bio: "Resgatado com apenas 10 dias em uma caixa de papelão. Hoje é um gatinho lindo, dócil, castrado e com exames FIV/FELV negativos.",
    sponsorsCount: 0,
    sponsors: []
  },
  {
    id: 8,
    name: "Norton",
    age: "3 anos",
    category: "aguardando",
    type: "adulto",
    tags: ["Amassa Pãozinho", "Curador", "Fiel"],
    photo: "assets/gatos/Norton.png",
    bio: "Amassa pãozinho na cabeça e pescoço, abraça e ronrona olhando nos olhos. Um companheiro incrível que prefere ser o filhote único da casa!",
    sponsorsCount: 0,
    sponsors: []
  }
];

// Limpeza de versões e testes anteriores para sincronizar 100% puro com o Supabase oficial
localStorage.removeItem("mansao_cats_data");
localStorage.removeItem("mansao_cats_data_v2");
localStorage.removeItem("mansao_cats_data_v3");
localStorage.removeItem("mansao_cats_data_v4");

if (localStorage.getItem("mansao_supabase_synced_v1") !== "true") {
  localStorage.removeItem("mansao_cats_sponsors_map");
  localStorage.removeItem("mansao_cats_data_v5");
  localStorage.setItem("mansao_supabase_synced_v1", "true");
}

// Carregar gatos do LocalStorage v5
let catsList = loadCatsData();

function loadCatsData() {
  const saved = localStorage.getItem("mansao_cats_data_v5");
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      return parsed.map(c => ({
        ...c,
        sponsors: Array.isArray(c.sponsors) ? c.sponsors : [],
        sponsorsCount: Array.isArray(c.sponsors) ? c.sponsors.length : (c.sponsorsCount || 0)
      }));
    } catch (e) {
      console.warn("Erro ao ler localStorage v5", e);
    }
  }
  return defaultCatsData;
}

function saveCatsData() {
  localStorage.setItem("mansao_cats_data_v5", JSON.stringify(catsList));
}

// Estado da Sessão Atual de Doação
let currentSponsorship = {
  cat: null,
  giftName: "Sachê Delícia de Natal",
  amount: 15.00,
  sponsorName: "",
  sponsorEmail: "",
  chosenName: "",
  message: "",
  receiptFile: null,
  receiptPreviewUrl: null
};

// Nome de exibição do gatinho (considera gatinhos sem nome e batismo aprovado!)
function getCatDisplayName(cat) {
  if (!cat) return "Gatinho";
  if (cat.isUnnamed) {
    return cat.chosenName ? cat.chosenName : "Aguardando seu nome";
  }
  return cat.name;
}

function sortCatsAlphabetically(arr) {
  return [...arr].sort((a, b) =>
    getCatDisplayName(a).localeCompare(getCatDisplayName(b), "pt-BR", { sensitivity: "base" })
  );
}

// =================================================================
// DETECÇÃO & NORMALIZAÇÃO DE COR / PELAGEM (COLUNA 'cor' DA PLANILHA)
// =================================================================
const COLOR_PATTERNS = [
  { key: "frajola", label: "Frajola", regex: /\b(frajol\w*|preto\s*e\s*branc\w*|branc\w*\s*e\s*pret\w*|p&b|bicolor)\b/i },
  { key: "tricolor", label: "Escaminha / Tricolor", regex: /\b(escaminh\w*|escama|tricolor|calico|tartaruga|malhad\w*|mesclad\w*)\b/i },
  { key: "siames", label: "Siamês", regex: /\b(siames\w*|siam[eê]s\w*|lynx)\b/i },
  { key: "tigrado", label: "Tigrado", regex: /\b(tigrad\w*|rajad\w*|listrad\w*|tabby)\b/i },
  { key: "laranja", label: "Laranja", regex: /\b(laranj\w*|ruiv\w*|amarel\w*|caramel\w*|dourad\w*)\b/i },
  { key: "cinza", label: "Cinza", regex: /\b(cinz\w*|azulad\w*|prata|chumbo|grafite)\b/i },
  { key: "preto", label: "Preto", regex: /\b(pret\w*|negr\w*|panter\w*)\b/i },
  { key: "branco", label: "Branco", regex: /\b(branc\w*|albin\w*)\b/i }
];

function extractCatColors(rawColor = "", tags = [], bio = "") {
  const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const cleanRaw = String(rawColor || "").replace(/^["']|["']$/g, "").trim();

  // 1. Prioridade absoluta: coluna 'cor' da planilha Google Sheets!
  if (cleanRaw) {
    const text = norm(cleanRaw);
    const matched = [];
    for (const entry of COLOR_PATTERNS) {
      if (entry.regex.test(text)) matched.push(entry.key);
    }
    return {
      colorLabel: cleanRaw,
      colorKeys: matched.length ? matched : [text.split(/[,;/]/)[0].trim()].filter(Boolean)
    };
  }

  // 2. Fallback suave enquanto a coluna 'cor' ainda não foi preenchida para todos:
  //    procura termos de pelagem já presentes nas tags ou na bio
  const fallbackText = norm(`${Array.isArray(tags) ? tags.join(" ") : ""} ${bio || ""}`);
  const matched = [];
  for (const entry of COLOR_PATTERNS) {
    if (entry.regex.test(fallbackText)) matched.push(entry.key);
  }
  // Evita classificar um Frajola (preto e branco) erroneamente também como só preto/branco se veio do fallback
  const deduped = matched.includes("frajola")
    ? matched.filter(k => k !== "preto" && k !== "branco")
    : matched;
  return {
    colorLabel: "",
    colorKeys: deduped
  };
}

// Estado unificado dos filtros + paginação suave (12 gatinhos por lote)
const CATS_PAGE_SIZE = 12;
const filterState = {
  search: "",
  category: "all",
  color: "all",
  visibleCount: CATS_PAGE_SIZE
};

let lastMatchCatIds = [];
let currentMatchCat = null;

// =================================================================
// 2. INICIALIZAÇÃO DA APLICAÇÃO & SINCRONIZAÇÃO EM TEMPO REAL
// =================================================================
document.addEventListener("DOMContentLoaded", () => {
  initSnow();
  catsList.forEach(c => {
    if (!Array.isArray(c.colorKeys)) {
      const col = extractCatColors(c.colorLabel || "", c.tags, c.bio);
      c.colorLabel = col.colorLabel;
      c.colorKeys = col.colorKeys;
    }
  });
  applyAllFilters(true);
  updateStats();
  updateHeroMosaic();
  renderRecentlyNamedStrip();
  setupEventListeners();
  setupQrCode();

  // 1. Sincronizar primeiro os padrinhos salvos na nuvem (visíveis em todos os dispositivos)
  syncSponsorsFromCloud();

  // 2. Sincronizar automaticamente os gatinhos com a Planilha Google
  fetchCatsFromGoogleSheets();
});

// Sincronização em tempo real dos Padrinhos APROVADOS com o Supabase (Cross-Device)
async function syncSponsorsFromCloud() {
  if (!SUPABASE_URL || !SUPABASE_KEY) return;
  try {
    const headers = {
      "apikey": SUPABASE_KEY,
      "Authorization": `Bearer ${SUPABASE_KEY}`
    };

    // Tenta buscar com status e chosen_name; se as colunas novas ainda não existirem, faz fallback suave
    let res = await fetch(
      `${SUPABASE_URL}/rest/v1/sponsors?select=cat_key,sponsor_name,gift,created_at,status,chosen_name&order=created_at.desc`,
      { headers, cache: "no-store" }
    );
    if (res.status === 400) {
      res = await fetch(
        `${SUPABASE_URL}/rest/v1/sponsors?select=cat_key,sponsor_name,gift,created_at&order=created_at.desc`,
        { headers, cache: "no-store" }
      );
    }
    if (!res.ok) throw new Error("Status " + res.status);
    const rows = await res.json();

    // Organizar apenas padrinhos APROVADOS por gatinho (linhas pendentes ficam ocultas até validação!)
    const cloudMap = {};
    const chosenNameMap = {};
    if (Array.isArray(rows)) {
      rows.forEach(r => {
        if (r.status && r.status !== "aprovado") return;
        const catKey = (r.cat_key || "").toLowerCase().trim();
        if (!catKey) return;
        if (!cloudMap[catKey]) cloudMap[catKey] = [];
        cloudMap[catKey].push({
          name: r.sponsor_name,
          gift: r.gift || "Presente de Natal",
          date: r.created_at,
          chosenName: r.chosen_name || null
        });
        if (r.chosen_name && !chosenNameMap[catKey]) {
          chosenNameMap[catKey] = {
            chosenName: r.chosen_name,
            namedBy: r.sponsor_name
          };
        }
      });
    }

    // Atualizar o cache local fielmente com o estado aprovado do banco Supabase
    localStorage.setItem("mansao_cats_sponsors_map", JSON.stringify(cloudMap));

    // Aplicar a lista exata do Supabase em todos os gatinhos
    catsList.forEach(cat => {
      const catKey = cat.name.toLowerCase().trim();
      const currentList = cloudMap[catKey] || [];
      cat.sponsors = currentList;
      cat.sponsorsCount = currentList.length;
      if (chosenNameMap[catKey]) {
        cat.chosenName = chosenNameMap[catKey].chosenName;
        cat.namedBy = chosenNameMap[catKey].namedBy;
      } else {
        cat.chosenName = null;
        cat.namedBy = null;
      }
    });

    saveCatsData();
    applyAllFilters(false);
    updateStats();
    updateHeroMosaic();
    renderRecentlyNamedStrip();
    console.log("🌟 Padrinhos aprovados sincronizados do Supabase com sucesso!");
  } catch (err) {
    console.warn("Supabase indisponível no momento, utilizando cache local:", err);
  }
}

// Sanitização de campos enviados ao banco de dados (tamanho e caracteres de controle)
function sanitizeSponsorField(value, maxLen = 80, fallback = "") {
  if (typeof value !== "string") return fallback;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

// Determinar MIME type e extensão seguros do arquivo de comprovante
function resolveReceiptFileMeta(file) {
  if (!file) return null;
  const rawType = (file.type || "").toLowerCase().trim();
  if (ALLOWED_RECEIPT_TYPES[rawType]) {
    const normalizedType = rawType === "image/jpg" ? "image/jpeg" : rawType;
    return { contentType: normalizedType, ext: ALLOWED_RECEIPT_TYPES[rawType] };
  }
  const extMatch = (file.name || "").toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : "";
  const extToMime = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    heic: "image/heic",
    heif: "image/heif",
    pdf: "application/pdf"
  };
  if (extToMime[ext]) {
    return { contentType: extToMime[ext], ext: ext === "jpeg" ? "jpg" : ext };
  }
  return null;
}

// Enviar comprovante de Pix para o bucket PRIVADO 'comprovantes' no Supabase Storage
async function uploadReceiptToSupabase(catKey, file) {
  if (!SUPABASE_URL || !SUPABASE_KEY || !file) {
    throw new Error("Arquivo do comprovante ausente.");
  }

  const meta = resolveReceiptFileMeta(file);
  if (!meta) {
    throw new Error("Formato inválido. Envie uma foto (JPG, PNG, WEBP, HEIC) ou PDF.");
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    throw new Error("Arquivo muito grande. O tamanho máximo é 5 MB.");
  }

  const catSlug = sanitizeSponsorField(catKey, 40, "gatinho")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "gatinho";

  const randomHex = Array.from(crypto.getRandomValues(new Uint8Array(6)))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
  const storagePath = `${catSlug}/${Date.now()}_${randomHex}.${meta.ext}`;

  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${SUPABASE_RECEIPTS_BUCKET}/${storagePath}`, {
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
    let errText = "";
    try { errText = await res.text(); } catch {}
    console.warn("Falha no upload do comprovante:", res.status, errText);
    throw new Error("Não foi possível enviar o comprovante agora. Tente novamente em instantes.");
  }

  return storagePath;
}

// Salvar apadrinhamento no Supabase (usado como fallback de segurança caso a API fique indisponível)
async function saveSponsorshipToCloud(catKey, newSponsor, receiptPath = null, extra = {}) {
  if (!SUPABASE_URL || !SUPABASE_KEY) return { ok: false };

  const cleanCatKey = sanitizeSponsorField(catKey, 60).toLowerCase();
  const isKnownCat = catsList.some(c => c.name.toLowerCase().trim() === cleanCatKey);
  if (!cleanCatKey || !isKnownCat) {
    console.warn("Tentativa de envio para gatinho inválido bloqueada:", cleanCatKey);
    return { ok: false };
  }

  const cleanSponsor = {
    name: sanitizeSponsorField(newSponsor?.name, 80, "Padrinho Noel"),
    gift: sanitizeSponsorField(newSponsor?.gift, 80, "Presente de Natal")
  };

  try {
    // Inserir linha diretamente no banco Supabase (Prefer: return=minimal para respeitar RLS de linhas pendentes)
    const payload = {
      cat_key: cleanCatKey,
      sponsor_name: cleanSponsor.name,
      gift: cleanSponsor.gift,
      status: extra.status || "pendente"
    };
    if (receiptPath) payload.receipt_path = receiptPath;
    if (extra.amount) payload.amount = extra.amount;
    if (extra.chosenName) payload.chosen_name = extra.chosenName;
    if (extra.aiNotes) payload.ai_notes = extra.aiNotes;

    const res = await fetch(`${SUPABASE_URL}/rest/v1/sponsors`, {
      method: "POST",
      headers: {
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "return=minimal"
      },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      console.log(`✅ Registro de ${cleanSponsor.name} para ${cleanCatKey} salvo no Supabase (${payload.status})!`);
      return { ok: true };
    } else {
      console.warn("Aviso ao salvar no Supabase:", res.status);
      return { ok: false, status: res.status };
    }
  } catch (err) {
    console.warn("Erro ao enviar padrinho para o Supabase:", err);
    return { ok: false };
  }
}

// Sincronização automática com a Planilha Google da Mansão dos Cats
async function fetchCatsFromGoogleSheets() {
  if (!GOOGLE_SHEETS_CSV_URL) return;
  try {
    const res = await fetch(GOOGLE_SHEETS_CSV_URL);
    if (!res.ok) throw new Error("Status " + res.status);
    const text = await res.text();
    const parsed = parseCsvText(text);
    if (parsed && parsed.length > 0) {
      // Manter os padrinhos salvos pelo nome de cada gatinho
      const savedSponsors = JSON.parse(localStorage.getItem("mansao_cats_sponsors_map") || "{}");
      catsList = parsed.map(c => {
        const catKey = c.name.toLowerCase().trim();
        const catSponsors = savedSponsors[catKey] || (c.sponsors || []);
        return {
          ...c,
          sponsors: catSponsors,
          sponsorsCount: catSponsors.length
        };
      });
      saveCatsData();
      applyAllFilters(false);
      updateStats();
      updateHeroMosaic();
      renderRecentlyNamedStrip();
      console.log(`✨ ${catsList.length} gatinhos sincronizados da Planilha Google da Mansão dos Cats!`);

      // Sincronizar padrinhos da nuvem após sincronizar lista da planilha
      syncSponsorsFromCloud();
    }
  } catch (err) {
    console.warn("Usando dados locais de gatinhos (offline ou fallback):", err);
  }
}

// Efeito de Neve Suave
function initSnow() {
  const container = document.getElementById("snow-container");
  if (!container) return;
  const snowflakesCount = window.innerWidth < 768 ? 20 : 40;
  const snowflakeChars = ["❄", "❅", "🐾", "•", "✨"];

  for (let i = 0; i < snowflakesCount; i++) {
    const flake = document.createElement("div");
    flake.className = "snowflake";
    flake.textContent = snowflakeChars[Math.floor(Math.random() * snowflakeChars.length)];
    flake.style.left = `${Math.random() * 100}vw`;
    flake.style.animationDuration = `${5 + Math.random() * 8}s`;
    flake.style.animationDelay = `${Math.random() * 5}s`;
    flake.style.fontSize = `${0.6 + Math.random() * 1.1}rem`;
    flake.style.opacity = `${0.3 + Math.random() * 0.6}`;
    container.appendChild(flake);
  }
}

// Atualizar Contadores do Hero (Gatinhos, Presentes Doados e Padrinhos Únicos)
function updateStats() {
  const totalEl = document.getElementById("stat-total-cats");
  const giftsEl = document.getElementById("stat-total-gifts");
  const donorsEl = document.getElementById("stat-total-donors");

  if (totalEl) totalEl.textContent = catsList.length;

  let totalGifts = 0;
  const uniqueDonors = new Set();
  let anonymousCount = 0;

  catsList.forEach(cat => {
    const sponsors = Array.isArray(cat.sponsors) ? cat.sponsors : [];
    totalGifts += sponsors.length;
    sponsors.forEach(s => {
      const normalized = (s?.name || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
      if (!normalized || normalized.includes("anonimo")) {
        anonymousCount += 1;
      } else {
        uniqueDonors.add(normalized);
      }
    });
  });

  if (giftsEl) giftsEl.textContent = totalGifts;
  if (donorsEl) donorsEl.textContent = uniqueDonors.size + anonymousCount;
}

// Montar HTML individual de um card de gatinho
function buildCatCardHtml(cat) {
  const giftsCount = cat.sponsorsCount || (cat.sponsors ? cat.sponsors.length : 0);
  const hasSponsors = cat.sponsors && cat.sponsors.length > 0;
  const isUnnamed = Boolean(cat.isUnnamed);
  const needsName = isUnnamed && !cat.chosenName;
  const displayName = getCatDisplayName(cat);

  // Mural de Padrinhos (com escapeHtml para segurança)
  let sponsorsHtml = "";
  if (hasSponsors) {
    sponsorsHtml = `
      <div class="cat-sponsors-section">
        <span class="sponsors-label"><i class="fa-solid fa-heart" style="color: var(--festive-red);"></i> Padrinhos Noel:</span>
        <div class="sponsors-list-tags">
          ${cat.sponsors.map(s => `
            <span class="sponsor-chip" title="Presenteou com ${escapeHtml(s.gift)}">
              🎅 <strong>${escapeHtml(s.name)}</strong> <small>(${escapeHtml(s.gift)})</small>
            </span>
          `).join('')}
        </div>
      </div>
    `;
  } else {
    const emptyPrompt = needsName
      ? `✨ Seja o 1º Padrinho Noel e escolha meu nome!`
      : `✨ Seja o 1º Padrinho Noel de ${escapeHtml(displayName)}!`;
    sponsorsHtml = `
      <div class="cat-sponsors-section">
        <div class="sponsor-chip-empty">
          <span>${emptyPrompt}</span>
        </div>
      </div>
    `;
  }

  const safeDisplayName = escapeHtml(displayName);
  const safeAge = escapeHtml(cat.age);
  const safeBio = escapeHtml(cat.bio);
  const safePhoto = escapeHtml(cat.photo);

  let namingCalloutHtml = "";
  if (needsName) {
    namingCalloutHtml = `
      <div class="cat-naming-callout">
        <strong>🏷️ Ainda não tenho nome!</strong><br>
        Apadrinhe com a <strong>Vacinação Completa (2 doses • R$ 100)</strong> e escolha o meu nome oficial! 💉✨
      </div>
    `;
  } else if (isUnnamed && cat.chosenName) {
    namingCalloutHtml = `
      <div class="cat-naming-callout named-done">
        <strong>🎉 Batizado(a) como ${safeDisplayName}!</strong>
        ${cat.namedBy ? `<br><span>Nome escolhido com amor por <strong>${escapeHtml(cat.namedBy)}</strong>! ❤️</span>` : ""}
      </div>
    `;
  }

  const cardClasses = isUnnamed ? "cat-card unnamed-highlight" : "cat-card";
  const badgeText = needsName
    ? `🏷️ Batize com Vacina!`
    : (giftsCount > 0 ? `${giftsCount} presente${giftsCount > 1 ? 's' : ''} recebido${giftsCount > 1 ? 's' : ''}` : 'Aguardando 1º presente 🎁');
  const sponsorBtnClass = needsName ? "btn-sponsor-cat btn-name-cat" : "btn-sponsor-cat";
  const sponsorBtnLabel = needsName
    ? `<i class="fa-solid fa-tag"></i> Apadrinhar ou Dar Nome`
    : `<i class="fa-solid fa-gift"></i> Apadrinhar ${safeDisplayName}`;

  const colorTagHtml = cat.colorLabel
    ? `<span class="cat-tag cat-tag-color"><i class="fa-solid fa-palette"></i> ${escapeHtml(cat.colorLabel)}</span>`
    : "";

  return `
    <article class="${cardClasses}" data-cat-id="${cat.id}">
      <div class="cat-card-media" onclick="openPhotoLightbox(${cat.id})" title="Clique para ver a foto inteira de ${safeDisplayName}">
        <img src="${safePhoto}" alt="${safeDisplayName}" class="cat-img" loading="lazy" onload="handleCatImageLoad(this, ${cat.id})" onerror="handleCatImageError(this, ${cat.id})">
        <span class="cat-status-badge aguardando">
          <i class="fa-solid fa-gift"></i> ${badgeText}
        </span>
        <span class="cat-zoom-hint"><i class="fa-solid fa-magnifying-glass-plus"></i> Ver foto</span>
      </div>

      <div class="cat-card-body">
        <div class="cat-title-row">
          <h3 class="cat-name">${needsName ? "✨ Aguardando seu nome!" : safeDisplayName}</h3>
          <span class="cat-age">${safeAge}</span>
        </div>

        <div class="cat-tags">
          ${colorTagHtml}
          ${cat.tags.map(t => `<span class="cat-tag">${escapeHtml(t)}</span>`).join('')}
        </div>

        <p class="cat-bio">${safeBio}</p>

        ${namingCalloutHtml}

        <button class="${sponsorBtnClass}" onclick="openSponsorModal(${cat.id})" style="margin-bottom: 14px;">
          ${sponsorBtnLabel}
        </button>

        <div class="cat-gifts-badge">
          <i class="fa-solid fa-wand-magic-sparkles"></i> 
          <span>${giftsCount === 0 ? 'Esperando o primeiro carinho de Natal!' : `Já recebeu ${giftsCount} carinho${giftsCount > 1 ? 's' : ''} — pode receber muito mais! ❤️`}</span>
        </div>

        ${sponsorsHtml}

        <!-- Chamada discreta de Adoção Responsável (leve e sem poluição visual) -->
        <div class="cat-adoption-inline">
          <span><i class="fa-solid fa-house-chimney-heart"></i> Disponível para adoção</span>
          <a href="https://www.instagram.com/mansaodoscats/" target="_blank" rel="noopener noreferrer" class="link-adopt-inline">
            @mansaodoscats <i class="fa-solid fa-arrow-up-right-from-square"></i>
          </a>
        </div>
      </div>
    </article>
  `;
}

// Atualizar Mosaico Vivo do Hero com fotos reais dos gatinhos da Mansão
function updateHeroMosaic() {
  const mosaic = document.getElementById("hero-mosaic-grid");
  if (!mosaic || !Array.isArray(catsList) || catsList.length < 4) return;

  const preferred = catsList.filter(c => c.photo && !c.photo.includes("logo-mansao-dos-cats"));
  if (preferred.length < 4) return;

  // Prioriza gatinhos sem nome / recém-chegados para mostrar olhinhos reais que emocionam logo na entrada
  const unnamed = preferred.filter(c => c.isUnnamed && !c.chosenName);
  const others = preferred.filter(c => !(c.isUnnamed && !c.chosenName));
  const picks = [...unnamed, ...others].slice(0, 4);

  mosaic.innerHTML = picks.map(c => {
    const safeName = escapeHtml(getCatDisplayName(c));
    return `<img src="${escapeHtml(c.photo)}" alt="${safeName}" class="hero-mosaic-photo" onclick="openSponsorModal(${c.id})" title="Conhecer ${safeName}" onload="handleCatImageLoad(this, ${c.id})" onerror="handleCatImageError(this, ${c.id})">`;
  }).join("");
}

// Renderizar Faixa Viva de Recém-Batizados pela Comunidade (calor humano e prova social!)
function renderRecentlyNamedStrip() {
  const container = document.getElementById("recently-named-strip");
  if (!container) return;

  const baptized = catsList.filter(c => c.isUnnamed && c.chosenName);
  if (baptized.length === 0) {
    container.classList.add("hidden");
    container.innerHTML = "";
    return;
  }

  container.classList.remove("hidden");
  container.innerHTML = `
    <div class="recently-named-head">
      <span class="recently-named-badge">🎉 Recém-batizados pela nossa comunidade</span>
      <span class="recently-named-sub">Veja quem já ganhou nome oficial graças aos padrinhos:</span>
    </div>
    <div class="recently-named-list">
      ${baptized.map(c => {
        const safeChosen = escapeHtml(c.chosenName);
        const safeBy = escapeHtml(c.namedBy || "um padrinho especial");
        return `
          <button type="button" class="named-story-chip" onclick="openSponsorModal(${c.id})" title="Enviar mais um carinho para ${safeChosen}">
            <img src="${escapeHtml(c.photo)}" alt="${safeChosen}" onload="handleCatImageLoad(this, ${c.id})" onerror="handleCatImageError(this, ${c.id})">
            <div class="named-story-text">
              <strong>✨ ${safeChosen}</strong>
              <span>batizado por ${safeBy}</span>
            </div>
          </button>
        `;
      }).join("")}
    </div>
  `;
}

// =================================================================
// ENCONTRO ESPECIAL ("DEIXE UM GATINHO TE ESCOLHER!")
// =================================================================
function pickMatchCandidate() {
  if (!catsList.length) return null;
  // Prioriza quem tem menos presentes (ou precisa de nome) para espalhar carinho por todos!
  const sorted = [...catsList].sort((a, b) => {
    const aGifts = a.sponsorsCount || 0;
    const bGifts = b.sponsorsCount || 0;
    if (aGifts !== bGifts) return aGifts - bGifts;
    return Math.random() - 0.5;
  });

  // Pega um pool dos 10 que mais precisam (ou todos, se houver menos)
  const poolSize = Math.min(10, sorted.length);
  let pool = sorted.slice(0, poolSize).filter(c => !lastMatchCatIds.includes(c.id));
  if (pool.length === 0) {
    pool = sorted.filter(c => !lastMatchCatIds.includes(c.id));
  }
  if (pool.length === 0) {
    lastMatchCatIds = [];
    pool = sorted.slice(0, poolSize);
  }

  const chosen = pool[Math.floor(Math.random() * pool.length)];
  if (chosen) {
    lastMatchCatIds.push(chosen.id);
    if (lastMatchCatIds.length > Math.min(12, catsList.length - 1)) {
      lastMatchCatIds.shift();
    }
  }
  return chosen;
}

function renderMatchModalCat(cat) {
  if (!cat) return;
  currentMatchCat = cat;

  const photoEl = document.getElementById("match-cat-photo");
  const chipEl = document.getElementById("match-gifts-chip");
  const greetingEl = document.getElementById("match-cat-greeting");
  const metaEl = document.getElementById("match-cat-meta");
  const bioEl = document.getElementById("match-cat-bio");
  const sponsorBtn = document.getElementById("btn-match-sponsor");

  const needsName = Boolean(cat.isUnnamed && !cat.chosenName);
  const displayName = getCatDisplayName(cat);
  const giftsCount = cat.sponsorsCount || 0;

  if (photoEl) {
    photoEl.dataset.fallbackIdx = "0";
    photoEl.onload = () => handleCatImageLoad(photoEl, cat.id);
    photoEl.onerror = () => handleCatImageError(photoEl, cat.id);
    photoEl.src = cat.photo || "assets/logo-mansao-dos-cats.jpg";
    photoEl.alt = displayName;
  }
  if (chipEl) {
    chipEl.textContent = needsName
      ? "🏷️ Ainda sem nome • Disponível para batismo!"
      : (giftsCount === 0 ? "🎁 Esperando meu 1º carinho!" : `💛 ${giftsCount} carinho${giftsCount > 1 ? "s" : ""} — quero mais um!`);
  }
  if (greetingEl) {
    greetingEl.textContent = needsName
      ? "Oi! Ainda não tenho nome — quer me batizar? 💛"
      : `Oi! Eu sou ${displayName} 🐾`;
  }
  if (metaEl) {
    const colorPart = cat.colorLabel ? ` • ${cat.colorLabel}` : "";
    metaEl.textContent = `${cat.age}${colorPart} • ${cat.tags.join(" • ")}`;
  }
  if (bioEl) bioEl.textContent = cat.bio || "";
  if (sponsorBtn) {
    sponsorBtn.innerHTML = needsName
      ? `<i class="fa-solid fa-tag"></i> Quero apadrinhar ou dar nome!`
      : `<i class="fa-solid fa-heart"></i> Quero apadrinhar ${escapeHtml(displayName)}!`;
  }
}

function openMatchModal() {
  const modal = document.getElementById("match-modal");
  if (!modal) return;
  const cat = pickMatchCandidate();
  if (!cat) return;
  renderMatchModalCat(cat);
  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeMatchModal() {
  const modal = document.getElementById("match-modal");
  if (!modal || modal.classList.contains("hidden")) return;
  modal.classList.add("hidden");
  document.body.style.overflow = "auto";
}

// =================================================================
// FILTRAGEM COMBINADA (BUSCA + CATEGORIA + COR/PELAGEM) + PAGINAÇÃO
// =================================================================
function applyAllFilters(resetPagination = true) {
  if (resetPagination) {
    filterState.visibleCount = CATS_PAGE_SIZE;
  }

  let list = [...catsList];
  let preserveOrder = false;

  // 1. Filtro de categoria (pílulas superiores)
  if (filterState.category === "sem-nome") {
    list = list.filter(c => c.isUnnamed);
  } else if (filterState.category === "precisando") {
    const zeroGifts = list.filter(c => (c.sponsorsCount || 0) <= 0);
    if (zeroGifts.length > 0) {
      list = zeroGifts;
    } else if (list.length > 0) {
      const minGifts = Math.min(...list.map(c => c.sponsorsCount || 0));
      list = list
        .filter(c => (c.sponsorsCount || 0) <= minGifts)
        .sort((a, b) => getCatDisplayName(a).localeCompare(getCatDisplayName(b), "pt-BR", { sensitivity: "base" }));
      preserveOrder = true;
    }
  } else if (filterState.category === "apadrinhados") {
    list = list
      .filter(c => (c.sponsorsCount || 0) >= 1)
      .sort((a, b) => {
        const diff = (b.sponsorsCount || 0) - (a.sponsorsCount || 0);
        if (diff !== 0) return diff;
        return getCatDisplayName(a).localeCompare(getCatDisplayName(b), "pt-BR", { sensitivity: "base" });
      });
    preserveOrder = true;
  } else if (filterState.category === "filhote") {
    list = list.filter(c => c.type === "filhote");
  } else if (filterState.category === "especial") {
    list = list.filter(c => c.type === "especial");
  }

  // 2. Filtro de cor / pelagem (usa coluna 'cor' da planilha + fallback inteligente)
  if (filterState.color && filterState.color !== "all") {
    list = list.filter(c => {
      const keys = Array.isArray(c.colorKeys) && c.colorKeys.length
        ? c.colorKeys
        : extractCatColors(c.colorLabel || "", c.tags, c.bio).colorKeys;
      return keys.includes(filterState.color);
    });
  }

  // 3. Filtro de busca textual (nome, nome escolhido, pelagem, tags, bio ou padrinho)
  const term = filterState.search.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (term) {
    const normStr = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    list = list.filter(c =>
      normStr(c.name).includes(term) ||
      (c.chosenName && normStr(c.chosenName).includes(term)) ||
      (c.colorLabel && normStr(c.colorLabel).includes(term)) ||
      (Array.isArray(c.colorKeys) && c.colorKeys.some(k => normStr(k).includes(term))) ||
      c.tags.some(t => normStr(t).includes(term)) ||
      normStr(c.bio).includes(term) ||
      (c.sponsors && c.sponsors.some(s => normStr(s.name).includes(term)))
    );
  }

  const isFiltered = Boolean(term || filterState.category !== "all" || filterState.color !== "all");
  renderCatsGrid(list, { preserveOrder, paginate: !isFiltered });
}

// Renderizar Grade de Gatinhos (Sem Nome em destaque primeiro + demais em ordem alfabética A-Z com paginação suave)
function renderCatsGrid(list, options = {}) {
  const grid = document.getElementById("cats-grid");
  const unnamedSection = document.getElementById("unnamed-cats-section");
  const unnamedGrid = document.getElementById("unnamed-cats-grid");
  const unnamedPill = document.getElementById("pill-filter-unnamed");
  const paginationWrap = document.getElementById("cats-pagination-wrap");
  const loadMoreLabel = document.getElementById("load-more-label");
  if (!grid) return;

  // Mostrar pílula de filtro "Sem Nome" automaticamente quando existir algum gatinho sem nome
  if (unnamedPill) {
    const anyUnnamed = catsList.some(c => c.isUnnamed);
    unnamedPill.classList.toggle("hidden", !anyUnnamed);
  }

  if (list.length === 0) {
    if (unnamedSection) unnamedSection.classList.add("hidden");
    if (unnamedGrid) unnamedGrid.innerHTML = "";
    if (paginationWrap) paginationWrap.classList.add("hidden");
    grid.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 50px 20px;">
        <i class="fa-solid fa-cat" style="font-size: 3rem; color: var(--primary-turquoise); margin-bottom: 15px;"></i>
        <h3 style="color: #124d56;">Nenhum gatinho encontrado com este filtro.</h3>
        <p style="color: #64748b; margin-bottom: 16px;">Tente escolher outra pelagem ou limpar os filtros para ver todos os nossos peludinhos!</p>
        <button type="button" class="btn-secondary" onclick="resetAllFilters()">Ver todos os gatinhos 🐾</button>
      </div>
    `;
    return;
  }

  const unnamedCats = list.filter(c => c.isUnnamed);
  const namedCats = list.filter(c => !c.isUnnamed);

  // Ordenar sem nome: os que ainda aguardam nome primeiro, depois alfabético
  const orderedUnnamed = [...unnamedCats].sort((a, b) => {
    const aNeeds = a.chosenName ? 1 : 0;
    const bNeeds = b.chosenName ? 1 : 0;
    if (aNeeds !== bNeeds) return aNeeds - bNeeds;
    return getCatDisplayName(a).localeCompare(getCatDisplayName(b), "pt-BR", { sensitivity: "base" });
  });

  // Ordenar demais gatinhos em ordem alfabética A-Z (exceto quando filtro "Mais Apadrinhados" pede ranking)
  const orderedNamed = options.preserveOrder ? namedCats : sortCatsAlphabetically(namedCats);

  if (unnamedSection && unnamedGrid && orderedUnnamed.length > 0) {
    unnamedSection.classList.remove("hidden");
    unnamedGrid.innerHTML = orderedUnnamed.map(buildCatCardHtml).join("");
  } else {
    if (unnamedSection) unnamedSection.classList.add("hidden");
    if (unnamedGrid) unnamedGrid.innerHTML = "";
  }

  const shouldPaginate = Boolean(options.paginate) && orderedNamed.length > filterState.visibleCount;
  const displayedNamed = shouldPaginate ? orderedNamed.slice(0, filterState.visibleCount) : orderedNamed;
  grid.innerHTML = displayedNamed.map(buildCatCardHtml).join("");

  if (paginationWrap) {
    if (shouldPaginate) {
      const remaining = orderedNamed.length - displayedNamed.length;
      paginationWrap.classList.remove("hidden");
      if (loadMoreLabel) {
        loadMoreLabel.textContent = `Ver mais gatinhos (faltam ${remaining}) 🐾`;
      }
    } else {
      paginationWrap.classList.add("hidden");
    }
  }
}

function resetAllFilters() {
  filterState.search = "";
  filterState.category = "all";
  filterState.color = "all";
  filterState.visibleCount = CATS_PAGE_SIZE;

  const searchInput = document.getElementById("cat-search-input");
  if (searchInput) searchInput.value = "";
  document.querySelectorAll(".filter-pills .pill").forEach(p => {
    p.classList.toggle("active", p.getAttribute("data-filter") === "all");
  });
  document.querySelectorAll("#color-filter-pills .color-pill").forEach(p => {
    p.classList.toggle("active", p.getAttribute("data-color") === "all");
  });
  applyAllFilters(true);
}

// =================================================================
// 3. FILTROS, BUSCA, PAGINAÇÃO E ENCONTRO ESPECIAL
// =================================================================
function setupEventListeners() {
  // Busca em tempo real
  const searchInput = document.getElementById("cat-search-input");
  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      filterState.search = e.target.value || "";
      applyAllFilters(true);
    });
  }

  // Pílulas de Filtros (Categoria)
  const filterPills = document.querySelectorAll(".filter-pills .pill");
  filterPills.forEach(pill => {
    pill.addEventListener("click", () => {
      filterPills.forEach(p => p.classList.remove("active"));
      pill.classList.add("active");
      filterState.category = pill.getAttribute("data-filter") || "all";
      applyAllFilters(true);
    });
  });

  // Pílulas de Filtro por Cor / Pelagem
  const colorPills = document.querySelectorAll("#color-filter-pills .color-pill");
  colorPills.forEach(pill => {
    pill.addEventListener("click", () => {
      const selected = pill.getAttribute("data-color") || "all";
      // Clicar na cor já selecionada volta para "Todas"
      const nextColor = (selected !== "all" && filterState.color === selected) ? "all" : selected;
      filterState.color = nextColor;
      colorPills.forEach(p => p.classList.toggle("active", p.getAttribute("data-color") === nextColor));
      applyAllFilters(true);
    });
  });

  // Paginação Suave ("Ver mais gatinhos" / "Mostrar todos")
  document.getElementById("btn-load-more-cats")?.addEventListener("click", () => {
    filterState.visibleCount += CATS_PAGE_SIZE;
    applyAllFilters(false);
  });
  document.getElementById("btn-show-all-cats")?.addEventListener("click", () => {
    filterState.visibleCount = Math.max(catsList.length + 50, 999);
    applyAllFilters(false);
  });

  // Encontro Especial ("Deixe um Gatinho te Escolher!")
  document.getElementById("btn-open-magic-match")?.addEventListener("click", openMatchModal);
  document.getElementById("btn-match-next")?.addEventListener("click", () => {
    const nextCat = pickMatchCandidate();
    if (nextCat) renderMatchModalCat(nextCat);
  });
  document.getElementById("btn-match-sponsor")?.addEventListener("click", () => {
    if (!currentMatchCat) return;
    const idToOpen = currentMatchCat.id;
    closeMatchModal();
    openSponsorModal(idToOpen);
  });

  // Modal Close buttons
  document.getElementById("modal-close-btn")?.addEventListener("click", closeSponsorModal);
  document.getElementById("success-modal-close")?.addEventListener("click", closeSuccessModal);

  // Fechar ao clicar fora
  window.addEventListener("click", (e) => {
    const sponsorModal = document.getElementById("sponsor-modal");
    const successModal = document.getElementById("success-modal");
    const shareModal = document.getElementById("share-campaign-modal");
    const pendingModal = document.getElementById("pending-modal");
    if (e.target === sponsorModal) closeSponsorModal();
    if (e.target === successModal) closeSuccessModal();
    if (e.target === shareModal) closeShareCampaignModal();
    if (e.target === pendingModal) closePendingModal();
  });

  // Radios de Presentes
  const giftRadios = document.querySelectorAll("input[name='gift-option']");
  const customInput = document.getElementById("custom-amount-input");

  giftRadios.forEach(radio => {
    radio.addEventListener("change", (e) => {
      const card = e.target.closest(".gift-radio-card");
      if (radio.value === "custom") {
        customInput.removeAttribute("disabled");
        customInput.focus();
        currentSponsorship.amount = parseFloat(customInput.value) || 50;
        currentSponsorship.giftName = "Presente de Coração";
      } else {
        customInput.setAttribute("disabled", "true");
        currentSponsorship.amount = parseFloat(radio.value);
        currentSponsorship.giftName = card.getAttribute("data-name");
      }
      updateNamingFieldVisibility();
    });
  });

  if (customInput) {
    customInput.addEventListener("input", (e) => {
      const normalized = String(e.target.value || "").replace(",", ".");
      const val = Math.max(5, parseFloat(normalized) || 5);
      currentSponsorship.amount = val;
      updateNamingFieldVisibility();
    });
  }

  // Navegação do Fluxo (Steps)
  document.getElementById("btn-goto-step-2")?.addEventListener("click", goToStep2);
  document.getElementById("btn-backto-step-1")?.addEventListener("click", () => switchStep(1));
  document.getElementById("btn-goto-step-3")?.addEventListener("click", () => switchStep(3));
  document.getElementById("btn-backto-step-2")?.addEventListener("click", () => switchStep(2));
  document.getElementById("btn-finish-sponsorship")?.addEventListener("click", finishSponsorship);

  // Copiar Chave Pix
  document.getElementById("btn-copy-key")?.addEventListener("click", () => {
    copyText("padrinhogatos@gmail.com", document.getElementById("btn-copy-key"));
  });

  // Copiar Código Copia e Cola
  document.getElementById("btn-copy-copiacola")?.addEventListener("click", () => {
    const textarea = document.getElementById("pix-copia-cola-textarea");
    if (textarea) {
      copyText(textarea.value, document.getElementById("btn-copy-copiacola"));
    }
  });

  // Ações do Modal de Sucesso
  document.getElementById("btn-download-cert")?.addEventListener("click", downloadCertificate);
  document.getElementById("btn-copy-caption")?.addEventListener("click", copyInstagramCaption);
  document.getElementById("btn-sponsor-another")?.addEventListener("click", () => {
    closeSuccessModal();
    const gatinhosSection = document.getElementById("gatinhos");
    if (gatinhosSection) gatinhosSection.scrollIntoView({ behavior: "smooth" });
  });

  // Card de Divulgação Geral da Campanha
  const supporterInput = document.getElementById("supporter-name-input");
  if (supporterInput) {
    supporterInput.addEventListener("input", () => {
      renderSupporterCardCanvas();
    });
  }
  document.getElementById("btn-download-supporter")?.addEventListener("click", downloadSupporterCard);
  document.getElementById("btn-copy-campaign-text")?.addEventListener("click", copyCampaignGeneralText);
  document.getElementById("share-campaign-close")?.addEventListener("click", closeShareCampaignModal);

  // Upload do Comprovante (Passo 3)
  setupReceiptUpload();
}

// =================================================================
// UPLOAD DE COMPROVANTE DO PIX (PASSO 3 -> SUPABASE STORAGE PRIVADO)
// =================================================================
function setupReceiptUpload() {
  const dropzone = document.getElementById("receipt-upload-zone");
  const fileInput = document.getElementById("receipt-file-input");
  const changeBtn = document.getElementById("btn-change-receipt");

  if (!dropzone || !fileInput) return;

  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });

  changeBtn?.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleReceiptFileSelected(file);
  });

  ["dragenter", "dragover"].forEach(evtName => {
    dropzone.addEventListener(evtName, (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach(evtName => {
    dropzone.addEventListener(evtName, (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    });
  });

  dropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files && e.dataTransfer.files[0];
    if (file) handleReceiptFileSelected(file);
  });
}

function setReceiptStatus(message, type = "error") {
  const statusEl = document.getElementById("receipt-upload-status");
  if (!statusEl) return;
  if (!message) {
    statusEl.textContent = "";
    statusEl.className = "receipt-status-msg hidden";
    return;
  }
  statusEl.textContent = message;
  statusEl.className = `receipt-status-msg ${type}`;
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function resetReceiptUploadState() {
  if (currentSponsorship.receiptPreviewUrl && currentSponsorship.receiptPreviewUrl.startsWith("blob:")) {
    URL.revokeObjectURL(currentSponsorship.receiptPreviewUrl);
  }
  currentSponsorship.receiptFile = null;
  currentSponsorship.receiptPreviewUrl = null;

  const fileInput = document.getElementById("receipt-file-input");
  const dropzone = document.getElementById("receipt-upload-zone");
  const previewBox = document.getElementById("receipt-preview-box");
  const previewImg = document.getElementById("receipt-preview-img");
  const previewPdf = document.getElementById("receipt-preview-pdf");
  const finishBtn = document.getElementById("btn-finish-sponsorship");

  if (fileInput) fileInput.value = "";
  if (dropzone) dropzone.classList.remove("hidden");
  if (previewBox) previewBox.classList.add("hidden");
  if (previewImg) {
    previewImg.src = "";
    previewImg.classList.add("hidden");
  }
  if (previewPdf) previewPdf.classList.add("hidden");
  if (finishBtn) {
    finishBtn.disabled = true;
    finishBtn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> Enviar e Emitir Certificado 🎉`;
  }
  setReceiptStatus("");
}

function handleReceiptFileSelected(file) {
  setReceiptStatus("");
  const meta = resolveReceiptFileMeta(file);
  if (!meta) {
    setReceiptStatus("Formato não aceito. Selecione uma imagem (JPG, PNG, WEBP, HEIC) ou PDF.", "error");
    return;
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    setReceiptStatus("O arquivo passou de 5 MB. Tente enviar um print mais leve!", "error");
    return;
  }

  if (currentSponsorship.receiptPreviewUrl && currentSponsorship.receiptPreviewUrl.startsWith("blob:")) {
    URL.revokeObjectURL(currentSponsorship.receiptPreviewUrl);
  }

  currentSponsorship.receiptFile = file;

  const dropzone = document.getElementById("receipt-upload-zone");
  const previewBox = document.getElementById("receipt-preview-box");
  const previewImg = document.getElementById("receipt-preview-img");
  const previewPdf = document.getElementById("receipt-preview-pdf");
  const nameEl = document.getElementById("receipt-file-name");
  const sizeEl = document.getElementById("receipt-file-size");
  const finishBtn = document.getElementById("btn-finish-sponsorship");

  if (nameEl) nameEl.textContent = file.name || "comprovante";
  if (sizeEl) sizeEl.textContent = formatFileSize(file.size);

  if (meta.contentType === "application/pdf") {
    currentSponsorship.receiptPreviewUrl = null;
    previewImg?.classList.add("hidden");
    previewPdf?.classList.remove("hidden");
  } else {
    const objUrl = URL.createObjectURL(file);
    currentSponsorship.receiptPreviewUrl = objUrl;
    if (previewImg) {
      previewImg.src = objUrl;
      previewImg.classList.remove("hidden");
    }
    previewPdf?.classList.add("hidden");
  }

  dropzone?.classList.add("hidden");
  previewBox?.classList.remove("hidden");
  if (finishBtn) finishBtn.disabled = false;
  showToast("Comprovante anexado! Agora clique em Enviar e Emitir Certificado 🎉");
}

// =================================================================
// 4. FLUXO DO MODAL DE APADRINHAMENTO
// =================================================================
function updateNamingFieldVisibility() {
  const namingBox = document.getElementById("naming-cat-group");
  if (!namingBox) return;
  const cat = currentSponsorship.cat;
  const canName = Boolean(cat && cat.isUnnamed && !cat.chosenName && currentSponsorship.amount >= 100);
  namingBox.classList.toggle("hidden", !canName);
}

function openSponsorModal(catId) {
  const cat = catsList.find(c => c.id === catId);
  if (!cat) return;

  currentSponsorship.cat = cat;
  currentSponsorship.chosenName = "";
  currentSponsorship.sponsorEmail = "";
  resetReceiptUploadState();

  const canNameCat = Boolean(cat.isUnnamed && !cat.chosenName);
  const displayName = getCatDisplayName(cat);

  // Atualizar Mini Header do Modal (em 1ª pessoa — mais humano e acolhedor!)
  const modalPhotoEl = document.getElementById("modal-cat-photo");
  if (modalPhotoEl) {
    modalPhotoEl.dataset.fallbackIdx = "0";
    modalPhotoEl.onload = () => handleCatImageLoad(modalPhotoEl, cat.id);
    modalPhotoEl.onerror = () => handleCatImageError(modalPhotoEl, cat.id);
    modalPhotoEl.src = cat.photo || "assets/logo-mansao-dos-cats.jpg";
  }
  document.getElementById("modal-cat-name").textContent = canNameCat ? "✨ Aguardando seu nome!" : displayName;
  document.getElementById("modal-cat-tags").textContent = `${cat.age}${cat.colorLabel ? ` • ${cat.colorLabel}` : ""} • ${cat.tags.join(" • ")}`;
  const greetingEl = document.getElementById("modal-cat-greeting");
  if (greetingEl) {
    greetingEl.textContent = canNameCat
      ? "Oi! Ainda não tenho nome — obrigado por cuidar de mim! 💛"
      : `Oi! Eu sou ${displayName} — obrigado por pensar em mim! 💛`;
  }
  const step1DescEl = document.getElementById("step-1-emotional-desc");
  if (step1DescEl) {
    step1DescEl.textContent = canNameCat
      ? "Qualquer carinho já ajuda muito! Para escolher meu nome oficial, selecione a Vacinação Completa (R$ 100):"
      : "Qualquer gesto faz uma diferença gigante na minha rotina aqui na Mansão:";
  }

  // Personalizar o destaque da Vacinação Completa (R$ 100) apenas para gatinhos sem nome
  const vacBadge = document.getElementById("vaccine-complete-badge");
  const vacDesc = document.getElementById("vaccine-complete-desc");
  if (vacBadge) {
    vacBadge.textContent = canNameCat ? "🏷️ Dê o nome ao gatinho!" : "Proteção Completa ⭐";
  }
  if (vacDesc) {
    vacDesc.textContent = canNameCat
      ? "2 doses de vacina + escolha o nome oficial dele(a)!"
      : "As 2 doses essenciais para proteger o gatinho!";
  }

  // Resetar seleção de presente (para sem nome, já destacar opção de 15 por padrão ou manter a selecionada limpa)
  const defaultRadio = document.querySelector("input[name='gift-option'][value='15']");
  const customInput = document.getElementById("custom-amount-input");
  const chosenNameInput = document.getElementById("chosen-cat-name-input");
  if (defaultRadio) {
    defaultRadio.checked = true;
    currentSponsorship.amount = 15;
    currentSponsorship.giftName = "Sachê Delícia de Natal";
  }
  if (customInput) customInput.setAttribute("disabled", "true");
  if (chosenNameInput) chosenNameInput.value = "";
  const sponsorEmailInput = document.getElementById("sponsor-email-input");
  if (sponsorEmailInput) sponsorEmailInput.value = "";
  updateNamingFieldVisibility();

  // Resetar passos e abrir
  switchStep(1);
  const modal = document.getElementById("sponsor-modal");
  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeSponsorModal() {
  const modal = document.getElementById("sponsor-modal");
  modal.classList.add("hidden");
  document.body.style.overflow = "auto";
}

function openPendingModal(message, chosenName = null, sponsorEmail = null) {
  const modal = document.getElementById("pending-modal");
  if (!modal) return;
  const titleEl = modal.querySelector(".pending-title");
  const msgEl = document.getElementById("pending-modal-message");
  const extraEl = document.getElementById("pending-modal-extra");
  if (titleEl) {
    titleEl.textContent = chosenName
      ? `Pedido de Batismo Recebido! 🏷️🐾`
      : `Comprovante Recebido para Conferência! 🐾`;
  }
  if (msgEl && message) msgEl.textContent = message;
  if (extraEl) {
    if (chosenName && sponsorEmail) {
      extraEl.textContent = `Assim que confirmarmos o Pix, o nome "${chosenName}" entra no site e você recebe seu Certificado Oficial lindo no e-mail ${sponsorEmail}! 💌❤️`;
    } else if (chosenName) {
      extraEl.textContent = `Assim que o Pix for confirmado pela equipe, seu nome entra no mural e o batismo como "${chosenName}" será oficializado! 🏷️❤️`;
    } else {
      extraEl.textContent = "Assim que o Pix for confirmado pela equipe, seu nome aparecerá automaticamente no mural oficial do gatinho! ❤️";
    }
  }
  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closePendingModal() {
  const modal = document.getElementById("pending-modal");
  if (!modal || modal.classList.contains("hidden")) return;
  modal.classList.add("hidden");
  document.body.style.overflow = "auto";
}

function switchStep(stepNumber) {
  document.querySelectorAll(".step-screen").forEach(s => s.classList.remove("active"));
  document.getElementById(`screen-step-${stepNumber}`)?.classList.add("active");

  for (let i = 1; i <= 3; i++) {
    const indicator = document.getElementById(`indicator-step-${i}`);
    if (indicator) {
      indicator.classList.remove("active", "completed");
      if (i < stepNumber) indicator.classList.add("completed");
      if (i === stepNumber) indicator.classList.add("active");
    }
  }
}

function goToStep2() {
  const nameInput = document.getElementById("sponsor-name-input");
  const msgInput = document.getElementById("sponsor-message-input");
  const chosenNameInput = document.getElementById("chosen-cat-name-input");
  const checkedRadio = document.querySelector("input[name='gift-option']:checked");
  const customInput = document.getElementById("custom-amount-input");

  if (checkedRadio) {
    if (checkedRadio.value === "custom") {
      const normalized = String(customInput?.value || "").replace(",", ".");
      currentSponsorship.amount = Math.max(5, parseFloat(normalized) || 5);
      currentSponsorship.giftName = "Presente de Coração";
    } else {
      currentSponsorship.amount = parseFloat(checkedRadio.value) || 15;
      currentSponsorship.giftName = checkedRadio.closest(".gift-radio-card")?.getAttribute("data-name") || "Presente de Natal";
    }
  }

  currentSponsorship.sponsorName = sanitizeSponsorField(nameInput?.value, 80, "Padrinho Noel Anônimo");
  currentSponsorship.message = sanitizeSponsorField(msgInput?.value, 200, "");

  const cat = currentSponsorship.cat;
  const canName = Boolean(cat && cat.isUnnamed && !cat.chosenName && currentSponsorship.amount >= 100);
  currentSponsorship.chosenName = canName ? sanitizeSponsorField(chosenNameInput?.value, 40, "") : "";

  const emailInput = document.getElementById("sponsor-email-input");
  const rawEmail = (emailInput?.value || "").trim().toLowerCase();
  if (canName && currentSponsorship.chosenName) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      showToast("Informe um e-mail válido para receber o Certificado Oficial de Batismo! 💌");
      emailInput?.focus();
      return;
    }
    currentSponsorship.sponsorEmail = rawEmail;
  } else {
    currentSponsorship.sponsorEmail = "";
  }

  const giftSummary = currentSponsorship.chosenName
    ? `${currentSponsorship.giftName} (Batismo: ${currentSponsorship.chosenName})`
    : currentSponsorship.giftName;

  const formattedPixVal = `R$ ${currentSponsorship.amount.toFixed(2).replace('.', ',')}`;
  document.getElementById("pix-summary-gift").textContent = giftSummary;
  document.getElementById("pix-summary-val").textContent = formattedPixVal;
  const copyPixBtn = document.getElementById("btn-copy-copiacola");
  if (copyPixBtn) {
    copyPixBtn.innerHTML = `<i class="fa-regular fa-copy"></i> Copiar Pix de ${formattedPixVal} (colar no banco)`;
  }

  generatePixPayload(currentSponsorship.amount, `MansaoCats-${currentSponsorship.cat.name}`);
  switchStep(2);
}

// Geração de Código Pix Copia e Cola Padrão BR Code (EMV)
function generatePixPayload(amount, txid = "MANSAOCATS") {
  const pixKey = "padrinhogatos@gmail.com";
  const merchantName = "FERNANDA GAGLIANO ALVES";
  const merchantCity = "GUARUJA";
  const formattedAmount = amount.toFixed(2);

  function formatField(id, value) {
    const len = value.length.toString().padStart(2, "0");
    return `${id}${len}${value}`;
  }

  const gui = formatField("00", "br.gov.bcb.pix");
  const keyField = formatField("01", pixKey);
  const accountInfo = formatField("26", `${gui}${keyField}`);

  const catCode = formatField("52", "0000");
  const currency = formatField("53", "986"); // BRL
  const amountField = formatField("54", formattedAmount);
  const country = formatField("58", "BR");
  const nameField = formatField("59", merchantName.substring(0, 25));
  const cityField = formatField("60", merchantCity);
  
  const txidField = formatField("05", txid.replace(/[^A-Za-z0-9]/g, "").substring(0, 20) || "NATAL");
  const addData = formatField("62", txidField);

  let payloadWithoutCrc = `000201${accountInfo}${catCode}${currency}${amountField}${country}${nameField}${cityField}${addData}6304`;
  const crc = computeCrc16(payloadWithoutCrc);
  const finalPixPayload = `${payloadWithoutCrc}${crc}`;

  const textarea = document.getElementById("pix-copia-cola-textarea");
  if (textarea) textarea.value = finalPixPayload;

  renderQrCode(finalPixPayload);
}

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

let qrcodeInstance = null;
function setupQrCode() {
  const container = document.getElementById("qrcode-display");
  if (!container || typeof QRCode === "undefined") return;
  qrcodeInstance = new QRCode(container, {
    text: "padrinhogatos@gmail.com",
    width: 170,
    height: 170,
    colorDark: "#114c55",
    colorLight: "#ffffff",
    correctLevel: QRCode.CorrectLevel.M
  });
}

function renderQrCode(text) {
  if (qrcodeInstance) {
    qrcodeInstance.clear();
    qrcodeInstance.makeCode(text);
  } else {
    setupQrCode();
    if (qrcodeInstance) qrcodeInstance.makeCode(text);
  }
}

// =================================================================
// 5. FINALIZAÇÃO DO APADRINHAMENTO (UPLOAD PRIVADO + VERIFICAÇÃO IA HÍBRIDA)
// =================================================================
let isSubmittingSponsorship = false;

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === "string" ? reader.result : "";
      const idx = res.indexOf(",");
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error("Falha ao ler arquivo."));
    reader.readAsDataURL(file);
  });
}

async function finishSponsorship() {
  if (isSubmittingSponsorship) return;

  const cat = currentSponsorship.cat;
  if (!cat) return;

  if (!currentSponsorship.receiptFile) {
    setReceiptStatus("Por favor, anexe o print ou PDF do comprovante do Pix para liberar o Certificado.", "error");
    showToast("Anexe o comprovante do Pix primeiro! 📎");
    return;
  }

  const finishBtn = document.getElementById("btn-finish-sponsorship");
  const backBtn = document.getElementById("btn-backto-step-2");
  isSubmittingSponsorship = true;

  if (finishBtn) {
    finishBtn.disabled = true;
    finishBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Enviando comprovante...`;
  }
  if (backBtn) backBtn.disabled = true;
  setReceiptStatus("Enviando seu comprovante com segurança...", "info");

  const catKey = cat.name.toLowerCase().trim();
  const cleanSponsorName = sanitizeSponsorField(currentSponsorship.sponsorName, 80, "Padrinho Noel Anônimo");
  const cleanGiftName = sanitizeSponsorField(currentSponsorship.giftName, 80, "Presente de Natal");
  const cleanChosenName = (cat.isUnnamed && !cat.chosenName && currentSponsorship.amount >= 100)
    ? sanitizeSponsorField(currentSponsorship.chosenName, 40, "")
    : "";

  try {
    // 1. Subir comprovante para o bucket PRIVADO 'comprovantes' no Supabase Storage (para conferência da equipe)
    const receiptFile = currentSponsorship.receiptFile;
    const receiptPath = await uploadReceiptToSupabase(catKey, receiptFile);

    // 2. Registrar apadrinhamento no Supabase (batismo de gatinho sem nome envia alerta por e-mail; demais liberam na hora!)
    let confirmedChosenName = cleanChosenName || null;
    let savedViaApi = false;
    let verifyData = null;

    try {
      const verifyRes = await fetch("/api/verify-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          catKey,
          sponsorName: cleanSponsorName,
          sponsorEmail: currentSponsorship.sponsorEmail || "",
          gift: cleanGiftName,
          expectedAmount: currentSponsorship.amount || 15,
          receiptPath,
          chosenName: cleanChosenName,
          isUnnamed: Boolean(cat.isUnnamed)
        })
      });
      verifyData = await verifyRes.json().catch(() => null);
      if (verifyRes.ok && verifyData && verifyData.ok) {
        savedViaApi = true;
        confirmedChosenName = verifyData.chosenName || null;
      }
    } catch (apiErr) {
      console.warn("Fallback direto para Supabase:", apiErr);
    }

    // Caso especial: batismo de gatinho sem nome -> aguarda confirmação rápida e envia Certificado por e-mail!
    if (savedViaApi && verifyData && verifyData.decision === "pending_naming") {
      closeSponsorModal();
      openPendingModal(verifyData.message, verifyData.chosenName, verifyData.sponsorEmail);
      showToast("Pedido de batismo enviado! Você receberá o Certificado por e-mail! 💌🐾");
      return;
    }

    if (!savedViaApi) {
      const isNamingFallback = Boolean(cat.isUnnamed && !cat.chosenName && cleanChosenName);
      await saveSponsorshipToCloud(
        catKey,
        { name: cleanSponsorName, gift: cleanGiftName },
        receiptPath,
        {
          status: isNamingFallback ? "pendente" : "aprovado",
          amount: currentSponsorship.amount || 15,
          chosenName: confirmedChosenName,
          aiNotes: isNamingFallback ? "Batismo aguardando aprovação manual" : "Comprovante anexado no bucket privado"
        }
      );
      if (isNamingFallback) {
        closeSponsorModal();
        openPendingModal(
          `Recebemos seu comprovante e o pedido de batismo como "${cleanChosenName}"! Assim que nossa equipe confirmar o Pix, oficializaremos o nome no site.`,
          cleanChosenName,
          currentSponsorship.sponsorEmail
        );
        return;
      }
    }

    // 3. Liberar mural + batismo + Certificado na hora com confete!
    const newSponsor = {
      name: cleanSponsorName,
      gift: cleanGiftName,
      chosenName: confirmedChosenName
    };

    if (!Array.isArray(cat.sponsors)) cat.sponsors = [];
    cat.sponsors.unshift(newSponsor);
    cat.sponsorsCount = cat.sponsors.length;
    if (confirmedChosenName) {
      cat.chosenName = confirmedChosenName;
      cat.namedBy = cleanSponsorName;
    }

    const savedSponsors = JSON.parse(localStorage.getItem("mansao_cats_sponsors_map") || "{}");
    savedSponsors[catKey] = cat.sponsors;
    localStorage.setItem("mansao_cats_sponsors_map", JSON.stringify(savedSponsors));

    saveCatsData();
    applyAllFilters(false);
    updateStats();
    renderRecentlyNamedStrip();

    closeSponsorModal();
    openSuccessModal();
    showToast(
      confirmedChosenName
        ? `Comprovante enviado! ${confirmedChosenName} foi batizado(a) com sucesso! 🎉🐾`
        : "Comprovante enviado com sucesso! Obrigado pelo carinho! ❤️🐾"
    );
    return;
  } catch (err) {
    console.error("Erro ao finalizar apadrinhamento:", err);
    setReceiptStatus(err.message || "Erro ao enviar comprovante. Tente novamente.", "error");
    showToast("Ops! Não conseguimos enviar o comprovante. Tente novamente.");
    if (finishBtn) {
      finishBtn.disabled = false;
      finishBtn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> Tentar Enviar Novamente`;
    }
  } finally {
    isSubmittingSponsorship = false;
    if (backBtn) backBtn.disabled = false;
  }
}

// =================================================================
// 6. MODAL DE SUCESSO & GERAÇÃO ROBUSTA DE CERTIFICADO COM CTA
// =================================================================
function openSuccessModal() {
  const modal = document.getElementById("success-modal");
  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";

  if (typeof confetti === "function") {
    confetti({
      particleCount: 120,
      spread: 80,
      origin: { y: 0.6 },
      colors: ["#24bdcf", "#f59e1b", "#d9383a", "#ffffff"]
    });
  }

  document.getElementById("thankyou-cat-photo").src = currentSponsorship.cat.photo;
  document.getElementById("thankyou-cat-name").textContent = getCatDisplayName(currentSponsorship.cat);
  document.getElementById("thankyou-sponsor-name").textContent = currentSponsorship.sponsorName;
  document.getElementById("thankyou-gift-name").textContent = currentSponsorship.giftName;

  renderCertificateCanvas();
}

function closeSuccessModal() {
  const modal = document.getElementById("success-modal");
  modal.classList.add("hidden");
  document.body.style.overflow = "auto";
}

/**
 * Renderiza o Certificado para Instagram Stories (1080x1920)
 * Inclui:
 * - Foto / Ilustração do Gatinho com Gorro de Noel
 * - Nome do Padrinho e do Gatinho
 * - Presente
 * - Titular do Pix: FERNANDA GAGLIANO ALVES
 * - Sticker simulado de Link do Instagram
 * - QR Code dinâmico no canto para quem ver a imagem poder escanear!
 */
function renderCertificateCanvas(forceFallbackCat = false) {
  const canvas = document.getElementById("certificate-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = 1080;
  const H = 1920;

  canvas.width = W;
  canvas.height = H;

  // 1. Fundo Gradiente Turquesa Mansão dos Cats
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, "#1aa3b3");
  bgGrad.addColorStop(0.3, "#27c4d6");
  bgGrad.addColorStop(0.75, "#6ce0ec");
  bgGrad.addColorStop(1, "#f3fcfd");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Pontinhos e Estrelas de Neve Suaves no Fundo
  ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
  for (let i = 0; i < 65; i++) {
    const rx = (i * 127) % W;
    const ry = (i * 251) % H;
    const rSize = 3 + (i % 5);
    ctx.beginPath();
    ctx.arc(rx, ry, rSize, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Moldura Externa Dupla (Branca + Dourada)
  const margin = 45;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 6;
  roundRect(ctx, margin, margin, W - margin * 2, H - margin * 2, 40);
  ctx.stroke();

  ctx.strokeStyle = "rgba(245, 166, 35, 0.4)";
  ctx.lineWidth = 2;
  roundRect(ctx, margin + 14, margin + 14, W - (margin + 14) * 2, H - (margin + 14) * 2, 32);
  ctx.stroke();

  // 4. Cabeçalho de Textos
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 44px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("MANSÃO DOS CATS • GUARUJÁ/SP", W / 2, 280);

  ctx.fillStyle = "#fff4bd";
  ctx.font = "bold 32px 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("🐾 CAMPANHA SOLIDÁRIA DE NATAL 🎄", W / 2, 335);

  // 5. Faixa Dourada com Título Oficial (Perfeitamente centralizada e auto-ajustada)
  const certBannerY = 395;
  const certBannerH = 92;
  const certBannerW = 880;
  drawBanner(ctx, W / 2, certBannerY, certBannerW, certBannerH, "#f5a623");

  ctx.fillStyle = "#ffffff";
  let certFontSize = 42;
  ctx.font = `bold ${certFontSize}px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  const certBannerText = "CERTIFICADO DE PADRINHO NOEL";
  while (ctx.measureText(certBannerText).width > (certBannerW - 80) && certFontSize > 24) {
    certFontSize -= 2;
    ctx.font = `bold ${certFontSize}px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(certBannerText, W / 2, certBannerY + certBannerH / 2);

  // 6. Textos do Gatinho e Padrinho
  ctx.fillStyle = "#0c3f47";
  ctx.font = "bold 38px 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("Eu apadrinhei com muito amor o(a):", W / 2, 1100);

  // Nome do Gatinho em Destaque Festivo
  ctx.fillStyle = "#d9383a";
  let catNameFontSize = 72;
  ctx.font = `bold ${catNameFontSize}px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  const certCatDisplayName = getCatDisplayName(currentSponsorship.cat);
  const catNameText = `✨ ${certCatDisplayName} ✨`;
  while (ctx.measureText(catNameText).width > 860 && catNameFontSize > 36) {
    catNameFontSize -= 3;
    ctx.font = `bold ${catNameFontSize}px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  }
  ctx.fillText(catNameText, W / 2, 1185);

  // Card do Presente
  drawCardBox(ctx, W / 2 - 380, 1230, 760, 90, "rgba(255, 255, 255, 0.95)", "#24bdcf");
  ctx.fillStyle = "#124d56";
  ctx.font = "bold 34px 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(`Presente: ${currentSponsorship.giftName} 🎁`, W / 2, 1275);

  // Padrinho Nome
  ctx.fillStyle = "#0c3b42";
  ctx.font = "bold 36px 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("Padrinho(a) Oficial:", W / 2, 1370);

  ctx.fillStyle = "#b85d19";
  let sponsorFontSize = 52;
  ctx.font = `bold ${sponsorFontSize}px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  // Evita emoji com seletor de variação (❤️ U+FE0F) que quebra textAlign="center" no iOS WebKit
  const sponsorNameText = `🐾 ${currentSponsorship.sponsorName} 🐾`;
  while (ctx.measureText(sponsorNameText).width > 860 && sponsorFontSize > 30) {
    sponsorFontSize -= 3;
    ctx.font = `bold ${sponsorFontSize}px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  }
  const sponsorTextW = ctx.measureText(sponsorNameText).width;
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(sponsorNameText, (W - sponsorTextW) / 2, 1435);
  ctx.restore();

  // 7. Sticker de Toque no Link dos Stories (Chama muita atenção!)
  drawStickerLink(ctx, W / 2, 1500, 520, 60);

  // 8. Bloco de CTA e Chave Pix
  drawCardBox(ctx, 80, 1580, W - 160, 240, "#ffffff", "#f5a623");

  ctx.fillStyle = "#d9383a";
  ctx.font = "bold 36px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("Faça o Natal de um gatinho feliz você também!", W / 2, 1638);

  ctx.fillStyle = "#334155";
  ctx.font = "bold 28px 'Nunito', sans-serif";
  ctx.fillText("Chave Pix E-mail: padrinhogatos@gmail.com", W / 2, 1685);

  ctx.fillStyle = "#126b77";
  ctx.font = "bold 28px 'Nunito', sans-serif";
  ctx.fillText("Titular: FERNANDA GAGLIANO ALVES", W / 2, 1730);

  ctx.fillStyle = "#475569";
  ctx.font = "600 24px 'Nunito', sans-serif";
  ctx.fillText("Apadrinhe com sachê (R$ 15) ou vacinas (R$ 50 / R$ 100)! 🥫💉", W / 2, 1775);

  // Rodapé
  ctx.fillStyle = "rgba(13, 67, 74, 0.85)";
  ctx.font = "bold 26px 'Nunito', sans-serif";
  ctx.fillText("Link na Bio: @mansaodoscats • Guarujá/SP • #Adote", W / 2, 1865);
  ctx.restore();

  // 9. Desenhar Logo da Mansão
  drawLogoOnCanvas(ctx, W / 2, 150, 125);

  // 10. Desenhar Foto do Gatinho
  const catCenterX = W / 2;
  const catCenterY = 780;
  const catRadius = 210;

  if (forceFallbackCat) {
    drawVectorCatAvatar(ctx, catCenterX, catCenterY, catRadius, currentSponsorship.cat.name);
  } else {
    drawCatPhotoWithFallback(ctx, catCenterX, catCenterY, catRadius, currentSponsorship.cat.photo, currentSponsorship.cat.name);
  }
}

// Sticker estilo Instagram Stories
function drawStickerLink(ctx, cx, cy, w, h) {
  const x = cx - w / 2;
  const y = cy - h / 2;
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#e11d48";
  ctx.lineWidth = 3;
  ctx.shadowColor = "rgba(225, 29, 72, 0.25)";
  ctx.shadowBlur = 10;
  roundRect(ctx, x, y, w, h, 30);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#e11d48";
  ctx.font = "bold 26px 'Nunito', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("🔗 TOQUE NO LINK DO STORY!", cx, cy + 9);
  ctx.restore();
}

function drawLogoOnCanvas(ctx, cx, cy, size) {
  const logoSrc = (typeof MANSAO_LOGO_BASE64 !== "undefined" && MANSAO_LOGO_BASE64) ? MANSAO_LOGO_BASE64 : "assets/logo-mansao-dos-cats.jpg";
  const logoImg = new Image();
  logoImg.onload = () => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logoImg, cx - size / 2, cy - size / 2, size, size);
    ctx.restore();

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
    ctx.stroke();
  };
  logoImg.src = logoSrc;
}

// Desenho vetorial de Gorrinho de Papai Noel (100% nítido, proporcional e perfeito no celular)
function drawSantaHat(ctx, x, y, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(-0.16); // Leve inclinação natalina charmosa

  // Sombra suave do gorrinho
  ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;

  // 1. Corpo Vermelho Natalino do Gorro
  ctx.fillStyle = "#d9383a";
  ctx.beginPath();
  ctx.moveTo(-45, 0);
  ctx.bezierCurveTo(-40, -48, -15, -78, 24, -85);
  ctx.bezierCurveTo(50, -88, 62, -68, 54, -46);
  ctx.bezierCurveTo(48, -28, 42, -14, 45, 0);
  ctx.closePath();
  ctx.fill();

  // Brilho de profundidade
  ctx.fillStyle = "#ef4444";
  ctx.beginPath();
  ctx.moveTo(-32, -4);
  ctx.bezierCurveTo(-28, -42, -5, -65, 20, -74);
  ctx.bezierCurveTo(15, -52, 5, -20, 0, -4);
  ctx.closePath();
  ctx.fill();

  // 2. Pom-pom branco na ponta
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(0, 0, 0, 0.15)";
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.arc(60, -52, 16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#f1f5f9";
  ctx.beginPath();
  ctx.arc(58, -54, 12, 0, Math.PI * 2);
  ctx.fill();

  // 3. Faixa de Pelúcia Branca na Base
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(0, 0, 0, 0.2)";
  ctx.shadowBlur = 8;
  roundRect(ctx, -56, -4, 112, 28, 14);
  ctx.fill();

  // Puffs fofos de pelúcia na borda
  ctx.fillStyle = "#f8fafc";
  for (let bx = -44; bx <= 44; bx += 16) {
    ctx.beginPath();
    ctx.arc(bx, 10, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawCatPhotoWithFallback(ctx, cx, cy, radius, photoUrl, catName) {
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
  ctx.shadowBlur = 25;
  ctx.shadowOffsetY = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();

  const fallbackQueue = [photoUrl, ...getLocalPhotoCandidates(catName)].filter(
    (u, idx, arr) => u && u !== "assets/logo-mansao-dos-cats.jpg" && arr.indexOf(u) === idx
  );

  function tryLoadIndex(idx) {
    if (idx >= fallbackQueue.length) {
      drawVectorCatAvatar(ctx, cx, cy, radius, catName);
      return;
    }

    const src = fallbackQueue[idx];
    const catImg = new Image();
    if (/^https?:\/\//i.test(src) && !window.location.protocol.startsWith("file:")) {
      catImg.crossOrigin = "anonymous";
    }

    catImg.onload = () => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 6, 0, Math.PI * 2);
      ctx.clip();

      // Crop inteligente (cover) com foco superior em fotos verticais para não cortar a cabecinha dos gatinhos
      const imgW = catImg.naturalWidth || catImg.width;
      const imgH = catImg.naturalHeight || catImg.height;
      const side = Math.min(imgW, imgH);
      const sx = imgW > imgH ? (imgW - side) * (imgW / imgH > 1.65 ? 0.25 : 0.5) : 0;
      const sy = imgH > imgW ? (imgH - side) * 0.22 : 0;
      ctx.drawImage(catImg, sx, sy, side, side, cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.restore();

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      // Gorrinho de Papai Noel vetorial na borda superior da foto
      drawSantaHat(ctx, cx - radius * 0.52, cy - radius * 0.72, 1.05);
    };

    catImg.onerror = () => {
      tryLoadIndex(idx + 1);
    };

    catImg.src = src;
  }

  tryLoadIndex(0);
}

function drawVectorCatAvatar(ctx, cx, cy, radius, catName) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 6, 0, Math.PI * 2);
  ctx.fillStyle = "#fff8e7";
  ctx.fill();

  ctx.fillStyle = "#f5a623";
  ctx.beginPath();
  ctx.arc(cx, cy + 30, radius * 0.65, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx - 110, cy - 40);
  ctx.lineTo(cx - 50, cy - 120);
  ctx.lineTo(cx - 10, cy - 40);
  ctx.fillStyle = "#f5a623";
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx + 10, cy - 40);
  ctx.lineTo(cx + 50, cy - 120);
  ctx.lineTo(cx + 110, cy - 40);
  ctx.fillStyle = "#f5a623";
  ctx.fill();

  ctx.fillStyle = "#fbb6ce";
  ctx.beginPath();
  ctx.moveTo(cx - 95, cy - 40);
  ctx.lineTo(cx - 50, cy - 100);
  ctx.lineTo(cx - 25, cy - 40);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx + 25, cy - 40);
  ctx.lineTo(cx + 50, cy - 100);
  ctx.lineTo(cx + 95, cy - 40);
  ctx.fill();

  ctx.strokeStyle = "#4a5568";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx - 45, cy + 15, 18, 0.8 * Math.PI, 0.2 * Math.PI, true);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx + 45, cy + 15, 18, 0.8 * Math.PI, 0.2 * Math.PI, true);
  ctx.stroke();

  ctx.fillStyle = "#f472b6";
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy + 35);
  ctx.lineTo(cx + 12, cy + 35);
  ctx.lineTo(cx, cy + 48);
  ctx.fill();

  ctx.strokeStyle = "#718096";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy + 40); ctx.lineTo(cx - 90, cy + 32);
  ctx.moveTo(cx - 30, cy + 48); ctx.lineTo(cx - 95, cy + 50);
  ctx.moveTo(cx + 30, cy + 40); ctx.lineTo(cx + 90, cy + 32);
  ctx.moveTo(cx + 30, cy + 48); ctx.lineTo(cx + 95, cy + 50);
  ctx.stroke();

  ctx.restore();

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Gorrinho de Papai Noel vetorial
  drawSantaHat(ctx, cx - radius * 0.52, cy - radius * 0.72, 1.05);
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawBanner(ctx, cx, y, w, h, bgColor) {
  const x = cx - w / 2;
  ctx.save();
  ctx.fillStyle = bgColor;
  ctx.shadowColor = "rgba(0,0,0,0.18)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 6;
  roundRect(ctx, x, y, w, h, 24);
  ctx.fill();
  ctx.restore();
}

function drawCardBox(ctx, x, y, w, h, bgColor, borderColor) {
  ctx.save();
  ctx.fillStyle = bgColor;
  ctx.shadowColor = "rgba(0,0,0,0.12)";
  ctx.shadowBlur = 15;
  ctx.shadowOffsetY = 8;
  roundRect(ctx, x, y, w, h, 24);
  ctx.fill();

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 4;
  roundRect(ctx, x, y, w, h, 24);
  ctx.stroke();
  ctx.restore();
}

// =================================================================
// 7. COMPARTILHAMENTO E DOWNLOAD
// =================================================================
function downloadCertificate() {
  const canvas = document.getElementById("certificate-canvas");
  if (!canvas) return;

  const catName = currentSponsorship.cat ? getCatDisplayName(currentSponsorship.cat) : "Gatinho";

  try {
    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.download = `Certificado_Padrinho_Noel_${catName}.png`;
    link.href = dataUrl;
    link.click();
    showToast("Download iniciado! Agora é só postar nos Stories! 📸");
  } catch (err) {
    console.warn("Canvas com restrição de CORS, redesenhando com avatar seguro...", err);
    renderCertificateCanvas(true);
    setTimeout(() => {
      try {
        const safeUrl = canvas.toDataURL("image/png");
        const link = document.createElement("a");
        link.download = `Certificado_Padrinho_Noel_${catName}.png`;
        link.href = safeUrl;
        link.click();
        showToast("Certificado baixado com sucesso! 🐾");
      } catch (err2) {
        showToast("Dica: No Vercel/Netlify o download funciona 100% com a foto original! 🚀");
      }
    }, 100);
  }
}

function copyInstagramCaption() {
  const catName = currentSponsorship.cat ? getCatDisplayName(currentSponsorship.cat) : "um gatinho";
  const caption = 
    `🎄 Neste Natal, me tornei o Padrinho Noel de ${catName} da @mansaodoscats (Guarujá/SP)! 🐾🎅\n\n` +
    `Os gatinhos resgatados precisam muito do nosso carinho, sachês e vacinas para terem um fim de ano cheio de saúde e amor. ❤️\n\n` +
    `Faça como eu: escolha um gatinho para apadrinhar! Chave Pix: padrinhogatos@gmail.com (Titular: FERNANDA GAGLIANO ALVES) 🎁\n\n` +
    `#MansaoDosCats #Guaruja #NatalPet #ApadrinheUmGatinho #AdoteNaoCompre #GatosDoInstagram`;

  copyText(caption, document.getElementById("btn-copy-caption"));
}

// =================================================================
// 8. MODAL DE DIVULGAÇÃO GERAL DA CAMPANHA (CARD PERSONALIZADO)
// =================================================================
function openShareCampaignModal() {
  const modal = document.getElementById("share-campaign-modal");
  modal?.classList.remove("hidden");
  document.body.style.overflow = "hidden";

  // Inicializar o card personalizado com o nome atual ou placeholder
  const input = document.getElementById("supporter-name-input");
  if (input && !input.value.trim() && currentSponsorship.sponsorName) {
    input.value = currentSponsorship.sponsorName;
  }
  
  // Renderização inicial imediata
  renderSupporterCardCanvas();

  // No mobile, aguarda o carregamento das fontes para redesenhar perfeito
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      renderSupporterCardCanvas();
    });
  }

  // Redesenho extra garantido após 200ms para mobile WebKit
  setTimeout(() => {
    renderSupporterCardCanvas();
  }, 200);
}

function closeShareCampaignModal() {
  const modal = document.getElementById("share-campaign-modal");
  modal?.classList.add("hidden");
  document.body.style.overflow = "auto";
}

/**
 * Renderiza o Card de Apoio Personalizado no Canvas (1080x1920)
 * "Eu, [Nome], apoio o Natal da Mansão dos Cats!"
 */
function renderSupporterCardCanvas() {
  const canvas = document.getElementById("supporter-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = 1080;
  const H = 1920;

  canvas.width = W;
  canvas.height = H;

  const rawName = document.getElementById("supporter-name-input")?.value.trim();
  const supporterName = rawName || "Amigo(a) dos Cats";

  // 1. Fundo Gradiente Turquesa Mansão dos Cats
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, "#1495a4");
  bgGrad.addColorStop(0.32, "#23c1d4");
  bgGrad.addColorStop(0.78, "#68dbe8");
  bgGrad.addColorStop(1, "#f3fcfd");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Neve e Brilhos Suaves no Fundo
  ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
  for (let i = 0; i < 70; i++) {
    const rx = (i * 139) % W;
    const ry = (i * 269) % H;
    const rSize = 3 + (i % 5);
    ctx.beginPath();
    ctx.arc(rx, ry, rSize, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Moldura Externa Dupla (Branca + Dourada)
  const margin = 45;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 6;
  roundRect(ctx, margin, margin, W - margin * 2, H - margin * 2, 40);
  ctx.stroke();

  ctx.strokeStyle = "rgba(245, 166, 35, 0.45)";
  ctx.lineWidth = 2;
  roundRect(ctx, margin + 14, margin + 14, W - (margin + 14) * 2, H - (margin + 14) * 2, 32);
  ctx.stroke();

  // 4. Cabeçalho de Textos
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 40px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("MANSÃO DOS CATS • GUARUJÁ/SP", W / 2, 280);

  ctx.fillStyle = "#fff4bd";
  ctx.font = "bold 30px 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("🐾 CAMPANHA SOLIDÁRIA DE NATAL 🎄", W / 2, 335);

  // 5. Faixa Dourada Oficial de Apoio - 100% Centralizada Horizontal e Verticalmente
  const bannerY = 385;
  const bannerH = 92;
  const bannerW = 880;
  drawBanner(ctx, W / 2, bannerY, bannerW, bannerH, "#f5a623");

  ctx.fillStyle = "#ffffff";
  let bannerFontSize = 40;
  ctx.font = `bold ${bannerFontSize}px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  // Sem emoji ❤️ (U+FE0F) que causa bug de alinhamento à direita no Canvas do iOS WebKit
  const bannerText = "EU APOIO O NATAL DOS CATS!";
  while (ctx.measureText(bannerText).width > (bannerW - 80) && bannerFontSize > 24) {
    bannerFontSize -= 2;
    ctx.font = `bold ${bannerFontSize}px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  }
  const bannerTextW = ctx.measureText(bannerText).width;
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(bannerText, (W - bannerTextW) / 2, bannerY + bannerH / 2);
  ctx.restore();

  // 6. Ilustração Central Fofa de Gatinho Natalino da Mansão
  const catCenterX = W / 2;
  const catCenterY = 730;
  const catRadius = 195;
  drawVectorCatAvatar(ctx, catCenterX, catCenterY, catRadius, "Mansão");

  // 7. Texto Personalizado do Apoiador com Alinhamento e Espaçamento Impecáveis
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "#0c3f47";
  ctx.font = "bold 34px 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("Eu,", W / 2, 985);

  // Nome do Apoiador com auto-ajuste de tamanho (evita estourar a tela se o nome for grande)
  let nameFontSize = 64;
  ctx.font = `bold ${nameFontSize}px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  while (ctx.measureText(`✨ ${supporterName} ✨`).width > 860 && nameFontSize > 30) {
    nameFontSize -= 3;
    ctx.font = `bold ${nameFontSize}px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  }
  ctx.fillStyle = "#d9383a";
  ctx.fillText(`✨ ${supporterName} ✨`, W / 2, 1055);

  // Frase de apoio com auto-ajuste
  ctx.fillStyle = "#124d56";
  let supportFontSize = 36;
  ctx.font = `bold ${supportFontSize}px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  const supportText = "apoio o Natal da Mansão dos Cats!";
  while (ctx.measureText(supportText).width > 860 && supportFontSize > 24) {
    supportFontSize -= 2;
    ctx.font = `bold ${supportFontSize}px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  }
  ctx.fillText(supportText, W / 2, 1125);

  // 8. Card de Manifesto / Frase Emocionante
  drawCardBox(ctx, W / 2 - 420, 1180, 840, 160, "rgba(255, 255, 255, 0.95)", "#24bdcf");
  ctx.fillStyle = "#164e57";
  ctx.font = "600 28px 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText('"Estou junto nessa corrente do bem para que nenhum', W / 2, 1235);
  ctx.fillText('gatinho resgatado fique sem sachê, ração e amor!" 🥫🥣', W / 2, 1285);

  // 9. Sticker de Toque no Link dos Stories
  drawStickerLink(ctx, W / 2, 1395, 520, 60);

  // 10. Bloco Informativo de CTA e Pix da Campanha
  drawCardBox(ctx, 75, 1475, W - 150, 260, "#ffffff", "#f5a623");

  ctx.fillStyle = "#d9383a";
  ctx.font = "bold 35px 'Fredoka', 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("Participe você também! Apadrinhe um gatinho!", W / 2, 1530);

  ctx.fillStyle = "#334155";
  ctx.font = "bold 28px 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("Chave Pix E-mail: padrinhogatos@gmail.com", W / 2, 1585);

  ctx.fillStyle = "#126b77";
  ctx.font = "bold 28px 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("Titular: FERNANDA GAGLIANO ALVES", W / 2, 1635);

  ctx.fillStyle = "#475569";
  ctx.font = "600 25px 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("Presenteie com sachê (R$ 15) ou vacinas (R$ 50 / R$ 100)! 🎁", W / 2, 1680);

  // Rodapé
  ctx.fillStyle = "rgba(13, 67, 74, 0.85)";
  ctx.font = "bold 26px 'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("Link na Bio: @mansaodoscats • Guarujá/SP • #NatalDosCats", W / 2, 1860);

  ctx.restore();

  // Logo da Mansão no Topo
  drawLogoOnCanvas(ctx, W / 2, 150, 125);
}

function downloadSupporterCard() {
  const canvas = document.getElementById("supporter-canvas");
  if (!canvas) return;

  const rawName = document.getElementById("supporter-name-input")?.value.trim();
  const safeName = (rawName || "Amigo").replace(/[^a-zA-Z0-9]/g, "_");

  try {
    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.download = `Eu_Apoio_o_Natal_da_Mansao_dos_Cats_${safeName}.png`;
    link.href = dataUrl;
    link.click();
    showToast("Card de apoio baixado! Agora é só postar nos Stories! 📸✨");
  } catch (err) {
    console.error("Erro ao baixar card de apoio", err);
    showToast("Erro ao baixar o card. Tente novamente!");
  }
}

function copyCampaignGeneralText() {
  const rawName = document.getElementById("supporter-name-input")?.value.trim();
  const nameLine = rawName ? `Eu (${rawName}) apoio e divulgo` : `Eu apoio e divulgo`;

  const text = 
    `🎄🐾 ${nameLine} a Campanha de Natal da Mansão dos Cats (Guarujá/SP)! 🎅❤️\n\n` +
    `Neste fim de ano, os gatinhos resgatados precisam muito da nossa ajuda para terem uma ceia gostosa e potinhos cheios. Você pode apadrinhar um gatinho com um sachê (R$ 15), ração ou areia e espalhar essa corrente do bem!\n\n` +
    `👉 Chave Pix: padrinhogatos@gmail.com\n` +
    `👉 Titular da Conta: FERNANDA GAGLIANO ALVES\n` +
    `👉 Instagram Oficial: @mansaodoscats\n\n` +
    `Acesse https://natal-mansao-dos-cats.vercel.app/ para escolher o seu gatinho e apadrinhar! 🐾✨\n\n` +
    `#MansaoDosCats #Guaruja #NatalPet #EuApoio #ApadrinheUmGatinho #AdoteNaoCompre`;
  copyText(text);
}

function copyCampaignSiteLink() {
  copyText(window.location.href);
}

// =================================================================
// 9. PARSER DA PLANILHA GOOGLE SHEETS (CSV RFC 4180)
// =================================================================
function parseCsvText(csv) {
  if (!csv || typeof csv !== "string") return [];

  let rows = [];

  // 1. Tentar com PapaParse (padrão ouro em CSV com quebras de linha e aspas)
  if (typeof Papa !== "undefined" && Papa.parse) {
    const parsed = Papa.parse(csv, {
      header: false,
      skipEmptyLines: true
    });
    rows = parsed.data || [];
  } else {
    // 2. Fallback robusto RFC 4180 (respeita quebras de linha dentro de células com aspas)
    rows = parseCsvRFC4180(csv);
  }

  if (rows.length < 2) return [];

  // Identificar índices das colunas a partir do cabeçalho
  const header = rows[0].map(h => (h || "").toString().toLowerCase().trim().replace(/["']/g, ""));
  let idxNome = header.indexOf("nome");
  let idxIdade = header.indexOf("idade");
  let idxCategoria = header.indexOf("categoria");
  let idxTipo = header.indexOf("tipo");
  let idxTags = header.indexOf("tags");
  let idxFoto = header.indexOf("foto");
  let idxHistorinha = header.indexOf("historinha");
  let idxPadrinhos = header.findIndex(h => h.includes("padrinho") || h.includes("sponsor"));
  let idxCor = header.findIndex(h => {
    const cleanH = h.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    return cleanH === "cor" || cleanH === "cores" || cleanH === "pelagem" || cleanH === "cor do gato" || cleanH === "color";
  });

  // Fallbacks de índice caso cabeçalho varie
  if (idxNome === -1) idxNome = 0;
  if (idxIdade === -1) idxIdade = 1;
  if (idxCategoria === -1) idxCategoria = 2;
  if (idxTipo === -1) idxTipo = 3;
  if (idxTags === -1) idxTags = 4;
  if (idxFoto === -1) idxFoto = 5;
  if (idxHistorinha === -1) idxHistorinha = 6;

  const cats = [];
  let idCounter = 1;

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    if (!cols || cols.length === 0) continue;

    const clean = (val) => val ? val.toString().trim() : "";
    
    // Higienização completa do nome do gatinho (evita cards fantasmas como ,")
    const rawNome = clean(cols[idxNome]).replace(/^["',.\s]+|["',.\s]+$/g, "").trim();
    const alphaOnly = rawNome.replace(/[^a-zA-ZÀ-ÿ0-9]/g, "");

    // Pular linhas vazias, fantasmas, apenas pontuações ou cabeçalhos repetidos
    if (!rawNome || alphaOnly.length < 2 || rawNome.toLowerCase() === "nome") {
      continue;
    }
    const nome = rawNome;

    const idade = clean(cols[idxIdade]).replace(/^["']|["']$/g, "").trim();
    const categoria = clean(cols[idxCategoria]).toLowerCase() || "aguardando";
    const tipo = clean(cols[idxTipo]).toLowerCase() || "adulto";
    const tagsRaw = clean(cols[idxTags]);
    const fotoRaw = clean(cols[idxFoto]).replace(/^["']|["']$/g, "").trim();
    const historinha = clean(cols[idxHistorinha]).replace(/^["']|["']$/g, "").trim() || `Gatinho resgatado pela Mansão dos Cats no Guarujá/SP.`;

    // Limpar aspas das tags (ex: ""Carinhosa"", ""Gosta de Colo"" -> Carinhosa, Gosta de Colo)
    const cleanTags = tagsRaw
      .replace(/["']/g, "")
      .split(",")
      .map(t => t.trim())
      .filter(t => t.length > 0);

    // Resolver foto (ImgBB direto, Google Drive, GitHub ou pastas locais fotos gatos/ e assets/gatos/)
    const foto = formatPhotoUrl(fotoRaw, nome);

    // Padrinhos preenchidos diretamente na planilha (caso a Fernanda adicione lá)
    let sheetSponsors = [];
    if (idxPadrinhos !== -1 && cols[idxPadrinhos]) {
      const pRaw = clean(cols[idxPadrinhos]).replace(/^["']|["']$/g, "").trim();
      if (pRaw) {
        sheetSponsors = pRaw.split(/[,;\n]/).map(p => p.trim()).filter(p => p.length > 1).map(p => ({
          name: p,
          gift: "Presente de Natal"
        }));
      }
    }

    const normalizedTipo = tipo.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const isUnnamed = /sem\s*nome|batism|batizar/.test(normalizedTipo);
    const resolvedType = isUnnamed
      ? "sem-nome"
      : (/filhot|beb/.test(normalizedTipo)
        ? "filhote"
        : (/especial|idos|senior|deficien|patinha|fiv|felv/.test(normalizedTipo) ? "especial" : "adulto"));

    const rawCor = idxCor !== -1 ? clean(cols[idxCor]) : "";
    const resolvedColor = extractCatColors(rawCor, cleanTags, historinha);

    cats.push({
      id: idCounter++,
      name: nome,
      age: idade || "Adulto",
      category: categoria.includes("apadrinhado") ? "apadrinhado" : "aguardando",
      type: resolvedType,
      isUnnamed,
      chosenName: null,
      namedBy: null,
      colorLabel: resolvedColor.colorLabel,
      colorKeys: resolvedColor.colorKeys,
      tags: cleanTags.length ? cleanTags : ["Carinhoso", "Castrado"],
      photo: foto || "assets/logo-mansao-dos-cats.jpg",
      bio: historinha,
      sponsorsCount: sheetSponsors.length,
      sponsors: sheetSponsors
    });
  }

  return cats;
}

// Tokenizador de Máquina de Estados RFC 4180
function parseCsvRFC4180(text) {
  const rows = [];
  let row = [''];
  let insideQuote = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];

    if (c === '"') {
      if (insideQuote && next === '"') {
        row[row.length - 1] += '"';
        i++;
      } else {
        insideQuote = !insideQuote;
      }
    } else if (c === ',' && !insideQuote) {
      row.push('');
    } else if ((c === '\r' || c === '\n') && !insideQuote) {
      if (c === '\r' && next === '\n') {
        i++;
      }
      rows.push(row);
      row = [''];
    } else {
      row[row.length - 1] += c;
    }
  }

  if (row.length > 1 || row[0] !== '') {
    rows.push(row);
  }

  return rows;
}

// =================================================================
// 10. UTILITÁRIOS (Toast & Clipboard)
// =================================================================
function copyText(text, btnElement = null) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      showToast("Copiado com sucesso! 📋");
      triggerButtonFeedback(btnElement);
    }).catch(() => fallbackCopy(text, btnElement));
  } else {
    fallbackCopy(text, btnElement);
  }
}

function fallbackCopy(text, btnElement) {
  const tempInput = document.createElement("textarea");
  tempInput.value = text;
  document.body.appendChild(tempInput);
  tempInput.select();
  document.execCommand("copy");
  document.body.removeChild(tempInput);
  showToast("Copiado com sucesso! 📋");
  triggerButtonFeedback(btnElement);
}

function triggerButtonFeedback(btn) {
  if (!btn) return;
  const originalHtml = btn.innerHTML;
  btn.innerHTML = `<i class="fa-solid fa-check"></i> Copiado!`;
  setTimeout(() => {
    btn.innerHTML = originalHtml;
  }, 2000);
}

function showToast(message) {
  const toast = document.getElementById("toast");
  const msgEl = document.getElementById("toast-message");
  if (!toast || !msgEl) return;

  msgEl.textContent = message;
  toast.classList.remove("hidden");

  setTimeout(() => {
    toast.classList.add("hidden");
  }, 3200);
}
