// Cadernex — gera /l/<link-da-loja>/index.html com a foto e o nome da loja (prévia do WhatsApp).
// Roda no GitHub Actions (.github/workflows/previas.yml). Só usa dados públicos das lojas.
import fs from "node:fs";
const cfg = fs.readFileSync("config.js", "utf8");
const URL_ = cfg.match(/SUPABASE_URL:"([^"]+)"/)[1], KEY = cfg.match(/SUPABASE_KEY:"([^"]+)"/)[1];
const r = await fetch(`${URL_}/rest/v1/rpc/lojas_link_previa`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" }, body: "{}" });
if (!r.ok) { console.error("rpc", r.status, await r.text()); process.exit(1); }
const lojas = await r.json();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const img = (l) => l.capa_v ? `${URL_}/storage/v1/object/public/produtos/${l.id}/capa.jpg?v=${l.capa_v}`
  : l.logo_v ? `${URL_}/storage/v1/object/public/produtos/${l.id}/logo.jpg?v=${l.logo_v}` : "https://cadernex.com.br/delivery-hero.jpg";
const page = (l, chave) => {
  const nome = esc(l.nome), desc = esc(`Peça da ${l.nome}${l.bairro ? `, ${l.bairro}` : ""}, pelo Cadernex Delivery. Pague por Pix e receba em casa ou retire na loja.`);
  const destino = `https://cadernex.com.br/?loja=${encodeURIComponent(chave)}`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${nome} · Cadernex Delivery</title><meta name="description" content="${desc}"><meta name="robots" content="noindex">
<meta property="og:type" content="website"><meta property="og:site_name" content="Cadernex Delivery"><meta property="og:title" content="${nome} · Cadernex Delivery">
<meta property="og:description" content="${desc}"><meta property="og:image" content="${esc(img(l))}"><meta property="og:url" content="https://cadernex.com.br/l/${esc(chave)}/">
<meta name="twitter:card" content="summary_large_image"><link rel="canonical" href="${esc(destino)}">
<meta http-equiv="refresh" content="0;url=${esc(destino)}"><script>location.replace(${JSON.stringify(destino)})</script>
<style>body{font-family:system-ui,sans-serif;background:#0b0f14;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0}a{color:#f3ba2f}</style></head>
<body><p>Abrindo a ${nome} no Cadernex… <a href="${esc(destino)}">toque aqui</a></p></body></html>`;
};
fs.rmSync("l", { recursive: true, force: true });
let n = 0;
for (const l of lojas) {
  for (const chave of new Set([l.slug, l.id].filter(Boolean))) {
    fs.mkdirSync(`l/${chave}`, { recursive: true });
    fs.writeFileSync(`l/${chave}/index.html`, page(l, chave)); n++;
  }
}
console.log(`prévias geradas: ${n} (${lojas.length} lojas)`);
