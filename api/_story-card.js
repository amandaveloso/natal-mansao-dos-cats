import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { SITE_URL, escapeHtml, sanitizeText } from "./_mailer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveFontFiles() {
  const candidates = [
    path.join(__dirname, "_fonts", "Nunito-Bold.ttf"),
    path.join(__dirname, "_fonts", "Nunito-Black.ttf"),
    path.join(process.cwd(), "api", "_fonts", "Nunito-Bold.ttf"),
    path.join(process.cwd(), "api", "_fonts", "Nunito-Black.ttf")
  ];
  const found = [];
  for (const p of candidates) {
    if (fs.existsSync(p) && !found.includes(p)) {
      found.push(p);
    }
  }
  return found;
}

async function fetchImageAsDataUri(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") || "image/jpeg").split(";")[0].trim().toLowerCase();
    // Resvg decodes PNG and JPEG natively
    const mime = contentType === "image/png" ? "image/png" : "image/jpeg";
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) return null;
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch (err) {
    console.warn("Could not fetch image for Story card:", url, err.message);
    return null;
  }
}

function buildNamingStoryCardSvg({ chosenName, sponsorName, catDataUri, logoDataUri }) {
  const cleanChosen = sanitizeText(chosenName, 32, "Nosso Bebê");
  const cleanSponsor = sanitizeText(sponsorName, 44, "um(a) padrinho(a) especial");
  const upperChosen = cleanChosen.toUpperCase();

  // Dynamic font sizing so longer names never overflow pills or borders
  const nameFontSize = upperChosen.length <= 13 ? 46 : upperChosen.length <= 18 ? 38 : 31;
  const subLine2 = `por ${cleanSponsor} e ganhou um nome cheio de amor!`;
  const sub2Size = subLine2.length <= 52 ? 31 : subLine2.length <= 64 ? 26 : 22;

  const thankLine = `Obrigado de coração, ${cleanSponsor}, por fazer parte da história dele!`;
  const thankSize = thankLine.length <= 62 ? 27 : thankLine.length <= 76 ? 23 : 20;

  const escChosen = escapeHtml(upperChosen);
  const escSub2 = escapeHtml(subLine2);
  const escThank = escapeHtml(thankLine);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#0b8393"/>
      <stop offset="30%" stop-color="#1aa8ba"/>
      <stop offset="68%" stop-color="#5fd2df"/>
      <stop offset="100%" stop-color="#d6f6fa"/>
    </linearGradient>

    <linearGradient id="goldRibbon" x1="0%" y1="0%" x2="100%" y2="15%">
      <stop offset="0%" stop-color="#ba7e14"/>
      <stop offset="45%" stop-color="#f2c45a"/>
      <stop offset="100%" stop-color="#c48316"/>
    </linearGradient>

    <linearGradient id="goldBox" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#b67812"/>
      <stop offset="50%" stop-color="#dea030"/>
      <stop offset="100%" stop-color="#b87812"/>
    </linearGradient>

    <linearGradient id="greenSeal" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#10a570"/>
      <stop offset="100%" stop-color="#05845a"/>
    </linearGradient>

    <linearGradient id="redCta" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#e03438"/>
      <stop offset="100%" stop-color="#ae181c"/>
    </linearGradient>

    <clipPath id="logoClip">
      <circle cx="540" cy="131" r="83"/>
    </clipPath>

    <clipPath id="catClip">
      <rect x="246" y="508" width="588" height="568" rx="28" ry="28"/>
    </clipPath>
  </defs>

  <!-- 1. Fundo Gradiente Turquesa Mansão dos Cats -->
  <rect x="0" y="0" width="1080" height="1920" fill="url(#bgGrad)"/>

  <!-- 2. Moldura Dourada Dupla -->
  <rect x="24" y="24" width="1032" height="1872" rx="54" ry="54" fill="none" stroke="#fff0bc" stroke-opacity="0.88" stroke-width="4"/>
  <rect x="35" y="35" width="1010" height="1850" rx="46" ry="46" fill="none" stroke="#fff8dc" stroke-opacity="0.48" stroke-width="2"/>

  <!-- 3. Flocos de Neve, Brilhos e Confetes Festivos -->
  <g stroke="#ffffff" stroke-opacity="0.44" stroke-width="2.6" stroke-linecap="round">
    <g transform="translate(175,195)">
      <line x1="0" y1="-30" x2="0" y2="30"/><line x1="-26" y1="-15" x2="26" y2="15"/><line x1="-26" y1="15" x2="26" y2="-15"/>
    </g>
    <g transform="translate(905,240)">
      <line x1="0" y1="-32" x2="0" y2="32"/><line x1="-28" y1="-16" x2="28" y2="16"/><line x1="-28" y1="16" x2="28" y2="-16"/>
    </g>
    <g transform="translate(118,760)">
      <line x1="0" y1="-26" x2="0" y2="26"/><line x1="-22" y1="-13" x2="22" y2="13"/><line x1="-22" y1="13" x2="22" y2="-13"/>
    </g>
    <g transform="translate(962,790)">
      <line x1="0" y1="-28" x2="0" y2="28"/><line x1="-24" y1="-14" x2="24" y2="14"/><line x1="-24" y1="14" x2="24" y2="-14"/>
    </g>
    <g transform="translate(108,1095)">
      <line x1="0" y1="-22" x2="0" y2="22"/><line x1="-19" y1="-11" x2="19" y2="11"/><line x1="-19" y1="11" x2="19" y2="-11"/>
    </g>
    <g transform="translate(972,1095)">
      <line x1="0" y1="-22" x2="0" y2="22"/><line x1="-19" y1="-11" x2="19" y2="11"/><line x1="-19" y1="11" x2="19" y2="-11"/>
    </g>
  </g>

  <!-- Estrelas Douradas 4 Pontas -->
  <g fill="#ffe88f" fill-opacity="0.92">
    <polygon points="288,111 293,130 312,135 293,140 288,159 283,140 264,135 283,130"/>
    <polygon points="835,119 841,139 861,145 841,151 835,171 829,151 809,145 829,139"/>
    <polygon points="155,534 161,554 181,560 161,566 155,586 149,566 129,560 149,554"/>
    <polygon points="922,566 927,585 946,590 927,595 922,614 917,595 898,590 917,585"/>
    <polygon points="162,998 167,1015 184,1020 167,1025 162,1042 157,1025 140,1020 157,1015"/>
    <polygon points="915,989 921,1009 941,1015 921,1021 915,1041 909,1021 889,1015 909,1009"/>
  </g>

  <!-- Confetinhos Festivos -->
  <rect x="125" y="646" width="20" height="9" rx="4" fill="#ffe27a" transform="rotate(-28 135 650)"/>
  <rect x="934" y="670" width="22" height="9" rx="4" fill="#ffe27a" transform="rotate(32 945 675)"/>
  <rect x="163" y="896" width="18" height="8" rx="4" fill="#f05c5f" transform="rotate(40 172 900)"/>
  <rect x="903" y="891" width="18" height="8" rx="4" fill="#f05c5f" transform="rotate(-36 912 895)"/>
  <rect x="139" y="1101" width="18" height="8" rx="4" fill="#ffffff" fill-opacity="0.85" transform="rotate(-20 148 1105)"/>
  <rect x="923" y="1091" width="18" height="8" rx="4" fill="#ffffff" fill-opacity="0.85" transform="rotate(25 932 1095)"/>

  <!-- 4. Logo Circular Mansão dos Cats -->
  <circle cx="540" cy="139" r="89" fill="#053740" fill-opacity="0.28"/>
  <circle cx="540" cy="131" r="90" fill="#ffffff"/>
  <circle cx="540" cy="131" r="83" fill="#58cee0"/>
  ${logoDataUri ? `<image href="${logoDataUri}" x="467" y="56" width="146" height="146" preserveAspectRatio="xMidYMid meet" clip-path="url(#logoClip)"/>` : ""}

  <!-- 5. Cabeçalho da Marca -->
  <text x="542" y="259" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="31" letter-spacing="1.5" fill="#06363e" fill-opacity="0.42">MANSÃO DOS CATS • GUARUJÁ/SP</text>
  <text x="540" y="256" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="31" letter-spacing="1.5" fill="#ffffff">MANSÃO DOS CATS • GUARUJÁ/SP</text>

  <!-- 6. Faixa Dourada Festiva -->
  <polygon points="101,294 173,294 173,370 101,370 127,332" fill="#a46c10"/>
  <polygon points="979,294 907,294 907,370 979,370 953,332" fill="#a46c10"/>
  <rect x="147" y="286" width="790" height="80" rx="18" ry="18" fill="#4e2a04" fill-opacity="0.28"/>
  <rect x="145" y="278" width="790" height="80" rx="18" ry="18" fill="url(#goldRibbon)" stroke="#fff5cc" stroke-width="2.5"/>
  <text x="542" y="335" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="45" fill="#5c3004" fill-opacity="0.48">ELE GANHOU UM NOME!</text>
  <text x="540" y="332" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="45" fill="#ffffff">ELE GANHOU UM NOME!</text>

  <!-- 7. Subtítulo com Agradecimento ao Padrinho/Madrinha -->
  <text x="542" y="409" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="31" fill="#06363e" fill-opacity="0.42">Nosso bebê foi apadrinhado com a vacinação completa</text>
  <text x="540" y="406" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="31" fill="#ffffff">Nosso bebê foi apadrinhado com a vacinação completa</text>

  <text x="542" y="451" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="${sub2Size}" fill="#06363e" fill-opacity="0.42">${escSub2}</text>
  <text x="540" y="448" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="${sub2Size}" fill="#fff5b6">${escSub2}</text>

  <!-- 8. Retrato Protagonista do Gatinho -->
  <rect x="210" y="476" width="660" height="640" rx="48" ry="48" fill="#fff2b9" fill-opacity="0.22"/>
  <rect x="226" y="502" width="628" height="608" rx="40" ry="40" fill="#063841" fill-opacity="0.22"/>
  <rect x="230" y="492" width="620" height="600" rx="40" ry="40" fill="#ffffff" stroke="#ecba4c" stroke-width="5"/>
  <rect x="246" y="508" width="588" height="568" rx="28" ry="28" fill="#eaf8fa"/>
  ${catDataUri ? `<image href="${catDataUri}" x="246" y="508" width="588" height="568" preserveAspectRatio="xMidYMid slice" clip-path="url(#catClip)"/>` : ""}

  <!-- Gorrinho de Noel no canto superior esquerdo -->
  <path d="M 208 544 C 216 462, 286 446, 334 496 C 298 504, 280 524, 268 552 Z" fill="#da262a" stroke="#911418" stroke-width="3.5"/>
  <ellipse cx="238" cy="548" rx="46" ry="16" transform="rotate(-24 238 548)" fill="#ffffff" stroke="#d7e0e8" stroke-width="3"/>
  <circle cx="336" cy="496" r="14" fill="#ffffff" stroke="#d7e0e8" stroke-width="3"/>

  <!-- Selo Verde "APADRINHADO!" no canto superior direito (com check vetorial SVG) -->
  <rect x="612" y="480" width="256" height="52" rx="26" ry="26" fill="#000000" fill-opacity="0.24"/>
  <rect x="612" y="474" width="256" height="52" rx="26" ry="26" fill="url(#greenSeal)" stroke="#ffffff" stroke-width="3.5"/>
  <polyline points="640,500 648,509 664,491" fill="none" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="756" y="508" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="22" fill="#ffffff">APADRINHADO!</text>

  <!-- Plaquinha Dourada com Nome Oficial (estrelas vetoriais 5 pontas nas laterais) -->
  <rect x="255" y="1060" width="570" height="82" rx="41" ry="41" fill="#3c2002" fill-opacity="0.32"/>
  <rect x="255" y="1052" width="570" height="82" rx="41" ry="41" fill="url(#goldRibbon)" stroke="#ffffff" stroke-width="5"/>
  <polygon points="298,1076 303,1088 316,1089 306,1097 309,1110 298,1103 287,1110 290,1097 280,1089 293,1088" fill="#ffffff"/>
  <polygon points="782,1076 787,1088 800,1089 790,1097 793,1110 782,1103 771,1110 774,1097 764,1089 777,1088" fill="#ffffff"/>
  <text x="542" y="1111" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="${nameFontSize}" fill="#582e02" fill-opacity="0.45">${escChosen}</text>
  <text x="540" y="1108" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="${nameFontSize}" fill="#ffffff">${escChosen}</text>

  <!-- Agradecimento Personalizado -->
  <text x="540" y="1188" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="${thankSize}" fill="#0c4a54">${escThank}</text>

  <!-- 9. Caixa Branca Inferior (Convite para Batizar Outros Gatinhos) -->
  <rect x="84" y="1244" width="912" height="382" rx="34" ry="34" fill="#08414a" fill-opacity="0.20"/>
  <rect x="84" y="1236" width="912" height="382" rx="34" ry="34" fill="#ffffff" stroke="#deb256" stroke-width="4.5"/>

  <rect x="106" y="1258" width="868" height="196" rx="24" ry="24" fill="url(#goldBox)"/>
  <text x="542" y="1307" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="31" fill="#4f2c02" fill-opacity="0.4">AINDA TEMOS GATINHOS PARA BATISMO!</text>
  <text x="540" y="1304" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="31" fill="#ffffff">AINDA TEMOS GATINHOS PARA BATISMO!</text>
  <text x="540" y="1354" text-anchor="middle" font-family="Nunito" font-weight="700" font-size="26" fill="#ffffff">Quer escolher o nome de um bebê resgatado?</text>
  <text x="540" y="1390" text-anchor="middle" font-family="Nunito" font-weight="700" font-size="26" fill="#ffffff">Apadrinhe com a Vacinação Completa (2 doses • R$ 100)</text>
  <text x="540" y="1426" text-anchor="middle" font-family="Nunito" font-weight="700" font-size="26" fill="#ffffff">e receba o Certificado Oficial no seu e-mail!</text>

  <!-- Coração Vermelho + Mensagem de Mimo -->
  <path d="M 186 1552 C 154 1532, 150 1500, 170 1496 C 180 1494, 186 1504, 186 1510 C 186 1504, 192 1494, 202 1496 C 222 1500, 218 1532, 186 1552 Z" fill="#ca262a"/>
  <text x="242" y="1518" font-family="Nunito" font-weight="900" font-size="28" fill="#164851">
    E qualquer mimo <tspan fill="#c62428">(a partir de R$ 15)</tspan> já ajuda
  </text>
  <text x="242" y="1558" font-family="Nunito" font-weight="900" font-size="28" fill="#164851">
    muito os gatinhos que ainda aguardam!
  </text>

  <!-- 10. Botão CTA Vermelho (com seta vetorial SVG) -->
  <rect x="130" y="1673" width="820" height="82" rx="41" ry="41" fill="#821216" fill-opacity="0.33"/>
  <rect x="130" y="1666" width="820" height="82" rx="41" ry="41" fill="url(#redCta)" stroke="#ffffff" stroke-width="4.5"/>
  <text x="524" y="1718" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="30" fill="#ffffff">TOQUE NO LINK PARA BATIZAR UM GATINHO!</text>
  <path d="M 884 1694 L 884 1718 M 874 1709 L 884 1720 L 894 1709" fill="none" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>

  <!-- 11. Rodapé -->
  <text x="540" y="1814" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="26" fill="#164851">@mansaodoscats • natal-mansao-dos-cats.vercel.app</text>
</svg>`;
}

export async function generateNamingStoryCardPng({ chosenName, sponsorName, catPhotoUrl }) {
  const logoUrl = `${SITE_URL}/assets/logo-mansao-dos-cats.jpg`;
  const [catDataUri, logoDataUri] = await Promise.all([
    fetchImageAsDataUri(catPhotoUrl || logoUrl),
    fetchImageAsDataUri(logoUrl)
  ]);

  const svg = buildNamingStoryCardSvg({
    chosenName,
    sponsorName,
    catDataUri: catDataUri || logoDataUri,
    logoDataUri
  });

  const fontFiles = resolveFontFiles();
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1080 },
    font: {
      fontFiles,
      loadSystemFonts: fontFiles.length === 0,
      defaultFontFamily: "Nunito"
    }
  });

  const rendered = resvg.render();
  return Buffer.from(rendered.asPng());
}
