/* Cadernex — Delivery das lojas
   Lojista: cardápio com foto e categoria, abrir/fechar a loja e o link próprio pra mandar aos clientes.
   Cliente: lojas perto, cardápio por categoria, carrinho e pedido enviado pelo WhatsApp da loja.
   A loja confirma e chama o motoboy do Cadernex. */
(function(){
const V=$("v-lojas");if(!V)return;
const CFG=window.CORRE_CONFIG||{},SITE="https://cadernex.com.br/";
const LINK_KEY="cx-loja-link",CART_KEY="cx-dl-cart";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const so=v=>String(v||"").replace(/\D/g,"");
const ehLoja=()=>!!(perfil&&perfil.loja&&String(perfil.loja_nome||"").trim());
const aberta=()=>perfil.loja_aberta!==false;
const fotoUrl=(loja,p)=>p.foto_v?`${CFG.SUPABASE_URL}/storage/v1/object/public/produtos/${loja}/${p.id}.jpg?v=${p.foto_v}`:"";
// link curto da loja: cadernex.com.br/l/<nome>/ — mostra a foto de capa e o nome na prévia do WhatsApp
const linkDa=id=>`${SITE}l/${id===uid&&perfil.loja_slug?perfil.loja_slug:id}/`;
const imgLoja=(id,tipo,v)=>v?`${CFG.SUPABASE_URL}/storage/v1/object/public/produtos/${id}/${tipo}.jpg?v=${v}`:"";
const iniciais=n=>String(n||"?").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();
const logoHtml=(id,nome,v,cls)=>v?`<img class="${cls}" src="${esc(imgLoja(id,"logo",v))}" alt="" loading="lazy">`:`<span class="${cls} dl-ini">${esc(iniciais(nome))}</span>`;
// taxa de entrega estimada = corrida do Cadernex (R$ 1,25/km, mínimo R$ 6) + 14% de serviço + R$ 3,00 do app, arredondada pra 50 centavos
// entrega de loja: motoqueiro ganha R$ 1,25 por km, mínimo R$ 6 (arredonda pra cima de 50 em 50 centavos)
const corridaLoja=k=>Math.max(6,Math.ceil(1.25*Math.max(0,k)*2)/2);
const freteDe=k=>{const base=corridaLoja(k);return Math.ceil((base*1.14+3)*2)/2};
const IC={
  loja:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9M3 9v11h18V9M3 9h18M9 20v-6h6v6"/></svg>',
  foto:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  zap:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.9A8 8 0 1121 12z"/></svg>'};

/* ---------- link da loja: guarda e abre depois de entrar ---------- */
const SLUG=/^[a-z0-9]+(-[a-z0-9]+)*$/i,valeLink=v=>!!v&&(UUID.test(v)||(SLUG.test(v)&&v.length>=3&&v.length<=40));
try{const q=new URLSearchParams(location.search).get("loja");if(valeLink(q)){localStorage.setItem(LINK_KEY,q.toLowerCase());history.replaceState(null,"",location.pathname+location.hash)}}catch(e){}
const linkPend=()=>{try{const v=localStorage.getItem(LINK_KEY);return valeLink(v)?v:null}catch(e){return null}};
window.cxLinkPend=linkPend;
// o link pode ter o id ou o nome da loja (cadernex.com.br/?loja=nome-da-loja)
async function idDoLink(v){if(!v)return null;if(UUID.test(v))return v.toLowerCase();
  for(let i=0;i<40&&!sb;i++)await new Promise(r=>setTimeout(r,150));if(!sb)return null;
  const r=await sb.rpc("loja_id_por_slug",{s:v});return r.error?null:r.data||null}
const slugDe=n=>String(n||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,40).replace(/-+$/,"");
// quem abre o link sem estar logado vê o cardápio direto (vitrine pública), sem criar conta
let publico=false,cliCasa=null;
function vitrineAbrir(id){
  const sv=$("s-vitrine"),cli=$("dl-cli");if(!sv||!cli)return;
  if(!cliCasa)cliCasa={pai:cli.parentNode,depois:cli.nextSibling};
  $("vt-slot").appendChild(cli);publico=true;document.documentElement.classList.add("vitrine");document.title="Cadernex Delivery";
  ["s-setup","s-auth","s-dados","s-app"].forEach(k=>{const x=$(k);if(x)x.hidden=true});sv.hidden=false;
  abrirLoja(id);
}
function notasLojas(){if(window.cxNotas&&lojas&&lojas.length)cxNotas(lojas.map(l=>l.id)).then(()=>{if(!loja)cliRender()})}
// quem não tem conta toca em "Delivery" na página inicial: vê a lista de lojas
async function vitrineLista(){
  const sv=$("s-vitrine"),cli=$("dl-cli");if(!sv||!cli)return;
  if(!cliCasa)cliCasa={pai:cli.parentNode,depois:cli.nextSibling};
  $("vt-slot").appendChild(cli);publico=true;document.documentElement.classList.add("vitrine");document.title="Cadernex Delivery: lojas de Goiânia";if($("vt-sub"))$("vt-sub").textContent="Lojas de Goiânia";
  ["s-setup","s-auth","s-dados","s-app"].forEach(k=>{const x=$(k);if(x)x.hidden=true});sv.hidden=false;scrollTo(0,0);
  loja=null;lojas=null;cliRender();
  for(let i=0;i<40&&!sb;i++)await new Promise(r=>setTimeout(r,150));
  await lojasLoad();if(lojas&&!lojas.length)cli.innerHTML+=`<div class="card"><p class="hint" style="margin:0">As lojas estão chegando. Volte em breve!</p></div>`;
}
window.cxVitrineLista=vitrineLista;
function vitrineFechar(){
  const sv=$("s-vitrine"),cli=$("dl-cli");if(!sv)return;sv.hidden=true;
  if(publico&&cliCasa&&cli){cliCasa.pai.insertBefore(cli,cliCasa.depois);publico=false;loja=null;document.documentElement.classList.remove("vitrine");document.title="Cadernex Entregas: motoboy, delivery e fretes em Goiânia"}
}
async function vitrineCheca(){
  const id=linkPend();if(!id)return;
  for(let i=0;i<60;i++){ // espera o app decidir: logado (abre na aba Delivery) ou não (vitrine pública)
    if(uid)return;
    if(sb&&$("s-auth")&&!$("s-auth").hidden){vitrineAbrir(id);return}
    await new Promise(r=>setTimeout(r,150));
  }
}
vitrineCheca();
if(typeof show==="function"){const sh=show;show=function(w){if(publico&&w==="auth")return;sh(w)}}
document.addEventListener("click",e=>{if(!e.target.closest("#vt-entrar,[data-vtentrar]"))return;vitrineFechar();show("auth");if(window.auAba)auAba("entrar")});

/* ---------- foto: reduz pra no máximo 900 px ---------- */
async function comprimir(file){
  const img=await new Promise((ok,falha)=>{const u=URL.createObjectURL(file),i=new Image();i.onload=()=>{URL.revokeObjectURL(u);ok(i)};i.onerror=()=>{URL.revokeObjectURL(u);falha(new Error("img"))};i.src=u});
  const k=Math.min(1,900/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement("canvas");
  c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);c.getContext("2d").drawImage(img,0,0,c.width,c.height);
  return await new Promise(ok=>c.toBlob(ok,"image/jpeg",0.8));
}
async function subirImgLoja(tipo,file){
  const blob=await comprimir(file);if(!blob)throw Object.assign(new Error("foto"),{cxMsg:"Não deu pra ler essa foto. Tente outra."});
  const{error}=await sb.storage.from("produtos").upload(`${uid}/${tipo}.jpg`,blob,{upsert:true,contentType:"image/jpeg"});
  if(error)throw Object.assign(error,{cxMsg:"A foto não subiu. Confira a internet e tente de novo."});
  const v=Date.now();await savePerfil(tipo==="logo"?{loja_logo_v:v}:{loja_capa_v:v});return v;
}
async function subirFoto(pid,file){
  const blob=await comprimir(file);if(!blob)throw Object.assign(new Error("foto"),{cxMsg:"Não deu pra ler essa foto. Tente outra."});
  const{error}=await sb.storage.from("produtos").upload(`${uid}/${pid}.jpg`,blob,{upsert:true,contentType:"image/jpeg"});
  if(error)throw Object.assign(error,{cxMsg:"A foto não subiu. Confira a internet e tente de novo."});
  const v=Date.now(),u=await sb.from("produtos").update({foto_v:v}).eq("id",pid);if(u.error)throw u.error;return v;
}

/* ================= LOJISTA ================= */
let meus=[],fotoNova=null;
let cardAberto=true;try{cardAberto=localStorage.getItem("cx-card-aberto")!=="0"}catch(e){}
let slugTentou=false;
async function slugAuto(){if(slugTentou||perfil.loja_slug||!ehLoja())return;slugTentou=true;const v=slugDe(perfil.loja_nome);if(v.length<3)return;
  const r=await sb.rpc("loja_slug_definir",{desejado:v});if(!r.error&&r.data){perfil.loja_slug=r.data;admRender()}}
async function meusLoad(){if(!sb||!uid||!ehLoja())return;slugAuto();const r=await sb.from("produtos").select("*").eq("loja_id",uid).order("criado_em");meus=r.error?[]:r.data;admRender()}
const grupos=lista=>{const m=new Map();lista.forEach(p=>{const c=String(p.categoria||"").trim()||"Outros";if(!m.has(c))m.set(c,[]);m.get(c).push(p)});
  const o=m.get("Outros");if(o){m.delete("Outros");m.set("Outros",o)}return[...m.entries()]};
// o que falta a loja completar (endereço pro frete, capa e logo pra página ficar bonita)
function faltaHtml(){const f=[];
  if(perfil.loja_lat==null)f.push(String(perfil.loja_end||"").trim()
    ?`<li><b>Endereço da loja:</b> o endereço salvo não foi achado no mapa, então o frete não aparece pros clientes. Confira rua, número e bairro e salve de novo.</li>`
    :`<li><b>Endereço da loja:</b> sem ele, o frete não aparece pros clientes e eles precisam combinar a entrega no WhatsApp.</li>`);
  else if(!endExato())f.push(`<li><b>Endereço de coleta incompleto:</b> está só o bairro, então o frete pode sair errado. Coloque rua e número, ou toque em "Estou na loja".</li>`);
  if(!perfil.loja_capa_v)f.push(`<li><b>Foto de capa:</b> a foto grande no topo da sua página.</li>`);
  if(!perfil.loja_logo_v)f.push(`<li><b>Logo:</b> aparece no cardápio e na lista de lojas.</li>`);
  if(!f.length)return"";
  return`<div class="card stack dl-falta" role="status"><div><div class="eyebrow">Falta pouco</div><h2 style="margin:2px 0 0">Complete sua loja</h2></div>
    <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px">${f.join("")}</ul>
    <button class="btn full" type="button" data-dlfalta>Completar agora</button></div>`}
function admRender(){
  const w=$("dl-adm");if(!w)return;w.hidden=!ehLoja();if(w.hidden)return;
  const ab=aberta(),z=so(perfil.loja_whats),cats=[...new Set(meus.map(p=>String(p.categoria||"").trim()).filter(Boolean))];
  w.innerHTML=`
  <div class="card stack dl-st${ab?" on":""}">
    <div class="row" style="align-items:center;gap:10px"><div><div class="eyebrow">Seu delivery</div><h2 style="margin:2px 0 0">${esc(perfil.loja_nome)}</h2></div>
      <span class="dl-pill${ab?" on":""}">${ab?"Aberta":"Fechada"}</span></div>
    <p class="hint" style="margin:0">${ab?"Os clientes estão vendo seu cardápio e podem fazer pedidos.":"Os clientes veem seu cardápio, mas não conseguem pedir até você abrir."}</p>
    <button class="btn full${ab?" ghost":""}" type="button" data-dlab>${ab?"Fechar a loja agora":"Abrir a loja"}</button>
    ${z?"":`<p class="dl-aviso">Coloque o <b>WhatsApp da loja</b> em Perfil → Informações da loja. É por ele que chegam os pedidos. <button class="link" type="button" data-go="perfilc">Colocar agora</button></p>`}
  </div>
  ${pedLojaHtml()}
  <div class="card stack" id="dl-pixcard">
    <div class="row" style="align-items:center;gap:12px"><div style="flex:1;min-width:0"><div class="eyebrow">Pix direto pra loja</div><h2 style="margin:2px 0 0">Receber pelo app</h2></div>
      <button type="button" class="dl-sw${perfil.loja_pix?" on":""}" role="switch" aria-checked="${perfil.loja_pix?"true":"false"}" aria-label="Receber pelo app" data-dlpixsw><i></i></button></div>
    ${perfil.loja_pix?`<p class="hint" style="margin:0"><b class="pix-on">✓ Ligado.</b> Seus clientes pagam por Pix no app e o dinheiro cai na hora na chave Pix abaixo.</p>`
    :`<p class="hint" style="margin:0">O cliente paga por Pix no app e o dinheiro cai <b>na hora</b> na chave Pix da loja. O pedido chega pra você já pago.</p>
      <p class="hint" style="margin:0;font-size:13px">Taxas: o Cadernex fica com <b>12% dos produtos</b>, e o cliente paga <b>10% de serviço</b>. Exemplo: pedido de R$ 100 → você recebe R$ 88. A entrega o cliente paga junto no Pix, e o motoboy do Cadernex leva sem custo pra você.</p>
      <p class="dl-aviso" style="margin:0"><b>Desligado: os clientes só conseguem pedir depois que você ligar.</b></p>`}
    <div class="pix-chave"><small>Chave Pix da loja</small><b class="num" id="dl-pixk">${esc(chaveTxt())}</b></div>
    <button class="link" type="button" data-dlpixed style="align-self:flex-start;padding:0">${pixInfo&&pixInfo.pix_chave?"Editar chave Pix":"Usar outra chave Pix"}</button>
    <form id="dl-pixf" class="stack" hidden>
      <label>Tipo de chave<select id="dl-pxt"><option value="cnpj">CNPJ</option><option value="cpf">CPF</option><option value="celular">Celular</option><option value="email">E-mail</option><option value="aleatoria">Chave aleatória</option></select></label>
      <label>Chave Pix<input id="dl-pxv" maxlength="77" autocomplete="off" required></label>
      <label>Sua senha do Cadernex<input id="dl-pxs" type="password" autocomplete="current-password" required></label>
      <p class="hint" style="margin:0;font-size:12px">Use uma chave da loja ou sua, já cadastrada no app do seu banco. Por segurança, pedimos a senha, e o recebimento desliga até a nova chave ser conferida.</p>
      <div class="grid2"><button class="btn ghost" type="button" data-dlpixcan>Cancelar</button><button class="btn" type="submit">Salvar chave</button></div>
    </form>
  </div>
  ${faltaHtml()}
  <div class="card stack" id="dl-cara">
    <div><div class="eyebrow">A cara da sua loja</div><h2 style="margin:2px 0 0">Logo, capa e endereço</h2></div>
    <div class="dl-capa-ed" data-dlimg="capa" role="button" tabindex="0" aria-label="Trocar a capa">${perfil.loja_capa_v?`<img src="${esc(imgLoja(uid,"capa",perfil.loja_capa_v))}" alt="">`:`<span>${IC.foto}<b>Foto de capa</b><small>use a foto da frente da loja: ela aparece quando você manda o link</small></span>`}
      <button class="dl-logo-ed" type="button" data-dlimg="logo" aria-label="Trocar o logo">${logoHtml(uid,perfil.loja_nome,perfil.loja_logo_v,"dl-logo")}<em>Logo</em></button></div>
    <small class="hint" style="margin:-4px 0 0">📸 A foto de capa aparece quando você manda o link da loja no WhatsApp. Use a foto da frente da loja. Ela pode levar até 30 minutos para aparecer.</small>
    <input type="file" id="dl-file3" accept="image/*" hidden>
    <div class="dl-coleta stack" style="gap:8px">
      <div><b>Endereço de coleta</b><small class="hint" style="display:block;margin:0">Onde o motoboy busca os pedidos. Quanto mais certo, mais certo o frete.</small></div>
      <button class="btn full" type="button" data-dlgps>📍 Estou na loja: usar minha localização</button>
      <div class="dl-ou"><span>ou escreva</span></div>
      <input id="dl-lcep" inputmode="numeric" maxlength="9" autocomplete="postal-code" placeholder="CEP" aria-label="CEP da loja" value="${esc(fmtCep(perfil.loja_cep))}">
      <input id="dl-lend" maxlength="140" autocomplete="street-address" placeholder="Rua, número, quadra e lote" aria-label="Endereço da loja" value="${esc(perfil.loja_end||"")}">
      <input id="dl-lbai" maxlength="60" placeholder="Bairro" aria-label="Bairro da loja" value="${esc(perfil.loja_bairro||"")}">
      <button class="btn ghost full" type="button" data-dlend>${perfil.loja_lat!=null?"Atualizar endereço":"Salvar endereço"}</button>
      ${perfil.loja_lat!=null?`<p class="hint" style="margin:0;font-size:12px">${endExato()?"✓ Loja no mapa.":"⚠️ Loja no mapa, mas só pelo bairro: o frete pode sair errado. Coloque rua e número (ou quadra e lote), ou use <b>Estou na loja</b>."}
        <a href="https://www.google.com/maps?q=${perfil.loja_lat},${perfil.loja_lng}" target="_blank" rel="noopener">Conferir no mapa</a></p>`
        :`<p class="hint" style="margin:0;font-size:12px">Com o endereço, o cliente vê a taxa de entrega antes de pedir.</p>`}
    </div>
  </div>
  <div class="card stack">
    <div><div class="eyebrow">Mande pros seus clientes</div><h2 style="margin:2px 0 0">Link da sua loja</h2></div>
    <div class="dl-link"><span>${esc(linkDa(uid))}</span></div>
    <button class="link" type="button" data-dlslug style="align-self:flex-start;padding:0;font-size:14px">${perfil.loja_slug?"Mudar o nome do link":"Usar o nome da loja no link"}</button>
    <div class="grid2"><button class="btn ghost" type="button" data-dlcopia>Copiar link</button><button class="btn" type="button" data-dlenvia>${IC.zap}Enviar</button></div>
    <p class="hint" style="margin:0;font-size:12px">Ponha na bio do Instagram e no status do WhatsApp. Quem abre cai direto no seu cardápio.</p>
  </div>
  <div class="card stack">
    <div><div class="eyebrow">Aparece pros clientes</div><h2 style="margin:2px 0 0">Adicionar produto</h2></div>
    <form id="dl-f" class="stack">
      <button class="dl-foto-in" type="button" data-dlpick><span id="dl-prev">${IC.foto}<b>Foto do produto</b><small>opcional, mas vende muito mais</small></span></button>
      <input type="file" id="dl-file" accept="image/*" hidden>
      <label>Nome<input id="dl-nome" maxlength="60" placeholder="ex.: X-Burger da casa" required></label>
      <div class="grid2"><label>Preço (R$)<input id="dl-preco" inputmode="decimal" placeholder="ex.: 25,90" required></label>
      <label>Categoria<input id="dl-cat" maxlength="30" list="dl-cats" placeholder="ex.: Lanches"></label></div>
      <datalist id="dl-cats">${cats.map(c=>`<option value="${esc(c)}"></option>`).join("")}</datalist>
      <label>Descrição<input id="dl-desc" maxlength="140" placeholder="opcional: ingredientes, tamanho…"></label>
      <div class="grid2 dl-opf"><label>Opção<input id="dl-opn" maxlength="20" placeholder="ex.: Cor"></label><label>Escolhas<input id="dl-opv" maxlength="300" placeholder="Branco, Preto, Azul"></label></div>
      <small class="hint" style="margin:-4px 0 0">Opcional: se o produto tem várias cores (ou tamanhos), coloque separadas por vírgula. O cliente escolhe na hora de pedir.</small>
      <button class="btn full" type="submit" id="dl-add">Adicionar ao cardápio</button>
    </form>
  </div>
  <div class="card stack">
    <button type="button" class="dl-dobra" data-dldobra aria-expanded="${cardAberto}" aria-controls="dl-meus"><span><span class="eyebrow">${meus.length} produto${meus.length===1?"":"s"}</span><span class="dl-dobra-t">Seu cardápio</span></span><span class="dl-seta" aria-hidden="true"></span><small>${cardAberto?"Minimizar":"Ver"}</small></button>
    <div class="stack" id="dl-meus"${cardAberto?"":" hidden"}>
    ${meus.length?grupos(meus).map(([c,ps])=>`<div class="dl-cat-t">${esc(c)}</div>${ps.map(p=>`
      <div class="dl-p${p.ativo?"":" off"}">
        <button class="dl-th" type="button" data-dlfoto="${p.id}" aria-label="Trocar foto">${p.foto_v?`<img src="${esc(fotoUrl(uid,p))}" alt="" loading="lazy">`:IC.foto}</button>
        <div class="dl-pt"><b>${esc(p.nome)}</b><small>${esc(p.descricao||"")}</small>${p.opcoes?`<small class="dl-opl">${esc(opTxt(p.opcoes))}</small>`:""}${precoHtml(p)}</div>
        <div class="dl-pa"><button class="dl-pmb${p.promo?" on":""}" type="button" data-dlpromo="${p.id}" aria-pressed="${!!p.promo}">🔥 ${p.promo?"Em promoção":"Promoção"}</button><button class="link" type="button" data-dlcatm="${p.id}">Categoria</button><button class="link" type="button" data-dlopm="${p.id}">${p.opcoes?"Cores":"+ Cores"}</button><button class="link" type="button" data-dlativo="${p.id}">${p.ativo?"Pausar":"Ativar"}</button><button class="del" type="button" data-dldel="${p.id}" aria-label="Apagar">✕</button></div>
      </div>`).join("")}`).join(""):`<p class="hint" style="margin:0">Nenhum produto ainda. Adicione acima o que você vende.</p>`}
    </div>
    <input type="file" id="dl-file2" accept="image/*" hidden>
  </div>`;
  const f=$("dl-f");if(f)f.onsubmit=addProd;
  $("dl-file").onchange=e=>{const x=e.target.files[0];if(!x)return;fotoNova=x;const u=URL.createObjectURL(x);$("dl-prev").innerHTML=`<img src="${u}" alt="Prévia"><small>Toque pra trocar</small>`};
}
function opcoesDe(nome,txt){const v=[...new Set(String(txt||"").split(/[,;\n]/).map(x=>x.trim().slice(0,30)).filter(Boolean))].slice(0,20);
  return v.length?{nome:(String(nome||"").trim()||"Cor").slice(0,20),valores:v}:null}
const opTxt=o=>o&&o.valores&&o.valores.length?`${o.nome}: ${o.valores.join(", ")}`:"";
function addProd(e){e.preventDefault();const nome=$("dl-nome").value.trim(),preco=num($("dl-preco").value);
  if(nome.length<2){toast("Coloque o nome do produto");return}
  if(!$("dl-preco").value.trim()||!(preco>0)){toast("Coloque o preço");return}
  const b=$("dl-add");b.disabled=true;
  safe(async()=>{try{
    const novo={nome,preco,categoria:$("dl-cat").value.trim()||null,descricao:$("dl-desc").value.trim()||null},op=opcoesDe($("dl-opn").value,$("dl-opv").value);if(op)novo.opcoes=op;
    const{data,error}=await sb.from("produtos").insert(novo).select().single();if(error)throw /opcoes/.test(error.message||"")?Object.assign(error,{cxMsg:"Falta ativar as opções no banco (produtos-opcoes.sql)"}):error;
    if(fotoNova){try{data.foto_v=await subirFoto(data.id,fotoNova)}catch(x){toast(x.cxMsg||"Produto salvo, mas a foto não subiu")}}
    meus.push(data);fotoNova=null;admRender();$("dl-nome").focus();
  }finally{b.disabled=false}},"Produto no cardápio ✓");
}
let fotoAlvo=null,imgAlvo=null;
/* endereço de coleta da loja: pelo GPS (estou na loja) ou escrito (CEP, rua e número, bairro) */
const fmtCep=c=>{const v=String(c||"").replace(/\D/g,"").slice(0,8);return v.length>5?v.slice(0,5)+"-"+v.slice(5):v};
const endExato=()=>perfil.loja_gps||/\d/.test(String(perfil.loja_end||""));
async function salvaEnd(){
  const end=$("dl-lend").value.trim(),bai=$("dl-lbai").value.trim(),cep=$("dl-lcep").value.replace(/\D/g,"");
  if(end.length<5){toast("Coloque a rua e o número da loja");$("dl-lend").focus();return}
  if(bai.length<2){toast("Coloque o bairro da loja");$("dl-lbai").focus();return}
  if(cep&&cep.length!==8){toast("CEP com 8 números, ex.: 74000-000");$("dl-lcep").focus();return}
  if(!/\d/.test(end)&&!confirm("Sem o número (ou quadra e lote), a loja fica no mapa só pelo bairro e o frete pode sair errado.\n\nSalvar assim mesmo?"))return;
  safe(async()=>{toast("Achando sua loja no mapa…");
    const p=cep&&window.cxGeoLoja?await cxGeoLoja(cep,end,bai):window.cxGeo?await cxGeo.ponto([end,bai,"Goiânia","GO","Brasil"].join(", ")):null;
    await savePerfil({loja_end:end,loja_bairro:bai,loja_cep:cep||null,loja_lat:p?p.lat:null,loja_lng:p?p.lng:null});perfil.loja_gps=false;admRender();
    if(!p)toast("Endereço salvo, mas não achamos no mapa. Confira ou use \"Estou na loja\".")},"Endereço salvo ✓");
}
function gpsLoja(btn){
  if(!navigator.geolocation){toast("Seu celular não deu a localização. Escreva o endereço.");return}
  btn.disabled=true;btn.textContent="Pegando sua localização…";
  navigator.geolocation.getCurrentPosition(async pos=>{const c=pos.coords;
    if(c.accuracy>80){btn.disabled=false;btn.textContent="📍 Estou na loja: usar minha localização";
      toast(`O GPS está impreciso agora (~${Math.round(c.accuracy)} m). Vá pra perto da porta, espere uns segundos e tente de novo.`);return}
    const lat=+c.latitude.toFixed(6),lng=+c.longitude.toFixed(6);
    let a=null;try{a=window.cxGeo&&cxGeo.endereco?await cxGeo.endereco(lat,lng):null}catch(e){}
    const end=$("dl-lend").value.trim()||(a&&a.rua?[a.rua,a.num].filter(Boolean).join(", "):""),bai=$("dl-lbai").value.trim()||(a&&a.bairro)||perfil.loja_bairro||"";
    safe(async()=>{await savePerfil({loja_lat:lat,loja_lng:lng,...(end?{loja_end:end}:{}),...(bai?{loja_bairro:bai}:{})});perfil.loja_gps=true;admRender();
      if(!/\d/.test(end))toast("Ponto salvo pelo GPS ✓ Se quiser, complete o número no endereço pro motoboy.")},"Loja marcada no mapa pelo GPS ✓")},
  ()=>{btn.disabled=false;btn.textContent="📍 Estou na loja: usar minha localização";toast("Não deu pra pegar a localização. Libere a localização pro Cadernex ou escreva o endereço.")},
  {enableHighAccuracy:true,timeout:15000,maximumAge:0})}
V.addEventListener("input",e=>{if(e.target.id!=="dl-lcep")return;const el=e.target;el.value=fmtCep(el.value);const c=el.value.replace(/\D/g,"");if(c.length!==8)return;
  fetch(`https://viacep.com.br/ws/${c}/json/`).then(r=>r.json()).then(d=>{if(!d||d.erro){toast("CEP não encontrado. Confira ou escreva o endereço.");return}
    const en=$("dl-lend"),bi=$("dl-lbai");if(d.logradouro&&!/\d/.test(en.value)){en.value=d.logradouro+", ";en.focus();try{en.setSelectionRange(en.value.length,en.value.length)}catch(x){}}
    if(d.bairro&&bi)bi.value=d.bairro}).catch(()=>{})});
V.addEventListener("click",e=>{
  if(e.target.closest("[data-dlpixsw]")){if(perfil.loja_pix){if(confirm("Desligar? Os clientes não vão conseguir pedir da sua loja até você ligar de novo."))pixLigar(false)}else pixLigar(true);return}
  if(e.target.closest("[data-dlpixed]")){const f=$("dl-pixf");f.hidden=!f.hidden;if(!f.hidden){$("dl-pxt").value=pixInfo&&pixInfo.pix_tipo||(pixInfo&&pixInfo.cnpj?"cnpj":"cpf");$("dl-pxv").value=pixInfo&&pixInfo.pix_chave?fmtChave(pixInfo.pix_tipo,pixInfo.pix_chave):"";pxPh();$("dl-pxv").focus()}return}
  if(e.target.closest("[data-dlpixcan]")){$("dl-pixf").hidden=true;return}
  const ps=e.target.closest("[data-pdst]");if(ps){pedStatus(ps.dataset.pdid,ps.dataset.pdst,ps);return}
  const pm=e.target.closest("[data-pdmoto]");if(pm){chamarMoto(pm.dataset.pdmoto,pm);return}
  const pp=e.target.closest("[data-pdpronto]");if(pp){pp.disabled=true;pp.textContent="Chamando o motoboy…";
    safe(async()=>{const r=await sb.rpc("pedido_loja_pronto",{pid:pp.dataset.pdpronto});if(r.error){pp.disabled=false;pp.textContent="✅ Pedido pronto: chamar motoboy";throw Object.assign(r.error,{cxMsg:r.error.message})}
      if(typeof corrLoad==="function")corrLoad();await pedLojaLoad()},"Motoboy chamado! Avisamos quando alguém aceitar.");return}
  const im=e.target.closest("[data-dlimg]");if(im&&$("dl-adm")&&$("dl-adm").contains(im)){e.stopPropagation();imgAlvo=im.dataset.dlimg;$("dl-file3").click();return}
  if(e.target.closest("[data-dlend]")){salvaEnd();return}
  {const g=e.target.closest("[data-dlgps]");if(g){gpsLoja(g);return}}
  if(e.target.closest("[data-dlpick]")){$("dl-file").click();return}
  const ab=e.target.closest("[data-dlab]");if(ab){const novo=!aberta();safe(async()=>{await savePerfil({loja_aberta:novo});admRender()},novo?"Loja aberta ✓":"Loja fechada");return}
  if(e.target.closest("[data-dlslug]")){const atual=perfil.loja_slug||slugDe(perfil.loja_nome);
    const n=prompt("Nome do link da loja (só letras, números e hífen):\ncadernex.com.br/?loja=",atual);if(n===null)return;
    const v=slugDe(n);if(v.length<3){toast("Use pelo menos 3 letras ou números");return}
    safe(async()=>{const r=await sb.rpc("loja_slug_definir",{desejado:v});if(r.error)throw Object.assign(r.error,{cxMsg:r.error.message});perfil.loja_slug=r.data;admRender()},"Link atualizado ✓");return}
  if(e.target.closest("[data-dlcopia]")){const l=linkDa(uid);(navigator.clipboard?navigator.clipboard.writeText(l):Promise.reject()).then(()=>toast("Link copiado ✓"),()=>prompt("Copie o link:",l));return}
  if(e.target.closest("[data-dlenvia]")){const l=linkDa(uid),t=`Peça na ${perfil.loja_nome} pelo Cadernex: veja o cardápio e faça seu pedido aqui 👉 ${l}`;
    if(navigator.share)navigator.share({title:perfil.loja_nome,text:t}).catch(()=>{});else open("https://wa.me/?text="+encodeURIComponent(t),"_blank","noopener");return}
  const fo=e.target.closest("[data-dlfoto]");if(fo){fotoAlvo=fo.dataset.dlfoto;$("dl-file2").click();return}
  const ct=e.target.closest("[data-dlcatm]");if(ct){const p=meus.find(x=>x.id===ct.dataset.dlcatm);const c=prompt("Categoria deste produto (ex.: Lanches, Bebidas). Deixe vazio pra \"Outros\":",p.categoria||"");if(c===null)return;
    const v=c.trim().slice(0,30)||null;safe(async()=>{const{error}=await sb.from("produtos").update({categoria:v}).eq("id",p.id);if(error)throw error;p.categoria=v;admRender()},"Categoria salva");return}
  const db=e.target.closest("[data-dldobra]");if(db){cardAberto=!cardAberto;try{localStorage.setItem("cx-card-aberto",cardAberto?"1":"0")}catch(x){}
    db.setAttribute("aria-expanded",String(cardAberto));db.querySelector("small").textContent=cardAberto?"Minimizar":"Ver";$("dl-meus").hidden=!cardAberto;
    if(!cardAberto)db.closest(".card").scrollIntoView({block:"nearest"});return}
  const om=e.target.closest("[data-dlopm]");if(om){const p=meus.find(x=>x.id===om.dataset.dlopm);
    const v=prompt("Cores (ou tamanhos) deste produto, separadas por vírgula. Ex.: Branco, Preto, Azul\nDeixe vazio pra tirar.",p.opcoes?p.opcoes.valores.join(", "):"");if(v===null)return;
    const op=opcoesDe(p.opcoes?p.opcoes.nome:(/\b(P|M|G|GG|\d{2})\b/.test(v)&&!/[a-z]{4}/i.test(v)?"Tamanho":"Cor"),v);
    safe(async()=>{const{error}=await sb.from("produtos").update({opcoes:op}).eq("id",p.id);if(error)throw /opcoes/.test(error.message||"")?Object.assign(error,{cxMsg:"Falta ativar as opções no banco (produtos-opcoes.sql)"}):error;p.opcoes=op;admRender()},op?"Opções salvas ✓":"Opções removidas");return}
  if(e.target.closest("[data-dlfalta]")){const c=$("dl-cara");if(c){c.scrollIntoView({behavior:"smooth",block:"start"});c.classList.add("dl-pisca");setTimeout(()=>c.classList.remove("dl-pisca"),2400)}return}
  const pmo=e.target.closest("[data-dlpromo]");if(pmo){const p=meus.find(x=>x.id===pmo.dataset.dlpromo);if(!p)return;
    let upd;
    if(p.promo)upd={promo:false,preco_de:null};
    else{const v=prompt(`Preço antes (aparece riscado na loja, pra mostrar o desconto). Agora o produto custa ${brl(Number(p.preco))}.\nEx.: ${brl(Number(p.preco)*1.2).replace("R$","").trim()}\nDeixe vazio se não quiser mostrar.`,p.preco_de?String(p.preco_de).replace(".",","):"");
      if(v===null)return;const t=v.replace(/[^\d,.]/g,"").replace(/\.(?=\d{3}(\D|$))/g,"").replace(",","."),d=t?Math.round(Number(t)*100)/100:null;
      if(d!=null&&!(d>Number(p.preco))){toast(`O preço antes precisa ser maior que ${brl(Number(p.preco))}`);return}
      upd={promo:true,preco_de:d}}
    safe(async()=>{const{error}=await sb.from("produtos").update(upd).eq("id",p.id);if(error)throw /promo|preco_de/.test(error.message||"")?Object.assign(error,{cxMsg:"Falta ativar as promoções no banco (produtos-promo.sql)"}):error;Object.assign(p,upd);admRender()},upd.promo?"Produto em promoção 🔥":"Promoção tirada");return}
  const at=e.target.closest("[data-dlativo]");if(at){const p=meus.find(x=>x.id===at.dataset.dlativo);safe(async()=>{const{error}=await sb.from("produtos").update({ativo:!p.ativo}).eq("id",p.id);if(error)throw error;p.ativo=!p.ativo;admRender()});return}
  const d=e.target.closest("[data-dldel]");if(d){if(d.dataset.ok!=="1"){d.dataset.ok="1";d.textContent="Apagar?";return}
    const id=d.dataset.dldel;safe(async()=>{const{error}=await sb.from("produtos").delete().eq("id",id);if(error)throw error;sb.storage.from("produtos").remove([`${uid}/${id}.jpg`]).catch(()=>{});meus=meus.filter(x=>x.id!==id);admRender()},"Produto apagado")}
});
V.addEventListener("change",e=>{if(e.target.id!=="dl-file3")return;const x=e.target.files[0];e.target.value="";if(!x||!imgAlvo)return;const t=imgAlvo;imgAlvo=null;
  safe(async()=>{toast("Enviando a foto…");await subirImgLoja(t,x);admRender()},t==="logo"?"Logo salvo ✓":"Capa salva ✓")});
V.addEventListener("change",e=>{if(e.target.id!=="dl-file2")return;const x=e.target.files[0];e.target.value="";if(!x||!fotoAlvo)return;const id=fotoAlvo;fotoAlvo=null;
  safe(async()=>{toast("Enviando a foto…");const v=await subirFoto(id,x);const p=meus.find(y=>y.id===id);if(p)p.foto_v=v;admRender()},"Foto salva ✓")});

/* ================= CLIENTE ================= */
let lojas=null,loja=null,cardapio=[],cart={};
try{const c=JSON.parse(sessionStorage.getItem(CART_KEY)||"null");if(c&&c.loja&&c.q)cart=c}catch(e){}
const salvaCart=()=>{try{sessionStorage.setItem(CART_KEY,JSON.stringify(cart))}catch(e){}};
async function lojasLoad(){if(!sb)return;
  if(!uid){if(!publico)return;const r=await sb.rpc("lojas_vitrine_publica");lojas=r.error?[]:(r.data||[]);if(!loja)cliRender();notasLojas();return}
  const r=await sb.rpc("lojas_publicas");lojas=r.error?[]:(r.data||[]).filter(l=>l.id!==uid);if(!loja)cliRender();notasLojas()}
/* início do delivery: busca, categorias, banner que passa sozinho, ofertas (promoções reais das lojas) e a lista de lojas */
const CATS=[["hamb","Hambúrguer",/hamb|lanch|burg|sandu/i],["pizza","Pizza",/pizz/i],["marmita","Marmitas",/marmit|restaur|comida|almo|self/i],["doces","Doces & Bolos",/doce|bolo|confeit|padar|brigad/i],
  ["mercado","Mercado",/mercad|merceari|hortifr|emp[oó]ri|conveni|a[cç]ougu/i],["farmacia","Farmácia",/farm[aá]c|drogar/i],["bebidas","Bebidas",/bebid|distribu|adega|cervej/i],["acai","Açaí",/a[cç]a[ií]|sorvet/i]];
const BANS=[["delivery-hero.jpg","Bateu a fome? A gente leva.","Pizza, lanche, mercado e mais · Pix pelo app e entrega com código"],
  ["ban-burger.jpg","Bateu a fome? Cadernex leva! 🍔","Lanches das lojas de Goiânia, pagos no Pix pelo app"],
  ["ban-pizza.jpg","Pizza quentinha na sua porta 🍕","O motoboy só entrega com o seu código de segurança"],
  ["ban-acai.jpg","Açaí, doces e muito mais 🍧","Compre de quem é daqui e acompanhe a entrega no mapa"],
  ["ban-marmita.jpg","Almoço sem sair de casa 🍱","Marmitas e comida caseira das lojas do seu bairro"]];
let dlCat=null,dlBusca="",ofertas=null,banT=null,banPara=0;
function cliRender(){
  const w=$("dl-cli");if(!w)return;
  if(loja)return cardRender();
  if(lojas==null){w.innerHTML=`<p class="hint">Carregando as lojas…</p>`;return}
  w.innerHTML=`<label class="dl-busca"><span aria-hidden="true">🔎</span><input id="dl-busca" type="search" placeholder="Buscar lojas: lanche, açaí, farmácia…" autocomplete="off" value="${esc(dlBusca)}" aria-label="Buscar lojas"></label>
  <div class="dl-cats" role="list">${CATS.map(([k,n])=>`<button type="button" role="listitem" class="dl-cat${dlCat===k?" on":""}" data-dlcat="${k}" aria-pressed="${dlCat===k}"><img src="cat-${k}.jpg" alt="" width="64" height="64" loading="lazy" decoding="async"><span>${n}</span></button>`).join("")}</div>
  <div class="dl-ban-w"><div class="dl-ban" id="dl-ban">${BANS.map(([f,t,d],i)=>`<div class="dl-ban-s"><img src="${f}" alt="" width="848" height="600" ${i?'loading="lazy"':''} decoding="async"><div class="dl-hero-t"><b>${t}</b><span>${d}</span></div></div>`).join("")}</div>
    <div class="dl-ban-d" aria-hidden="true">${BANS.map((_,i)=>`<i${i?"":' class="on"'}></i>`).join("")}</div></div>
  <div id="dl-ofer"></div><div id="dl-ljs"></div>`;
  ljsRender();oferRender();banLiga();
  if(ofertas==null)oferLoad();
}
function ljsRender(){const w=$("dl-ljs");if(!w)return;
  const cat=CATS.find(c=>c[0]===dlCat),q=dlBusca.trim().toLowerCase();
  const ls=(lojas||[]).filter(l=>{const t=[l.nome,l.ramo,l.bairro].join(" ");return(!cat||cat[2].test(t))&&(!q||t.toLowerCase().includes(q))});
  const tit=cat?cat[1]:q?"Resultado da busca":"Lojas no Cadernex";
  w.innerHTML=`<div class="card stack"><div><div class="eyebrow">Compre de quem é daqui</div><h2 style="margin:2px 0 0">${esc(tit)}</h2></div>
    ${ls.length?ls.map(l=>`<button class="dl-lj" type="button" data-dlloja="${l.id}">${l.logo_v?logoHtml(l.id,l.nome,l.logo_v,"dl-lj-i dl-lj-logo"):`<span class="dl-lj-i">${IC.loja}</span>`}
      <span class="dl-lj-t"><b>${esc(l.nome)}${window.cxNotaTxt&&cxNotaTxt(l.id)?` <span class="dl-nota">${cxNotaTxt(l.id)}</span>`:""}</b><small>${esc([l.ramo,l.bairro,l.horario].filter(Boolean).join(" · "))}</small></span>
      <span class="dl-lj-s"><em class="dl-pill${l.aberta?" on":""}">${l.aberta?"Aberta":"Fechada"}</em><small>${l.produtos} produto${l.produtos==1?"":"s"}</small></span></button>`).join("")
    :`<p class="hint" style="margin:0">${cat?`Ainda não tem loja de ${esc(cat[1].toLowerCase())} no Cadernex. Conhece uma? Indica pra gente no WhatsApp (62) 98268-4289 😉`:"Nenhuma loja encontrada. Tente outra palavra."}</p>`}</div>`}
async function oferLoad(){ofertas=[];
  const ls=(lojas||[]).filter(l=>l.produtos>0).slice(0,12);
  const rs=await Promise.all(ls.map(l=>sb.rpc("cardapio_publico",{lid:l.id}).then(r=>r.error?[]:(r.data||[]).filter(p=>p.promo).map(p=>({p,l}))).catch(()=>[])));
  ofertas=rs.flat().sort((a,b)=>(b.l.aberta-a.l.aberta)||(pctDe(b.p)-pctDe(a.p))).slice(0,16);if(!loja)oferRender()}
function oferRender(){const w=$("dl-ofer");if(!w)return;if(!ofertas||!ofertas.length){w.innerHTML="";return}
  w.innerHTML=`<section class="dl-promo" aria-label="Ofertas"><div class="dl-promo-h"><b>Ofertas imperdíveis 🔥</b></div><div class="dl-promo-t dl-ofer-t"><div class="dl-promo-i">${ofertas.map(({p,l})=>`<button type="button" class="dl-pmc" data-dloferta="${l.id}|${p.id}" aria-label="${esc(p.nome)}, ${brl(Number(p.preco))}, ${esc(l.nome)}">
    <span class="dl-pmf">${p.foto_v?`<img src="${esc(fotoUrl(l.id,p))}" alt="" loading="lazy">`:`<span aria-hidden="true">🔥</span>`}</span>${pctDe(p)?`<span class="dl-pmd">-${pctDe(p)}%</span>`:""}
    <span class="dl-pmt"><b>${esc(p.nome)}</b><small class="dl-of-lj">${esc(l.nome)}</small>${deDe(p)?`<s>${brl(deDe(p))}</s>`:""}<span class="num">${brl(Number(p.preco))}</span></span></button>`).join("")}</div></div></section>`}
// banner: passa sozinho a cada 5 s; com o dedo nele, espera; fora da tela, para
function banLiga(){if(banT)return;banT=setInterval(()=>{const b=$("dl-ban");if(!b){clearInterval(banT);banT=null;return}
  const r=b.getBoundingClientRect();if(document.hidden||Date.now()<banPara||r.bottom<0||r.top>innerHeight||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const n=b.children.length,i=Math.round(b.scrollLeft/b.clientWidth);b.scrollTo({left:((i+1)%n)*b.clientWidth,behavior:"smooth"})},5000)}
document.addEventListener("scroll",e=>{const b=e.target;if(!b||b.id!=="dl-ban")return;const i=Math.round(b.scrollLeft/b.clientWidth);
  b.parentElement.querySelectorAll(".dl-ban-d i").forEach((d,k)=>d.classList.toggle("on",k===i))},{capture:true,passive:true});
["pointerdown","touchstart"].forEach(ev=>document.addEventListener(ev,e=>{if(e.target.closest&&e.target.closest("#dl-ban"))banPara=Date.now()+8000},{passive:true}));
document.addEventListener("input",e=>{if(e.target.id!=="dl-busca")return;dlBusca=e.target.value;ljsRender()});
async function abrirLoja(id){if(publico&&$("vt-sub"))$("vt-sub").textContent="Cardápio da loja";
  for(let i=0;i<40&&!sb;i++)await new Promise(r=>setTimeout(r,150));if(!sb)return;
  if(!UUID.test(id)){id=await idDoLink(id);if(!id){if(publico)$("dl-cli").innerHTML=`<div class="card"><p class="hint" style="margin:0">Não achamos essa loja. Confira o link com a loja.</p></div>`;else toast("Não achamos essa loja");return}}
  const v=await sb.rpc("loja_vitrine",{lid:id});let l=!v.error&&v.data&&v.data[0];
  if(!l&&uid){if(!lojas)await lojasLoad();l=(lojas||[]).find(x=>x.id===id)}
  if(!l){if(publico)$("dl-cli").innerHTML=`<div class="card"><p class="hint" style="margin:0">Essa loja não está disponível agora.</p></div>`;else toast("Essa loja não está disponível agora");return}
  loja=l;cardapio=null;if(cart.loja!==id)cart={loja:id,q:{}};cardRender();
  if(publico)document.title=`${l.nome} · Cadernex Delivery`;
  const r=await sb.rpc("cardapio_publico",{lid:id});
  cardapio=r.error?[]:r.data;Object.keys(cart.q).forEach(k=>{const[id,op]=k.split("|");const p=cardapio.find(x=>x.id===id);if(!p||(op!=null&&!(p.opcoes&&p.opcoes.valores.includes(op)))||(op==null&&p.opcoes))delete cart.q[k]});cardRender();scrollTo(0,0);
  let ck=false;try{ck=sessionStorage.getItem("cx-dl-ck")==="1";if(ck)sessionStorage.removeItem("cx-dl-ck")}catch(e){}
  if(ck&&uid&&itens().length)setTimeout(ckRender,200);
}
const itens=()=>Object.entries(cart.q).filter(([,n])=>n>0).map(([k,n])=>{const[id,op]=k.split("|");return{p:(cardapio||[]).find(x=>x.id===id),n,op,k}}).filter(x=>x.p);
const nomeIt=x=>x.p.nome+(x.op?` (${x.op})`:"");
let sel={}; // cor escolhida por produto (antes de pôr no carrinho)
const qtdDe=id=>Object.entries(cart.q).reduce((s,[k,n])=>k.split("|")[0]===id?s+n:s,0);
function chaveDe(p){if(!p.opcoes)return p.id;const v=sel[p.id];return v?p.id+"|"+v:null}
const total=()=>itens().reduce((s,x)=>s+x.n*Number(x.p.preco),0);
/* promoção: o lojista marca o produto; "preço antes" aparece riscado (o cliente paga o preço normal) */
const deDe=p=>{const d=Number(p.preco_de),v=Number(p.preco);return p.promo&&d>v?d:0};
const pctDe=p=>{const d=deDe(p);return d?Math.round((d-Number(p.preco))/d*100):0};
const precoHtml=p=>`${deDe(p)?`<s class="dl-de">${brl(deDe(p))}</s> `:""}<span class="num">${brl(Number(p.preco))}</span>`;
function promoHtml(l){const ps=(cardapio||[]).filter(p=>p.promo);if(!ps.length)return"";
  const card=p=>`<button type="button" class="dl-pmc" data-dlver="${p.id}" aria-label="${esc(p.nome)}, ${brl(Number(p.preco))}">
    <span class="dl-pmf">${p.foto_v?`<img src="${esc(fotoUrl(l.id,p))}" alt="" loading="lazy">`:`<span aria-hidden="true">🔥</span>`}</span>${pctDe(p)?`<span class="dl-pmd">-${pctDe(p)}%</span>`:""}
    <span class="dl-pmt"><b>${esc(p.nome)}</b>${deDe(p)?`<s>${brl(deDe(p))}</s>`:""}<span class="num">${brl(Number(p.preco))}</span></span></button>`;
  // com 2 ou 3 produtos, repete pra faixa ter o que passar (as cópias ficam escondidas do leitor de tela)
  const oculto=h=>h.replace(/<button /,'<button tabindex="-1" aria-hidden="true" ');
  let um=ps.map(card).join("");if(ps.length>1)for(let i=ps.length;i<4;i++)um+=oculto(card(ps[i%ps.length]));
  return`<section class="dl-promo" aria-label="Promoções"><div class="dl-promo-h"><b>🔥 Promoções</b></div><div class="dl-promo-t" id="dl-promo-t"><div class="dl-promo-i">${um}</div><div class="dl-promo-i" aria-hidden="true">${um.replace(/data-dlver=/g,"tabindex=\"-1\" data-dlver=")}</div></div></section>`}
// a faixa anda sozinha; com o dedo nela, para (e a pessoa arrasta); volta a andar 3 s depois
let pmPos=0,pmPara=0,pmLoop=false;
function promoAnda(){if(pmLoop)return;pmLoop=true;let ant=performance.now();
  const passo=t=>{const el=document.getElementById("dl-promo-t");const dt=Math.min(64,t-ant);ant=t;
    if(!el){pmLoop=false;return}
    // fora da tela: não anda e o brilho para (economiza bateria e deixa a rolagem leve)
    const rc=el.getBoundingClientRect(),vis=rc.bottom>0&&rc.top<innerHeight;el.classList.toggle("fora",!vis);
    if(!vis){requestAnimationFrame(passo);return}
    const meio=el.scrollWidth/2,cabe=meio<=el.clientWidth;el.classList.toggle("parada",cabe);
    if(!cabe&&!document.hidden&&Date.now()>pmPara&&!matchMedia("(prefers-reduced-motion: reduce)").matches){pmPos+=dt*0.035;if(pmPos>=meio)pmPos-=meio;el.scrollLeft=pmPos}
    else{if(el.scrollLeft>=meio)el.scrollLeft-=meio;pmPos=el.scrollLeft}
    requestAnimationFrame(passo)};
  requestAnimationFrame(passo)}
["pointerdown","touchstart","wheel"].forEach(ev=>document.addEventListener(ev,e=>{if(e.target.closest&&e.target.closest("#dl-promo-t"))pmPara=Date.now()+3000},{passive:true}));
document.addEventListener("scroll",e=>{if(e.target&&e.target.id==="dl-promo-t"&&Date.now()<pmPara)pmPara=Math.max(pmPara,Date.now()+3000)},{capture:true,passive:true});
function cardRender(){if(!loja)return;
  const w=$("dl-cli"),l=loja,pode=l.aberta&&!!l.pix;
  const gs=cardapio?grupos(cardapio):[];
  w.innerHTML=`${publico?"":`<button class="link dl-volta" type="button" data-dlvolta>← Todas as lojas</button>`}
  <div class="card stack dl-head">${l.capa_v?`<div class="dl-capa"><img src="${esc(imgLoja(l.id,"capa",l.capa_v))}" alt=""></div>`:""}<div class="row" style="align-items:center;gap:10px">${logoHtml(l.id,l.nome,l.logo_v,"dl-logo dl-logo-h")}<div style="flex:1;min-width:0"><div class="eyebrow">${esc([l.ramo,l.bairro].filter(Boolean).join(" · ")||"Delivery")}</div><h2 style="margin:2px 0 0">${esc(l.nome)}</h2></div><span class="dl-pill${l.aberta?" on":""}">${l.aberta?"Aberta":"Fechada"}</span></div>
    ${l.horario?`<small class="hint" style="margin:0">Horário: ${esc(l.horario)}</small>`:""}
    ${so(l.whats)?`<a class="dl-zap" href="https://wa.me/55${so(l.whats).replace(/^55(?=\d{10,11}$)/,"")}?text=${encodeURIComponent(`Oi! Vi a ${l.nome} no Cadernex e tenho uma dúvida:`)}" target="_blank" rel="noopener">${IC.zap||""}Falar com a loja no WhatsApp</a>`:""}
    ${!l.aberta?`<p class="dl-aviso">A loja está fechada agora. Você pode olhar o cardápio, e o pedido libera quando ela abrir.</p>`:!l.pix?`<p class="dl-aviso">Essa loja ainda está preparando os pedidos pelo app. Você pode olhar o cardápio, e o pedido libera em breve.</p>`:""}
  </div>
  ${promoHtml(l)}
  ${gs.length>1?`<div class="dl-chips">${gs.map(([c],i)=>`<button type="button" class="chip" data-dlir="${i}">${esc(c)}</button>`).join("")}</div>`:""}
  ${cardapio==null?`<p class="hint">Carregando o cardápio…</p>`:!cardapio.length?`<p class="hint">Essa loja ainda não colocou produtos.</p>`:gs.map(([c,ps],i)=>`<div class="dl-sec" id="dl-sec-${i}"><div class="dl-cat-t">${esc(c)}</div>${ps.map(p=>{const k=chaveDe(p),n=k?cart.q[k]||0:0,op=p.opcoes,tem=op?Object.entries(cart.q).filter(([x,q])=>q>0&&x.split("|")[0]===p.id).map(([x,q])=>`${q}× ${x.split("|")[1]}`):[];return`
    <div class="dl-item${op?" dl-op":""}">${p.foto_v?`<img class="dl-img" data-dlver="${p.id}" src="${esc(fotoUrl(l.id,p))}" alt="Ver ${esc(p.nome)}" loading="lazy">`:""}
      <div class="dl-pt" data-dlver="${p.id}" role="button" tabindex="0" aria-label="Ver detalhes de ${esc(p.nome)}"><b>${p.promo?`<span class="dl-pmtag">🔥 Promoção</span>`:""}${esc(p.nome)}</b><small>${esc(p.descricao||"")}</small><span>${precoHtml(p)}</span></div>
      ${pode?`<div class="dl-qt">${n?`<button type="button" data-dlmenos="${esc(k)}" aria-label="Tirar um">−</button><b>${n}</b>`:""}<button type="button" data-dlmais="${p.id}" aria-label="Adicionar">+</button></div>`:""}
      ${op?`<div class="dl-ops" role="group" aria-label="${esc(op.nome)}"><span>${esc(op.nome)}:</span>${op.valores.map(v=>`<button type="button" class="dl-opc" data-dlop="${p.id}" data-v="${esc(v)}" aria-pressed="${sel[p.id]===v}">${esc(v)}</button>`).join("")}${tem.length?`<small>No pedido: ${esc(tem.join(", "))}</small>`:""}</div>`:""}
    </div>`}).join("")}</div>`).join("")}
  ${pode&&itens().length?`<div class="dl-bar"><button class="btn full" type="button" data-dlck>Ver pedido · ${itens().reduce((s,x)=>s+x.n,0)} ${itens().reduce((s,x)=>s+x.n,0)===1?"item":"itens"} · ${brl(total())}</button></div>`:""}
  <div id="dl-ck"></div>`;
  const pt=document.getElementById("dl-promo-t");if(pt){pt.scrollLeft=pmPos;promoAnda()}
}
/* cliente do lojista sem conta: cadastro rápido (cria a conta Cadernex) antes de pedir */
const PEND="cx-dados-pend";
const soN=v=>String(v||"").replace(/\D/g,"");
function cpfOk(c){c=soN(c);if(c.length!==11||/^(\d)\1{10}$/.test(c))return false;let s=0;for(let i=0;i<9;i++)s+=+c[i]*(10-i);let d1=(s*10)%11;if(d1===10)d1=0;
  s=0;for(let i=0;i<10;i++)s+=+c[i]*(11-i);let d2=(s*10)%11;if(d2===10)d2=0;return d1===+c[9]&&d2===+c[10]}
function idadeDe(d){const n=new Date(d+"T12:00"),h=new Date();let a=h.getFullYear()-n.getFullYear();const m=h.getMonth()-n.getMonth();if(m<0||(m===0&&h.getDate()<n.getDate()))a--;return a}
function cadRender(w){
  w.innerHTML=`<div class="card stack dl-cad"><div><div class="eyebrow">Falta pouco</div><h2 style="margin:2px 0 0">Crie sua conta pra pedir</h2></div>
    <p class="hint" style="margin:0">É rápido e é uma vez só. Na próxima, você entra direto com e-mail e senha.</p>
    <form id="dl-cadf" class="stack" novalidate>
      <label>Nome completo<input id="dc-nome" autocomplete="name" maxlength="80" required></label>
      <div class="grid2"><label>Nascimento<input id="dc-nasc" type="date" required></label><label>CPF<input id="dc-cpf" inputmode="numeric" placeholder="000.000.000-00" required></label></div>
      <label>Celular (WhatsApp)<input id="dc-cel" inputmode="tel" autocomplete="tel" placeholder="(62) 99999-9999" required></label>
      <label>Endereço de entrega<input id="dc-end" maxlength="140" autocomplete="street-address" placeholder="Rua, número, quadra, lote" required></label>
      <label>Bairro<input id="dc-bairro" maxlength="40" required></label>
      <label>E-mail<input id="dc-email" type="email" autocomplete="email" required></label>
      <label>Crie uma senha<input id="dc-senha" type="password" autocomplete="new-password" minlength="6" placeholder="mínimo 6 caracteres" required></label>
      <label class="dl-ok"><input type="checkbox" id="dc-ok"> <span>Li e aceito a <a href="privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>. O CPF e o nascimento servem pra identificar você e dar segurança às entregas. Não são mostrados à loja.</span></label>
      <p class="hint" id="dc-msg" role="alert" style="margin:0;color:var(--bad,#d93a3f)"></p>
      <button class="btn full" type="submit" id="dc-btn">Criar conta e continuar</button>
    </form>
    <p class="hint" style="margin:0;text-align:center">Já tem conta? <button class="link" type="button" data-vtentrar>Entrar</button></p></div>`;
  $("dc-cpf").addEventListener("input",e=>{const v=soN(e.target.value).slice(0,11);e.target.value=v.replace(/(\d{3})(\d)/,"$1.$2").replace(/(\d{3})(\d)/,"$1.$2").replace(/(\d{3})(\d{1,2})$/,"$1-$2")});
  $("dc-cel").addEventListener("input",e=>{const v=soN(e.target.value).slice(0,11);e.target.value=v.length>2?`(${v.slice(0,2)}) ${v.slice(2,v.length>10?7:6)}${v.length>(v.length>10?7:6)?"-"+v.slice(v.length>10?7:6):""}`:v});
  $("dl-cadf").onsubmit=criarConta;
  w.scrollIntoView({behavior:"smooth",block:"start"});
}
async function gravaDados(d){ // grava os dados pessoais e o endereço na conta já logada
  const r=await sb.from("dados_pessoais").insert({nome_completo:d.nome,celular:d.cel,nascimento:d.nasc,cpf:d.cpf,nacionalidade:"Brasileira"});
  if(r.error&&!/duplicate|já/i.test(r.error.message||""))throw r.error;
  const{data:{user}}=await sb.auth.getUser();
  if(user)await sb.from("perfis").update({end_padrao:[d.end,d.bairro].filter(Boolean).join(" — "),telefone:d.cel}).eq("user_id",user.id);
  try{localStorage.removeItem(PEND);sessionStorage.removeItem("cadernex_dados_depois")}catch(e){}
}
async function criarConta(e){
  e.preventDefault();const msg=$("dc-msg");msg.textContent="";
  const d={nome:$("dc-nome").value.trim().replace(/\s+/g," "),nasc:$("dc-nasc").value,cpf:soN($("dc-cpf").value),cel:soN($("dc-cel").value),
    end:$("dc-end").value.trim(),bairro:$("dc-bairro").value.trim(),email:$("dc-email").value.trim()};const senha=$("dc-senha").value;
  const erro=(t,id)=>{msg.textContent=t;if(id)$(id).focus()};
  if(d.nome.split(" ").length<2)return erro("Escreva o nome completo, com sobrenome.","dc-nome");
  if(!d.nasc)return erro("Coloque a data de nascimento.","dc-nasc");
  if(idadeDe(d.nasc)<18)return erro("É preciso ter 18 anos ou mais pra pedir pelo Cadernex.","dc-nasc");
  if(!cpfOk(d.cpf))return erro("CPF inválido. Confira os números.","dc-cpf");
  if(d.cel.length<10)return erro("Celular com DDD. Ex.: (62) 99999-9999.","dc-cel");
  if(d.end.length<5)return erro("Coloque o endereço de entrega.","dc-end");
  if(d.bairro.length<2)return erro("Coloque o bairro.","dc-bairro");
  if(!/^\S+@\S+\.\S+$/.test(d.email))return erro("E-mail inválido.","dc-email");
  if(senha.length<6)return erro("A senha precisa ter pelo menos 6 caracteres.","dc-senha");
  if(!$("dc-ok").checked)return erro("Pra continuar, aceite a Política de Privacidade.");
  const b=$("dc-btn");b.disabled=true;b.textContent="Criando sua conta…";
  try{
    try{sessionStorage.setItem("cadernex_dados_depois","1");localStorage.setItem(PEND,JSON.stringify({...d,email:d.email.toLowerCase()}))}catch(x){}
    const{data,error}=await sb.auth.signUp({email:d.email,password:senha,options:{data:{nome:d.nome.split(" ")[0],tipo:"cliente"}}});
    if(error)throw error;if(window.cxConversao)cxConversao("cliente-delivery");
    if(!data.session){b.textContent="Criar conta e continuar";b.disabled=false;
      $("dl-ck").innerHTML=`<div class="card stack"><h2 style="margin:0">Confirme seu e-mail ✉️</h2><p class="hint" style="margin:0">Mandamos um link para <b>${esc(d.email)}</b>. Abra o e-mail, toque no link e você volta direto pra loja, já com a conta pronta.</p></div>`;return}
    await gravaDados(d);try{sessionStorage.setItem("cx-dl-ck","1")}catch(x){}toast("Conta criada ✓ Agora é só confirmar o pedido.");
  }catch(err){b.disabled=false;b.textContent="Criar conta e continuar";const m=String(err.message||"");
    msg.textContent=/already registered|already been registered/i.test(m)?"Esse e-mail já tem conta. Toque em Entrar, logo abaixo.":/CPF/i.test(m)?m:/rate limit|too many/i.test(m)?"Muitos cadastros agora. Espere alguns minutos e tente de novo.":/Password|weak/i.test(m)?"Senha fraca. Use pelo menos 6 caracteres.":"Não deu pra criar a conta agora. Confira a internet e tente de novo."}
}
async function dadosPendentes(){ // quem confirmou o e-mail depois: grava os dados guardados
  let d=null;try{d=JSON.parse(localStorage.getItem(PEND)||"null")}catch(e){}if(!d||!uid)return;
  const{data:{user}}=await sb.auth.getUser();if(!user||String(user.email||"").toLowerCase()!==d.email){try{localStorage.removeItem(PEND)}catch(e){}return}
  try{await gravaDados(d);if(typeof dadosCheck==="function")await dadosCheck();if($("s-dados")&&!$("s-dados").hidden)show("app");try{sessionStorage.setItem("cx-dl-ck","1")}catch(e){}}catch(e){}
}
function ckRender(){
  const w=$("dl-ck");if(!w)return;const its=itens();if(!its.length){w.innerHTML="";return}
  if(!uid)return cadRender(w);
  w.innerHTML=`<div class="card stack dl-ckc"><div><div class="eyebrow">Seu pedido</div><h2 style="margin:2px 0 0">${esc(loja.nome)}</h2></div>
    ${its.map(x=>`<div class="row"><span>${x.n}× ${esc(nomeIt(x))}</span><b class="num">${brl(x.n*Number(x.p.preco))}</b></div>`).join("")}
    <div class="row" style="border-top:1px solid var(--line);padding-top:8px"><b>Produtos</b><b class="num">${brl(total())}</b></div>
    <div class="dl-modo" role="group" aria-label="Como receber"><button type="button" data-dlmodo="ent" aria-pressed="true">🛵 Entrega</button><button type="button" data-dlmodo="ret" aria-pressed="false">🏪 Retirar na loja</button></div>
    <div class="dl-ret" id="dl-retw" hidden><b>Retire em:</b> <span id="dl-lend-t">${esc(loja.bairro||loja.nome)}</span><small>Sem taxa de entrega. Depois de pagar, aparece um código no app: mostre na loja pra retirar.</small></div>
    <div class="row" id="dl-fr-r"><span>Entrega</span><b class="num" id="dl-fr">${loja.lat!=null?"coloque o endereço":"a loja informa"}</b></div>
    ${loja.pix?`<div class="row" id="dl-sv-r"><span>Taxa de serviço (10%)</span><b class="num">${brl(servicoDe())}</b></div>`:""}
    <div class="row dl-tot" id="dl-tot-r" hidden><b>Total estimado</b><b class="num" id="dl-tot"></b></div>
    <p class="hint" style="margin:0;font-size:12px" id="dl-fr-h">${loja.lat!=null?"A entrega é estimada pela distância. A loja confirma o valor no WhatsApp.":"A taxa de entrega a loja te informa no WhatsApp, junto com a confirmação."}</p>
    <div class="stack" id="dl-entw"><label>CEP<input id="dl-cep" inputmode="numeric" autocomplete="postal-code" maxlength="9" placeholder="00000-000"></label>
    <p class="hint" style="margin:-4px 0 0;font-size:12px" id="dl-cep-h">Coloque o CEP: o app acha a rua e calcula a entrega.</p>
    <label>Endereço de entrega<input id="dl-end" maxlength="140" placeholder="Rua, número, quadra, lote, referência" value="${esc(perfil.end_padrao||"")}"></label>
    <label>Bairro<input id="dl-bairro" maxlength="40"></label></div>
    <input type="hidden" id="dl-pag" value="app"><p class="hint dl-so-pix" style="margin:0">💳 Pagamento: <b>Pix pelo app</b>, na hora. O dinheiro vai direto pra loja.</p>
    <label>Observação<input id="dl-obs" maxlength="140" placeholder="opcional: referência, cor, tamanho, detalhes…"></label>
    <button class="btn full" type="button" data-dlenviar id="dl-env-b">${IC.zap}Enviar pedido no WhatsApp da loja</button>
    <p class="hint" style="margin:0;font-size:12px" id="dl-env-h">A loja confirma o pedido e chama o motoboy do Cadernex pra levar até você.</p>
    <div id="dl-pix"></div></div>`;
  retira=false;
  const modo=()=>{const app=true;
    if($("dl-sv-r"))$("dl-sv-r").hidden=!app;
    if($("dl-fr-h")&&loja.lat!=null)$("dl-fr-h").textContent=app?"A entrega vai junto no Pix. O pedido só é entregue com o seu código.":"A entrega é estimada pela distância. A loja confirma o valor no WhatsApp.";
    $("dl-env-b").innerHTML=app?"Pagar com Pix":`${IC.zap}Enviar pedido no WhatsApp da loja`;
    $("dl-env-h").textContent=app?"Você paga agora pelo app. O dinheiro vai direto pra loja, que já recebe o pedido pago.":"A loja confirma o pedido e chama o motoboy do Cadernex pra levar até você.";totAtual()};
  w.querySelectorAll("[data-dlmodo]").forEach(b=>b.onclick=()=>{if((b.dataset.dlmodo==="ret")===retira)return;pixLimpa();retira=b.dataset.dlmodo==="ret";
    w.querySelectorAll("[data-dlmodo]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));
    $("dl-entw").hidden=retira;$("dl-fr-r").hidden=retira;$("dl-fr-h").hidden=retira;$("dl-retw").hidden=!retira;
    $("dl-env-h").textContent=retira?"Você paga agora pelo app e busca na loja com o código. Sem taxa de entrega.":"Você paga agora pelo app. O dinheiro vai direto pra loja, que já recebe o pedido pago.";
    if(retira){freteN++;lojaEnd()}else calcFrete();totAtual()});
  modo();
  frete=null;let t=null;const calc=()=>{clearTimeout(t);t=setTimeout(calcFrete,700)};
  $("dl-end").addEventListener("input",calc);$("dl-bairro").addEventListener("input",calc);
  ["dl-cep","dl-end","dl-bairro"].forEach(id=>{const i=$(id);if(i)i.addEventListener("change",pixLimpa)});
  cepInfo=null;$("dl-cep").addEventListener("input",e=>{const v=so(e.target.value).slice(0,8);e.target.value=v.length>5?v.slice(0,5)+"-"+v.slice(5):v;
    if(v.length===8)buscaCep(v);else if(cepInfo){cepInfo=null;calc()}});
  if(String(perfil.end_padrao||"").length>=5)calc();
  w.scrollIntoView({behavior:"smooth",block:"start"});
}
let frete=null,freteN=0,cepInfo=null,retira=false;
const lojaEnds={};
async function lojaEnd(){const id=loja.id;let t=lojaEnds[id];
  if(t===undefined){try{const r=await sb.rpc("loja_endereco",{lid:id});const d=!r.error&&r.data&&r.data[0];t=d&&d.endereco?[d.endereco,d.bairro].filter(Boolean).join(" — "):null}catch(e){t=null}lojaEnds[id]=t}
  const el=$("dl-lend-t");if(el&&loja&&loja.id===id)el.textContent=t||[loja.nome,loja.bairro].filter(Boolean).join(" — ")}
/* CEP: acha a rua e o bairro (ViaCEP) e o ponto no mapa do CEP, igual ao pedido de entrega */
const prazo=(url,ms=7000)=>{const ac=new AbortController(),t=setTimeout(()=>ac.abort(),ms);return fetch(url,{signal:ac.signal}).finally(()=>clearTimeout(t))};
const cepPts={};
async function cepPonto(cep){
  if(cepPts[cep]!==undefined)return cepPts[cep];let p=null;
  try{const d=await (await prazo(`https://cep.awesomeapi.com.br/json/${cep}`)).json();if(d&&d.lat&&d.lng&&Math.abs(+d.lat)>0.1)p={lat:+d.lat,lng:+d.lng}}catch(e){}
  if(!p){try{const d=await (await prazo(`https://brasilapi.com.br/api/cep/v2/${cep}`)).json();const c=d&&d.location&&d.location.coordinates;if(c&&c.latitude&&c.longitude)p={lat:+c.latitude,lng:+c.longitude}}catch(e){}}
  return cepPts[cep]=p;
}
async function buscaCep(cep){
  const h=$("dl-cep-h");if(h)h.textContent="Buscando o CEP…";
  try{const r=await prazo(`https://viacep.com.br/ws/${cep}/json/`),d=await r.json();
    if(!r.ok||d.erro){if(h)h.textContent="CEP não encontrado. Confira ou escreva o endereço.";return}
    cepInfo={...d,cep};const end=$("dl-end"),bai=$("dl-bairro");
    if(d.logradouro){end.value=d.logradouro+", ";end.focus();end.setSelectionRange(end.value.length,end.value.length)}
    if(d.bairro)bai.value=d.bairro;
    if(h)h.textContent=`${d.localidade} - ${d.uf}. ${d.logradouro?"Complete com o número, quadra e lote.":"CEP da cidade toda: escreva a rua e o número."}`;
    calcFrete();
  }catch(e){if(h)h.textContent="Não deu pra buscar o CEP agora. Escreva o endereço."}
}
const servicoDe=()=>Math.round(total()*10)/100;
function totAtual(){const r=$("dl-tot-r");if(!r)return;const app=true;
  if(!frete&&!app){r.hidden=true;return}
  $("dl-tot").textContent=brl(total()+(frete&&!retira?frete.v:0)+(app?servicoDe():0));r.hidden=false}
async function calcFrete(){
  if(!loja||loja.lat==null||!$("dl-fr")||retira)return;
  const end=$("dl-end").value.trim(),bairro=$("dl-bairro").value.trim(),n=++freteN;frete=null;
  if(end.length<5){$("dl-fr").textContent="coloque o endereço";$("dl-tot-r").hidden=true;return}
  $("dl-fr").textContent="calculando…";
  const cid=cepInfo?[cepInfo.localidade,cepInfo.uf]:["Goiânia","GO"];
  const pc=cepInfo?await cepPonto(cepInfo.cep):null;if(n!==freteN)return;
  let pt=window.cxGeo?await cxGeo.ponto([end.replace(/,\s*$/,""),bairro,...cid].filter(Boolean).join(", ")).catch(()=>null):null;if(n!==freteN)return;
  // o nome da rua caiu longe do CEP (mais de 1 km)? confia no CEP
  if(pc&&(!pt||Math.hypot((pt.lat-pc.lat)*111,(pt.lng-pc.lng)*107)>1))pt=pc;
  if(!pt){$("dl-fr").textContent="a loja informa";$("dl-tot-r").hidden=true;return}
  const a={lat:loja.lat,lng:loja.lng};let m=window.cxGeo?await cxGeo.rotaMetros(a,pt):null;if(n!==freteN)return;
  if(!m){const R=6371e3,r=x=>x*Math.PI/180,dl=r(pt.lat-a.lat),dn=r(pt.lng-a.lng),h=Math.sin(dl/2)**2+Math.cos(r(a.lat))*Math.cos(r(pt.lat))*Math.sin(dn/2)**2;m=2*R*Math.asin(Math.sqrt(h))*1.3}
  const k=Math.round(m/100)/10;
  if(k>40){$("dl-fr").textContent="fora da área: a loja informa";$("dl-tot-r").hidden=true;return}
  frete={v:freteDe(k),km:k,lat:pt.lat,lng:pt.lng};
  $("dl-fr").textContent=`${brl(frete.v)} · ${String(k).replace(".",",")} km`;totAtual();
}
function enviar(){
  if(retira){if(!loja.pix){toast("Essa loja ainda não recebe pedidos pelo app");return}return pagarApp("Retirar na loja","",$("dl-obs").value.trim())}
  const end=$("dl-end").value.trim(),bairro=$("dl-bairro").value.trim(),obs=$("dl-obs").value.trim();
  if(end.length<5){toast("Coloque o endereço de entrega");$("dl-end").focus();return}
  if(bairro.length<2){toast("Coloque o bairro");$("dl-bairro").focus();return}
  if(!loja.pix){toast("Essa loja ainda não recebe pedidos pelo app");return}
  const cep=cepInfo&&!/CEP/i.test(end)?` — CEP ${cepInfo.cep.slice(0,5)}-${cepInfo.cep.slice(5)}`:"";
  return pagarApp(end+cep,bairro,obs);
}
document.addEventListener("click",e=>{
  if(e.target.closest("#pc-tenho-loja2")){window.cxNavUser=Date.now();go("perfilc");const b=$("pc-tenho-loja");if(b)setTimeout(()=>b.click(),50);return}
  if(!e.target.closest("#dl-cli"))return;
  const ct=e.target.closest("[data-dlcat]");if(ct){dlCat=dlCat===ct.dataset.dlcat?null:ct.dataset.dlcat;document.querySelectorAll("[data-dlcat]").forEach(b=>{const on=b.dataset.dlcat===dlCat;b.classList.toggle("on",on);b.setAttribute("aria-pressed",on)});ljsRender();
    if(dlCat){const w=$("dl-ljs");if(w)w.scrollIntoView({behavior:"smooth",block:"start"})}return}
  const of=e.target.closest("[data-dloferta]");if(of){const[l,pr]=of.dataset.dloferta.split("|");abrirLoja(l).then(()=>{if(loja&&loja.id===l)prodAbre(pr)});return}
  const lj=e.target.closest("[data-dlloja]");if(lj){abrirLoja(lj.dataset.dlloja);return}
  if(e.target.closest("[data-dlvolta]")){loja=null;if(publico&&$("vt-sub"))$("vt-sub").textContent="Lojas de Goiânia";cliRender();scrollTo(0,0);if(lojas==null)lojasLoad();return}
  const ir=e.target.closest("[data-dlir]");if(ir){$("dl-sec-"+ir.dataset.dlir)?.scrollIntoView({behavior:"smooth",block:"start"});return}
  const vr=e.target.closest("[data-dlver]");if(vr){prodAbre(vr.dataset.dlver);return}
  const oc=e.target.closest("[data-dlop]");if(oc){sel[oc.dataset.dlop]=oc.dataset.v;const y=scrollY;cardRender();scrollTo(0,y);return}
  const ma=e.target.closest("[data-dlmais]");if(ma){const p=(cardapio||[]).find(x=>x.id===ma.dataset.dlmais);const k=p&&chaveDe(p);
    if(!k){toast(`Escolha a ${(p&&p.opcoes&&p.opcoes.nome||"cor").toLowerCase()} primeiro`);const c=ma.closest(".dl-item")?.querySelector(".dl-ops");if(c){c.classList.remove("pisca");void c.offsetWidth;c.classList.add("pisca")}return}
    cart.q[k]=(cart.q[k]||0)+1;salvaCart();const y=scrollY;cardRender();scrollTo(0,y);return}
  const me=e.target.closest("[data-dlmenos]");if(me){const k=me.dataset.dlmenos;cart.q[k]=Math.max(0,(cart.q[k]||0)-1);if(!cart.q[k])delete cart.q[k];salvaCart();const y=scrollY;cardRender();scrollTo(0,y);return}
  if(e.target.closest("[data-dlck]")){ckRender();return}
  if(e.target.closest("[data-dlenviar]")){enviar();return}
});

/* ---------- página do produto: toca na foto ou no nome ---------- */
let prodAt=null,prodQ=1,prodOp=null;
function prodAbre(id){const p=(cardapio||[]).find(x=>x.id===id);if(!p||!loja)return;prodAt=p;prodQ=1;prodOp=p.opcoes?(sel[p.id]||null):null;
  let o=$("dl-prodv");if(!o){o=document.createElement("div");o.id="dl-prodv";o.className="dl-prodv";o.setAttribute("role","dialog");o.setAttribute("aria-modal","true");document.body.appendChild(o);o.addEventListener("click",prodClique)}
  prodRender();o.hidden=false;document.documentElement.classList.add("dl-trava");
  try{history.pushState({dlprod:1},"")}catch(e){}}
function prodFecha(volta){const o=$("dl-prodv");if(!o||o.hidden)return;o.hidden=true;document.documentElement.classList.remove("dl-trava");prodAt=null;
  if(volta!==false)try{if(history.state&&history.state.dlprod)history.back()}catch(e){}}
addEventListener("popstate",()=>{const o=$("dl-prodv");if(o&&!o.hidden)prodFecha(false)});
addEventListener("keydown",e=>{if(e.key==="Escape")prodFecha()});
function prodRender(){const p=prodAt,l=loja,o=$("dl-prodv");if(!p||!o)return;const pode=l.aberta&&!!l.pix,op=p.opcoes,pr=Number(p.preco);
  const noCarr=qtdDe(p.id);
  o.innerHTML=`<div class="dl-prodbg" data-dlpfecha></div><div class="dl-prodc">
  <button class="dl-prodx" type="button" data-dlpfecha aria-label="Fechar">×</button>
  ${p.foto_v?`<div class="dl-prodf"><img src="${esc(fotoUrl(l.id,p))}" alt="${esc(p.nome)}"></div>`:""}
  <div class="dl-prodt">
    <div class="eyebrow">${esc(String(p.categoria||"").trim()||l.nome)}</div>
    <h2>${esc(p.nome)}</h2>
    <div class="dl-prodp">${deDe(p)?`<s class="dl-de">${brl(deDe(p))}</s> `:""}<span class="num">${brl(pr)}</span></div>
    ${p.descricao?`<p class="dl-prodd">${esc(p.descricao)}</p>`:""}
    ${op?`<div class="dl-prodo"><b>${esc(op.nome)}</b><div class="dl-ops">${op.valores.map(v=>`<button type="button" class="dl-opc" data-dlpop="${esc(v)}" aria-pressed="${prodOp===v}">${esc(v)}</button>`).join("")}</div></div>`:""}
    <small class="hint" style="margin:0">Vendido por <b>${esc(l.nome)}</b>${noCarr?` · ${noCarr} já no pedido`:""}</small>
  </div>
  <div class="dl-prodb">${pode?`<div class="dl-qt dl-prodq"><button type="button" data-dlpq="-1" aria-label="Menos">−</button><b>${prodQ}</b><button type="button" data-dlpq="1" aria-label="Mais">+</button></div>
    <button class="btn" type="button" data-dlpadd>Adicionar · ${brl(pr*prodQ)}</button>`:`<p class="hint" style="margin:0;flex:1">${!l.aberta?"A loja está fechada agora. O pedido libera quando ela abrir.":"Essa loja ainda está preparando os pedidos pelo app."}</p>`}</div>
  </div>`}
function prodClique(e){
  if(e.target.closest("[data-dlpfecha]")){prodFecha();return}
  const po=e.target.closest("[data-dlpop]");if(po){prodOp=po.dataset.dlpop;prodRender();return}
  const pq=e.target.closest("[data-dlpq]");if(pq){prodQ=Math.min(99,Math.max(1,prodQ+Number(pq.dataset.dlpq)));prodRender();return}
  if(e.target.closest("[data-dlpadd]")){const p=prodAt;if(!p)return;
    if(p.opcoes&&!prodOp){toast(`Escolha a ${(p.opcoes.nome||"cor").toLowerCase()} primeiro`);const c=$("dl-prodv").querySelector(".dl-ops");if(c){c.classList.remove("pisca");void c.offsetWidth;c.classList.add("pisca")}return}
    const k=p.opcoes?p.id+"|"+prodOp:p.id;if(p.opcoes)sel[p.id]=prodOp;
    cart.q[k]=(cart.q[k]||0)+prodQ;salvaCart();const y=scrollY;prodFecha();cardRender();scrollTo(0,y);
    toast(`${prodQ}× ${p.nome}${p.opcoes?" ("+prodOp+")":""} no pedido ✓`)}
}

/* ---------- pedido pago pelo app (Pix na Woovi): dinheiro vai direto pra loja ---------- */
let pedCanal=null;
async function pagarApp(end,bairro,obs){
  if(window.cxFotoGarante&&!(await cxFotoGarante()))return;
  const b=$("dl-env-b");b.disabled=true;const t=b.innerHTML;b.textContent="Gerando o Pix…";
  const{data,error}=await sb.functions.invoke("woovi-pedido",{body:{loja_id:loja.id,itens:itens().map(x=>x.op?{id:x.p.id,n:x.n,op:x.op}:{id:x.p.id,n:x.n}),endereco:end,bairro,obs,...(retira?{retirada:true,entrega:0}:{entrega:frete?frete.v:0,km:frete?frete.km:null,lat:frete?frete.lat:null,lng:frete?frete.lng:null})}});
  b.disabled=false;b.innerHTML=t;
  if(error||!data||!data.brcode){let m=data&&data.erro;if(!m)try{const j=await error.context.json();m=j&&j.erro}catch(x){}toast(m||"Não deu pra gerar o Pix agora. Tente de novo.");return}
  pixMostra(data);esperaPago(data.id);meusPedLoad(); // o pedido já aparece em Meus pedidos, com "Cancelar"
}
// mudou entrega/retirada ou o endereço depois de gerar o Pix: o Pix antigo não vale mais (ele vence sozinho)
function pixLimpa(){const w=$("dl-pix");if(!w||!w.innerHTML.trim()||w.querySelector(".dl-pixbox.ok"))return;
  if(pedCanal){try{sb.removeChannel(pedCanal)}catch(e){}pedCanal=null}pedVivo=null;
  w.innerHTML="";const b=$("dl-env-b"),h=$("dl-env-h");if(b)b.hidden=false;if(h)h.hidden=false;toast("O valor mudou: gere o Pix de novo.")}
async function cancelaPed(id,btn){
  if(!confirm("Cancelar esse pedido? O Pix gerado deixa de valer."))return;
  if(btn){btn.disabled=true;btn.textContent="Cancelando…"}
  const{data,error}=await sb.functions.invoke("woovi-pedido",{body:{cancelar:id}});
  let m=data&&data.erro;if(error&&!m){try{const j=await error.context.json();m=j&&j.erro}catch(x){}}
  if(m||error){toast(m||"Não deu pra cancelar agora. Tente de novo.");if(btn){btn.disabled=false;btn.textContent="Cancelar pedido"}meusPedLoad();return}
  if(pedVivo===id){pedVivo=null;if(pedCanal){try{sb.removeChannel(pedCanal)}catch(e){}pedCanal=null}const w=$("dl-pix");if(w)w.innerHTML=`<div class="dl-pixbox"><b>Pedido cancelado</b><p class="hint" style="margin:0">O Pix não vale mais. Seu carrinho continua aqui se quiser pedir de novo.</p></div>`;const b2=$("dl-env-b");if(b2)b2.hidden=false}
  toast("Pedido cancelado ✓");meusPedLoad()}
document.addEventListener("click",e=>{const c=e.target.closest("[data-dlcanc]");if(c){e.preventDefault();cancelaPed(c.dataset.dlcanc,c);return}
  const v=e.target.closest("[data-dlverpix]");if(!v)return;const p=meusPed.find(x=>x.id===v.dataset.dlverpix),w=$("dlpx-"+v.dataset.dlverpix);if(!p||!w)return;
  if(!w.hidden){w.hidden=true;v.textContent="Ver QR Code do Pix";return}
  const qr=/^https:\/\//.test(p.qrcode||"")?`<img src="${esc(p.qrcode)}" alt="QR Code do Pix" width="220" height="220" style="display:block;margin:4px auto;background:#fff;border-radius:10px">`:"";
  w.innerHTML=`<div class="dl-pixbox"><b>Pague ${brl(Number(p.total))} no Pix</b>${qr}<button class="btn full" type="button" data-dlcp="${p.id}">Copiar Pix copia e cola</button><p class="hint" style="margin:0;text-align:center">Paga de qualquer banco, até de conta de outra pessoa.</p></div>`;
  w.hidden=false;v.textContent="Esconder QR Code";
  w.querySelector("[data-dlcp]").onclick=()=>{(navigator.clipboard?navigator.clipboard.writeText(p.brcode):Promise.reject()).then(()=>toast("Pix copiado ✓ Cole no app do seu banco."),()=>prompt("Copie o código do Pix:",p.brcode))};
  if(pedVivo!==p.id)esperaPago(p.id)});
function pixMostra(d){
  const w=$("dl-pix");if(!w)return;$("dl-env-b").hidden=true;$("dl-env-h").hidden=true;
  const qr=/^https:\/\//.test(d.qrcode||"")?`<img src="${esc(d.qrcode)}" alt="QR Code do Pix" width="220" height="220" style="display:block;margin:4px auto;background:#fff;border-radius:10px">`:"";
  w.innerHTML=`<div class="dl-pixbox"><b>Pague ${brl(Number(d.total))} no Pix</b>${qr}
    <button class="btn full" type="button" id="dl-pix-cp">Copiar Pix copia e cola</button>
    <p class="hint" style="margin:0;text-align:center" id="dl-pix-st">Aguardando o pagamento… Vale 30 minutos.</p>
    <button class="btn ghost full dl-canc" type="button" data-dlcanc="${esc(d.id)}">Cancelar pedido</button></div>`;
  $("dl-pix-cp").onclick=()=>{(navigator.clipboard?navigator.clipboard.writeText(d.brcode):Promise.reject()).then(()=>toast("Pix copiado ✓ Cole no app do seu banco."),()=>prompt("Copie o código do Pix:",d.brcode))};
  w.scrollIntoView({behavior:"smooth",block:"center"});
}
let pedVivo=null;
function esperaPago(id){pedVivo=id;
  if(pedCanal){try{sb.removeChannel(pedCanal)}catch(e){}pedCanal=null}
  let fim=false;const ok=()=>{if(fim||pedVivo!==id)return;fim=true;if(pedCanal){try{sb.removeChannel(pedCanal)}catch(e){}pedCanal=null}
    if(loja&&cart.loja===loja.id){cart={loja:loja.id,q:{}};salvaCart()}
    const w=$("dl-pix");if(w)w.innerHTML=`<div class="dl-pixbox ok"><b>✓ Pago! Seu pedido foi pra loja.</b><p class="hint" style="margin:0">Acompanhe na aba Pedidos, com o seu código de entrega. A loja prepara e chama o motoboy.</p></div>`;
    toast("Pagamento confirmado ✓ Seu código de entrega está em Pedidos");setTimeout(()=>{loja=null;meusPedLoad();if(typeof go==="function")go("pedidos");scrollTo(0,0)},2500)};
  try{pedCanal=sb.channel("ped-"+id).on("postgres_changes",{event:"UPDATE",schema:"public",table:"pedidos_loja",filter:`id=eq.${id}`},m=>{if(m.new&&m.new.status==="pago")ok()}).subscribe()}catch(e){}
  let n=0;const tick=async()=>{if(fim||pedVivo!==id||++n>200)return;const r=await sb.from("pedidos_loja").select("status").eq("id",id).maybeSingle();
    if(r.data&&r.data.status==="pago")return ok();if(r.data&&r.data.status==="expirado"){const s=$("dl-pix-st");if(s)s.textContent="O Pix venceu. Faça o pedido de novo.";return}setTimeout(tick,6000)};setTimeout(tick,6000);
}
/* cliente: seus pedidos do delivery */
let meusPed=[];
const stTxt=p=>p.status==="aguardando"?"Aguardando o Pix":p.status==="cancelado"?"Cancelado":p.retirada&&p.status==="saiu"?"Pronto pra retirar 🏪":p.retirada&&p.status==="entregue"?"Retirado ✓":p.retirada&&p.status==="aceito"?"A loja está separando":ST[p.status]||p.status;
const ST={aguardando:"Aguardando pagamento",pago:"Pago · a loja vai aceitar",aceito:"A loja está preparando",saiu:"Saiu pra entrega 🛵",entregue:"Entregue ✓",cancelado:"Cancelado",expirado:"Pix vencido"};
let meusCod={},meusCanal=null;
async function meusPedLoad(){if(!sb||!uid)return;let r=await sb.from("pedidos_loja").select("id,numero,loja_id,itens,subtotal,servico,entrega,total,status,criado_em,retirada,endereco,brcode,qrcode,pago_em,repasse_status,repasse_em,pix_e2e,cliente_nome").eq("cliente_id",uid).in("status",["aguardando","pago","aceito","saiu","entregue","cancelado"]).order("criado_em",{ascending:false}).limit(8);
  if(r.error&&/pix_e2e|repasse|pago_em|subtotal|servico|cliente_nome/.test(r.error.message||""))r=await sb.from("pedidos_loja").select("id,numero,loja_id,itens,total,status,criado_em,retirada,endereco,brcode,qrcode").eq("cliente_id",uid).in("status",["aguardando","pago","aceito","saiu","entregue","cancelado"]).order("criado_em",{ascending:false}).limit(8);
  if(r.error&&/retirada/.test(r.error.message||""))r=await sb.from("pedidos_loja").select("id,numero,loja_id,itens,total,status,criado_em").eq("cliente_id",uid).in("status",["aguardando","pago","aceito","saiu","entregue","cancelado"]).order("criado_em",{ascending:false}).limit(8);
  if(r.error&&/numero/.test(r.error.message||""))r=await sb.from("pedidos_loja").select("id,loja_id,itens,total,status,criado_em").eq("cliente_id",uid).in("status",["aguardando","pago","aceito","saiu","entregue","cancelado"]).order("criado_em",{ascending:false}).limit(8);
  const agora=Date.now();
  if(lojas==null&&!(r.error)&&(r.data||[]).length){try{const q=await sb.rpc("lojas_publicas");if(!q.error&&lojas==null)lojas=(q.data||[]).filter(l=>l.id!==uid)}catch(e){}}
  meusPed=(r.error?[]:r.data||[]).filter(p=>p.status==="aguardando"?agora-new Date(p.criado_em)<35*60e3:p.status==="cancelado"?agora-new Date(p.criado_em)<24*3600e3:true);
  window.cxTemPedLoja=meusPed.length>0;
  const ab=meusPed.filter(p=>p.status!=="entregue").map(p=>p.id);
  if(ab.length){const k=await sb.from("pedido_loja_codigos").select("pedido_id,codigo").in("pedido_id",ab);if(!k.error)(k.data||[]).forEach(x=>meusCod[x.pedido_id]=x.codigo)}
  if(!meusCanal){try{meusCanal=sb.channel("mp-"+uid).on("postgres_changes",{event:"UPDATE",schema:"public",table:"pedidos_loja",filter:`cliente_id=eq.${uid}`},m=>{
    const T=m.new&&m.new.retirada?{aceito:"A loja aceitou seu pedido ✓",saiu:"Seu pedido está pronto! Vá buscar na loja com o código.",entregue:"Pedido retirado ✓"}:{aceito:"A loja aceitou seu pedido ✓",saiu:"Seu pedido saiu pra entrega! Tenha o código em mãos.",entregue:"Pedido entregue ✓"};
    if(m.new&&m.new.status==="entregue"&&window.cxAvaliar)setTimeout(cxAvaliar,2500);
    if(m.new&&m.old&&m.new.status!==m.old.status&&T[m.new.status]){toast(T[m.new.status]);if(window.alertaPedido)alertaPedido(m.new,T[m.new.status])}
    meusPedLoad()}).subscribe()}catch(e){}}
  const pl=$("pd-loja");if(pl){pl.innerHTML=meusPedHtml();pl.hidden=!meusPed.length;
    const vz=document.querySelector("#pd-lista .empty");if(vz)vz.hidden=meusPed.length>0}
  if(!loja)cliRender()}
window.cxMeusPedLoad=()=>{try{meusPedLoad()}catch(e){}};
if(typeof go==="function"){const g0=go;go=function(v){g0.apply(this,arguments);if(v==="pedidos"&&uid){meusPedLoad();if(ehLoja())pedLojaLoad()}}}
function meusPedHtml(){if(!meusPed.length)return"";const lj=id=>(lojas||[]).find(l=>l.id===id)||{},nome=id=>lj(id).nome||"Loja";
  const zap=p=>{const w=so(lj(p.loja_id).whats).replace(/^55(?=\d{10,11}$)/,"");return w?`<a class="dl-zap sm" href="https://wa.me/55${w}?text=${encodeURIComponent(`Oi! Sou cliente do pedido ${p.numero?"#"+p.numero+" ":""}pelo Cadernex.`)}" target="_blank" rel="noopener">${IC.zap||""}Falar com a loja</a>`:""};
  return`<div class="card stack"><div><div class="eyebrow">Delivery das lojas</div><h2 style="margin:2px 0 0">Seus pedidos nas lojas</h2></div>${meusPed.map(p=>`<div class="dl-ped"><div class="row"><b>${p.numero?`#${p.numero} · `:""}${esc(nome(p.loja_id))}</b><span class="dl-pill${["saiu","entregue"].includes(p.status)?" on":""}">${esc(stTxt(p))}</span></div><small class="hint">${(p.itens||[]).map(i=>`${i.n}× ${esc(i.nome)}`).join(", ")} · ${brl(Number(p.total))}</small>${p.retirada&&!["entregue","cancelado"].includes(p.status)?`<small class="hint">🏪 ${esc(p.endereco||"Retirar na loja")}</small>`:""}${p.status==="aguardando"?`<div class="dl-pacts"><span class="hint" style="margin:0">Ainda não pago. O Pix vale 30 minutos.</span><button class="btn ghost dl-canc" type="button" data-dlcanc="${p.id}">Cancelar pedido</button></div>${p.brcode?`<button class="btn full" type="button" data-dlverpix="${p.id}" style="margin-top:6px">Ver QR Code do Pix</button><div class="dl-pixw" id="dlpx-${p.id}" hidden></div>`:""}`:p.status==="pago"?`<small class="hint">Pra cancelar um pedido já pago, fale com a loja.</small>${zap(p)}`:p.status==="cancelado"?"":zap(p)}${["pago","aceito","saiu","entregue"].includes(p.status)?`<button class="dl-comp" type="button" data-dlcomp="${p.id}">🧾 Comprovante do pagamento</button>`:""}${p.status!=="entregue"&&meusCod[p.id]?`<div class="dl-cod"><small>${p.retirada?"Código de retirada":"Código de entrega"}</small><b class="num">${esc(meusCod[p.id])}</b><span>${p.retirada?"Mostre esse código no balcão da loja na hora de buscar.":"Passe esse código só quando receber o pedido na mão."}</span></div>`:""}</div>`).join("")}</div>`}

/* ---------- comprovante: a rota do dinheiro de um pedido (cliente → Cadernex → loja) ---------- */
function compDt(d){if(!d)return"—";const x=new Date(d);return x.toLocaleDateString("pt-BR")+" às "+x.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}
function compAbre(id){const p=(pedLoja||[]).find(x=>x.id===id)||(meusPed||[]).find(x=>x.id===id);if(!p)return;
  const souLoja=(pedLoja||[]).some(x=>x.id===id),lj=(lojas||[]).find(l=>l.id===p.loja_id)||{};
  const env=["enviado","manual"].includes(p.repasse_status),man=p.repasse_status==="manual";
  const passo=(n,t,v,linhas)=>`<div class="cp-passo"><span class="cp-n">${n}</span><div><b>${t}</b>${v?`<b class="cp-v">${v}</b>`:""}${linhas.filter(Boolean).map(l=>`<small>${l}</small>`).join("")}</div></div>`;
  const id2=v=>v?`ID do Pix: <code>${esc(v)}</code>`:"";
  const cli=passo(1,"Cliente pagou no Pix",brl(Number(p.total)),[compDt(p.pago_em),id2(p.pix_e2e),"Pago para Cadernex Labs (CNPJ 70.019.938/0001-39), pela Woovi"]);
  const cad=passo(2,"Cadernex separou o pagamento","",[souLoja?`Parte da loja: ${brl(Number(p.repasse))}`:"",souLoja&&p.entrega_app?`Entrega (paga pelo cliente): ${brl(Number(p.entrega))}`:"","A parte da loja vai direto pro Pix dela, na hora"]);
  const loj=passo(3,env?"Loja recebeu no Pix ✓":p.repasse_status==="erro"?"Repasse em conferência":"Repasse da loja",souLoja||env?brl(Number(p.repasse)):"",[env?(man?"Pago por fora pelo Cadernex":compDt(p.repasse_em)):p.repasse_status==="erro"?"O Cadernex está resolvendo e tenta de novo sozinho":"Aguardando",souLoja?id2(p.repasse_e2e):"",souLoja&&p.repasse_chave?`Para a chave ${esc(p.repasse_chave)}`:""]);
  const titulo=`Pedido ${p.numero?"#"+p.numero:""} · ${esc(lj.nome||(souLoja?"sua loja":"Loja"))}`;
  let txt=`Comprovante Cadernex\n${titulo.replace(/<[^>]+>/g,"")}\n1. Cliente pagou ${brl(Number(p.total))} em ${compDt(p.pago_em)}${p.pix_e2e?` (ID ${p.pix_e2e})`:""}\n2. Repasse da loja: ${env?(man?"pago por fora":"enviado em "+compDt(p.repasse_em)):"em andamento"}${souLoja?` · ${brl(Number(p.repasse))}${p.repasse_e2e?` (ID ${p.repasse_e2e})`:""}`:""}`;
  let o=$("dl-compv");if(!o){o=document.createElement("div");o.id="dl-compv";o.className="dl-compv";document.body.appendChild(o)}
  o.innerHTML=`<div class="dl-compc" role="dialog" aria-label="Comprovante"><div class="row"><div><div class="eyebrow">Comprovante Cadernex</div><b>${titulo}</b></div><button class="dl-compx" type="button" aria-label="Fechar">×</button></div>
    <div class="cp-rota">${cli}${cad}${loj}${p.retirada?"":`<div id="cp-moto">${passo(4,"Entrega do motoqueiro","",["Carregando…"])}</div>`}</div>
    <small class="hint">${souLoja?"Confira no extrato do seu banco: o Pix recebido mostra o mesmo ID do Pix.":"O seu banco mostra o mesmo ID do Pix no comprovante do pagamento."}</small>
    <button class="btn full" type="button" id="dl-comppdf">Compartilhar comprovante em PDF</button></div>`;
  compMoto=null;
  o.hidden=false;o.onclick=e=>{if(e.target===o||e.target.closest(".dl-compx"))o.hidden=true;
    if(e.target.closest("#dl-comppdf")){compPdf(p,souLoja,lj);return}
    if(e.target.closest("#dl-compsh")){if(navigator.share)navigator.share({title:"Comprovante Cadernex",text:txt}).catch(()=>{});else{try{navigator.clipboard.writeText(txt);toast("Comprovante copiado ✓")}catch(e2){}}}};
  // passo 4: o motoqueiro (entregou e recebeu no Pix) — vem de uma função segura do banco
  if(!p.retirada)(async()=>{const w=()=>$("cp-moto");let m=null;try{const r=await sb.rpc("comprovante_moto",{pid:p.id});if(!r.error)m=r.data}catch(e2){}
    if(!w())return;
    compMoto=m;
    if(!m){w().innerHTML=passo(4,"Entrega do motoqueiro","",["Informação indisponível no momento"]);return}
    if(!m.tem){w().innerHTML=passo(4,"Entrega do motoqueiro","",[m.entrega_app?"Aguardando a loja chamar o motoqueiro":"Entrega feita pela própria loja"]);return}
    const pg=["enviado","manual"].includes(m.repasse_status),ent=m.status==="entregue";
    w().innerHTML=passo(4,pg?`${esc(m.nome)} entregou e recebeu no Pix ✓`:ent?`${esc(m.nome)} entregou`:`${esc(m.nome)} está com o pedido`,pg&&souLoja&&m.repasse!=null?brl(Number(m.repasse)):"",
      [ent?`Entregue em ${compDt(m.entregue_em)}, com o código do cliente`:"A entrega só fecha com o código do cliente",
       pg?(m.repasse_status==="manual"?"Pago por fora pelo Cadernex":`Pix enviado em ${compDt(m.repasse_em)}`):ent?"Pix do motoqueiro em andamento":"O motoqueiro só recebe depois de entregar",
       pg?id2(m.repasse_e2e):""]);
    txt+=`\n3. Entrega: ${ent?"entregue em "+compDt(m.entregue_em):"em andamento"}${pg?` · motoqueiro pago${m.repasse_e2e?` (ID ${m.repasse_e2e})`:""}`:""}`})()}
document.addEventListener("click",e=>{const b=e.target.closest("[data-dlcomp]");if(b)compAbre(b.dataset.dlcomp)});
/* comprovante em PDF: monta uma folha A4 (com marca d'água Cadernex Labs) e abre o "Salvar como PDF" do celular */
let compMoto=null;
function compPdf(p,souLoja,lj){
  const m=compMoto&&compMoto.tem?compMoto:null,env=["enviado","manual"].includes(p.repasse_status),man=p.repasse_status==="manual";
  const mPago=m&&["enviado","manual"].includes(m.repasse_status);
  const nomeCli=p.cliente_nome||(!souLoja&&perfil&&perfil.nome)||"Cliente";
  const nomeLoja=souLoja?(perfil.loja_nome||lj.nome||"Loja"):(lj.nome||"Loja");
  const nomeMoto=p.retirada?"Retirada na loja":m?m.nome:(p.entrega_app?"Aguardando motoqueiro":"Entrega feita pela loja");
  const dt=d=>d?compDt(d).replace(" às "," "):"—";
  // folha A4 desenhada num canvas (150 dpi) e embrulhada num PDF de 1 página
  const W=1240,H=1754,cv=document.createElement("canvas");cv.width=W;cv.height=H;const c=cv.getContext("2d");
  const F="Roboto, Arial, sans-serif",ink="#15181d",mu="#6b7280",ln="#e5e7eb";
  const T=(t,x,y,sz,o={})=>{c.font=`${o.b?"700 ":""}${sz}px ${o.mono?"monospace":F}`;c.fillStyle=o.c||ink;c.textAlign=o.a||"left";c.fillText(t,x,y)};
  const wrap=(t,x,y,mx,sz,lh,o={})=>{c.font=`${o.b?"700 ":""}${sz}px ${F}`;let l="";for(const w of String(t).split(" ")){const k=l?l+" "+w:w;if(c.measureText(k).width>mx&&l){T(l,x,y,sz,o);y+=lh;l=w}else l=k}if(l){T(l,x,y,sz,o);y+=lh}return y};
  const rr=(x,y,w,h,r,fill,stroke)=>{c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=2;c.stroke()}};
  const hl=(y,w2,cor)=>{c.fillStyle=cor||ln;c.fillRect(70,y,W-140,w2||2)};
  c.fillStyle="#fff";c.fillRect(0,0,W,H);
  // marca d'água
  c.save();c.globalAlpha=.06;c.fillStyle="#000";c.translate(W/2,H/2);c.rotate(-28*Math.PI/180);c.textAlign="center";
  for(const dy of[-700,-230,240,710]){c.font=`900 120px ${F}`;c.fillText("CADERNEX LABS",0,dy);c.font=`700 44px ${F}`;c.fillText("CNPJ 70.019.938/0001-39",0,dy+70)}c.restore();
  // cabeçalho
  rr(70,70,W-140,160,20,"#0b0f14");T("Cadernex",110,150,64,{b:1,c:"#f3ba2f"});T("Comprovante de pagamento",110,198,28,{c:"#d6dae0"});
  T(`Pedido ${p.numero?"#"+p.numero:""}`,W-110,150,38,{b:1,c:"#fff",a:"right"});const ag=new Date();T(`Emitido em ${ag.toLocaleDateString("pt-BR")} ${ag.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}`,W-110,196,22,{c:"#b8bec7",a:"right"});
  // partes
  const bw=(W-140-2*24)/3;[["CLIENTE",nomeCli],["LOJA",nomeLoja],["MOTOQUEIRO",nomeMoto]].forEach((q,k)=>{const x=70+k*(bw+24);rr(x,262,bw,110,14,"rgba(255,255,255,.9)","#dfe2e7");T(q[0],x+20,302,19,{b:1,c:mu});
    c.font=`700 28px ${F}`;let n=q[1];while(c.measureText(n).width>bw-40&&n.length>3)n=n.slice(0,-2)+"…";T(n,x+20,346,28,{b:1})});
  // itens
  let y=430;T("ITENS DO PEDIDO",70,y,20,{b:1,c:mu});y+=28;T("QTD",80,y,18,{b:1,c:mu});T("ITEM",170,y,18,{b:1,c:mu});T("VALOR",W-80,y,18,{b:1,c:mu,a:"right"});y+=12;hl(y,3,ink);y+=38;
  for(const it of(p.itens||[]).slice(0,12)){const n=Number(it.n)||1;T(String(n),80,y,24);T(it.preco!=null?brl(Number(it.preco)*n):"—",W-80,y,24,{a:"right"});const y2=wrap(it.nome,170,y,760,24,32);y=Math.max(y+32,y2);hl(y-20,1);y+=18}
  const res=[["Produtos",p.subtotal],["Taxa de serviço",p.servico],[p.retirada?"":"Entrega",p.retirada?null:p.entrega]].filter(x=>x[0]&&x[1]!=null&&Number(x[1])>0);
  y+=6;for(const r of res){T(r[0],640,y,24,{c:"#374151"});T(brl(Number(r[1])),W-80,y,24,{a:"right"});y+=36}
  c.fillStyle=ink;c.fillRect(640,y-22,W-80-640,3);y+=16;T("Total pago no Pix",640,y,28,{b:1});T(brl(Number(p.total)),W-80,y,30,{b:1,a:"right"});y+=70;
  // rota do dinheiro
  T("ROTA DO DINHEIRO",70,y,20,{b:1,c:mu});y+=28;T("ETAPA",140,y,18,{b:1,c:mu});T("DATA E HORA",720,y,18,{b:1,c:mu});T("VALOR",W-80,y,18,{b:1,c:mu,a:"right"});y+=12;hl(y,3,ink);y+=44;
  const rota=[["1","Cliente pagou no Pix",`${nomeCli} → Cadernex Labs`,dt(p.pago_em),brl(Number(p.total)),p.pix_e2e],
    ["2","Repasse para a loja",nomeLoja,env?(man?"Pago por fora":dt(p.repasse_em)):"Em andamento",souLoja?brl(Number(p.repasse)):(env?"Enviado":"—"),souLoja?p.repasse_e2e:null],
    ...(p.retirada?[]:[["3","Entrega e pagamento do motoqueiro",nomeMoto,m&&m.entregue_em?dt(m.entregue_em):"—",mPago?(souLoja&&m.repasse!=null?brl(Number(m.repasse)):"Pago"):"—",mPago?m.repasse_e2e:null]])];
  for(const r of rota){c.beginPath();c.arc(96,y-9,18,0,7);c.fillStyle="#f3ba2f";c.fill();T(r[0],96,y,20,{b:1,a:"center"});
    T(r[1],140,y,26,{b:1});T(r[3],720,y,24);T(r[4],W-80,y,26,{b:1,a:"right"});y+=34;T(r[2],140,y,22,{c:mu});y+=32;
    T(r[5]?`ID do Pix: ${r[5]}`:"ID do Pix: —",140,y,19,{mono:1,c:"#4b5563"});y+=22;hl(y,1);y+=46}
  y=wrap("O ID do Pix é o mesmo que aparece no comprovante e no extrato do banco de quem pagou e de quem recebeu. A entrega só é confirmada com o código de 4 números do cliente.",70,y,W-140,21,30,{c:"#4b5563"});
  // rodapé
  hl(H-130,2,"#dfe2e7");T("Cadernex Labs · CNPJ 70.019.938/0001-39 · cadernex.com.br",W/2,H-88,21,{b:1,c:mu,a:"center"});T("Pagamentos por Pix processados pela Woovi. Este comprovante não é nota fiscal.",W/2,H-56,19,{c:mu,a:"center"});
  // PDF (1 página A4 com a imagem)
  const b64=cv.toDataURL("image/jpeg",.92).split(",")[1],jpg=Uint8Array.from(atob(b64),ch=>ch.charCodeAt(0));
  const enc=t=>new TextEncoder().encode(t),partes=[],offs=[];let tam=0;const add=u=>{partes.push(u);tam+=u.length};
  add(enc("%PDF-1.4\n%\xC7\xEC\n"));
  const obj=(n,txt,stream)=>{offs[n]=tam;add(enc(`${n} 0 obj\n${txt}\n`));if(stream){add(enc("stream\n"));add(stream);add(enc("\nendstream\n"))}add(enc("endobj\n"))};
  obj(1,"<< /Type /Catalog /Pages 2 0 R >>");obj(2,"<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>");
  obj(4,`<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`,jpg);
  const cs=enc("q 595.28 0 0 841.89 0 0 cm /Im0 Do Q");obj(5,`<< /Length ${cs.length} >>`,cs);
  const xr=tam;add(enc(`xref\n0 6\n0000000000 65535 f \n${[1,2,3,4,5].map(n=>String(offs[n]).padStart(10,"0")+" 00000 n \n").join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`));
  const nome=`comprovante-cadernex-${p.numero||String(p.id).slice(0,8)}.pdf`,arq=new File(partes,nome,{type:"application/pdf"});
  if(navigator.canShare&&navigator.canShare({files:[arq]})){navigator.share({files:[arq],title:"Comprovante Cadernex"}).catch(()=>{})}
  else{const u=URL.createObjectURL(arq),a=document.createElement("a");a.href=u;a.download=nome;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);toast("Comprovante baixado ✓")}}

/* lojista: receber pelo app + pedidos */
/* ---------- chave Pix da loja ---------- */
let pixInfo=null;
async function pixLoad(){if(!sb||!uid)return;const r=await sb.from("dados_pessoais").select("cpf,cnpj,pix_tipo,pix_chave").eq("user_id",uid).maybeSingle();
  if(r.error&&/pix_/.test(r.error.message||"")){const r2=await sb.from("dados_pessoais").select("cpf,cnpj").eq("user_id",uid).maybeSingle();pixInfo=r2.data||{}}else pixInfo=r.data||{};
  const k=$("dl-pixk");if(k)k.textContent=chaveTxt()}
const TIPOS={cpf:"CPF",cnpj:"CNPJ",celular:"Celular",email:"E-mail",aleatoria:"Aleatória"};
function fmtChave(t,v){v=String(v||"");
  if(t==="cpf")return v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,"$1.$2.$3-$4");
  if(t==="cnpj")return v.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,"$1.$2.$3/$4-$5");
  if(t==="celular")return v.replace(/^\+55(\d{2})(\d{4,5})(\d{4})$/,"($1) $2-$3");return v}
function chaveTxt(){const p=pixInfo;if(!p)return"carregando…";
  if(p.pix_chave){const t=p.pix_tipo,v=p.pix_chave;
    return TIPOS[t]+" "+(t==="cpf"?"***."+v.slice(3,6)+"."+v.slice(6,9)+"-**":t==="celular"?fmtChave(t,v).replace(/\d{4}-/,"****-"):t==="email"?v.replace(/^(.{2}).*(@.*)$/,"$1***$2"):t==="aleatoria"?v.slice(0,8)+"…":fmtChave(t,v))}
  const cn=so(p.cnpj),cp=so(p.cpf);
  if(cn.length===14)return"CNPJ "+fmtChave("cnpj",cn)+" (do cadastro)";
  if(cp.length===11)return"CPF ***."+cp.slice(3,6)+"."+cp.slice(6,9)+"-** (do cadastro)";
  return"Nenhuma: complete o cadastro ou cadastre uma chave"}
const PH={cnpj:"00.000.000/0000-00",cpf:"000.000.000-00",celular:"(62) 90000-0000",email:"loja@email.com",aleatoria:"xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"};
function pxPh(){const t=$("dl-pxt").value,i=$("dl-pxv");i.placeholder=PH[t];i.inputMode=t==="email"||t==="aleatoria"?"text":"numeric";i.type=t==="email"?"email":"text"}
// confere os dígitos verificadores: evita salvar celular no lugar do CPF
function dvCpf(c){if(!/^\d{11}$/.test(c)||/^(\d)\1{10}$/.test(c))return false;const d=k=>{let s=0;for(let i=0;i<k;i++)s+=+c[i]*(k+1-i);return(s*10)%11%10};return d(9)===+c[9]&&d(10)===+c[10]}
function dvCnpj(c){if(!/^\d{14}$/.test(c)||/^(\d)\1{13}$/.test(c))return false;const d=k=>{const w=k===12?[5,4,3,2,9,8,7,6,5,4,3,2]:[6,5,4,3,2,9,8,7,6,5,4,3,2];let s=0;for(let i=0;i<k;i++)s+=+c[i]*w[i];const r=s%11;return r<2?0:11-r};return d(12)===+c[12]&&d(13)===+c[13]}
function normChave(t,v){v=String(v||"").trim();
  if(t==="cpf"){v=so(v);return dvCpf(v)?v:null}
  if(t==="cnpj"){v=so(v);return dvCnpj(v)?v:null}
  if(t==="celular"){v=so(v).replace(/^55(?=\d{10,11}$)/,"");return/^\d{10,11}$/.test(v)?"+55"+v:null}
  if(t==="email"){v=v.toLowerCase();return/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)&&v.length<=77?v:null}
  if(t==="aleatoria"){v=v.toLowerCase();return/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v)?v:null}
  return null}
document.addEventListener("change",e=>{if(e.target.id==="dl-pxt")pxPh()});
document.addEventListener("submit",async e=>{if(e.target.id!=="dl-pixf")return;e.preventDefault();
  const t=$("dl-pxt").value,v=normChave(t,$("dl-pxv").value),senha=$("dl-pxs").value,b=e.target.querySelector("[type=submit]");
  if(!v){const n=so($("dl-pxv").value);toast(t==="cpf"&&/^\d{2}9\d{8}$/.test(n)?"Esse número parece um celular, não um CPF. Se a chave é o celular, escolha o tipo Celular.":"Essa chave não parece um "+TIPOS[t]+" válido. Confira.");$("dl-pxv").focus();return}
  if(senha.length<6){toast("Digite sua senha do Cadernex");$("dl-pxs").focus();return}
  b.disabled=true;b.textContent="Conferindo…";
  try{const{data:{user}}=await sb.auth.getUser();
    const a=await sb.auth.signInWithPassword({email:user.email,password:senha});if(a.error){toast("Senha errada.");$("dl-pxs").value="";$("dl-pxs").focus();return}
    const{error}=await sb.rpc("pix_chave_definir",{tipo:t,chave:v});if(error)throw error;
    perfil.loja_pix=false;await pixLoad();admRender();toast("Chave salva. Agora ligue o recebimento pra conferir a chave.")}
  catch(err){console.error(err);toast(/pix_chave_definir/.test(String(err&&err.message))?"Falta atualizar o banco de dados (pix-chave.sql).":"Não salvou. Confira a internet e tente de novo.")}
  finally{b.disabled=false;b.textContent="Salvar chave"}});
async function pixLigar(on){
  if(on&&window.cxFotoGarante&&!(await cxFotoGarante())){admRender();return}
  if(on){if(!pixInfo)await pixLoad();
    if(!pixInfo||!(pixInfo.pix_chave||pixInfo.cnpj||pixInfo.cpf)){toast("Complete seu cadastro com CPF ou CNPJ, ou cadastre uma chave Pix");if(typeof abrirDados==="function")abrirDados();return}
    const sw=document.querySelector("[data-dlpixsw]");if(sw)sw.classList.add("busy");toast("Conferindo sua chave Pix…");
    const{data,error}=await sb.functions.invoke("woovi-pedido",{body:{teste:true}});
    if(sw)sw.classList.remove("busy");
    if(error||!data||!data.ok){let m=data&&data.erro;if(!m&&error){try{m=(await error.context.json()).erro}catch(x){}}
      toast(m||"Não deu pra conferir a chave agora. Tente de novo.");return}}
  safe(async()=>{await savePerfil({loja_pix:on});admRender()},on?"Pronto! Chave conferida, sua loja recebe pelo app ✓":"Desligado: os clientes não conseguem pedir até você ligar de novo");
}
let pedLoja=[],pedLojaCanal=null;const camVisto=new Set();
async function pedLojaLoad(){if(!sb||!uid||!ehLoja())return;
  if(!pixInfo)pixLoad();
  const r=await sb.from("pedidos_loja").select("*").eq("loja_id",uid).in("status",["aguardando","pago","aceito","saiu","entregue"]).order("criado_em",{ascending:false}).limit(30);
  const ag=Date.now();pedLoja=(r.error?[]:r.data||[]).filter(p=>p.status!=="aguardando"||(p.brcode&&ag-new Date(p.criado_em)<35*60e3));pedLoja.forEach(p=>{if(p.status==="aguardando")camVisto.add(p.id)});admRender();pedRecRender();
  if(!pedLojaCanal){try{pedLojaCanal=sb.channel("pl-"+uid).on("postgres_changes",{event:"*",schema:"public",table:"pedidos_loja",filter:`loja_id=eq.${uid}`},m=>{
    if(m.new&&m.new.status==="aguardando"){if(m.new.brcode&&!camVisto.has(m.new.id)){camVisto.add(m.new.id);pedCaminho(m.new)}}
    else if(m.new&&m.new.status==="pago"&&(!m.old||m.old.status!=="pago"))novoPedido(m.new);pedLojaLoad()}).subscribe()}catch(e){}}
}
// pedido a caminho: o cliente gerou o Pix e está pagando (ainda não pago)
function pedCaminho(p){
  const t=`🛒 Pedido a caminho${p.numero?" #"+p.numero:""} · ${brl(Number(p.total))}`;
  try{window.cxSom&&cxSom(2)}catch(e){}try{navigator.vibrate&&navigator.vibrate([200,100,200])}catch(e){}
  if(document.hidden&&window.cxNotificar)cxNotificar(t,`${p.cliente_nome||"Um cliente"} está pagando no Pix. Espere o pagamento cair antes de preparar.`,"pedcam-"+p.id);
  toast(t+" · aguardando o Pix");
}
// alerta de pedido novo pra loja: som, vibração, notificação e aviso na tela
function novoPedido(p){
  const t=`🛍️ Pedido novo pago${p.numero?" #"+p.numero:""} · ${brl(Number(p.total))}`;
  try{window.cxSom&&cxSom(5)}catch(e){}try{navigator.vibrate&&navigator.vibrate([400,150,400,150,400])}catch(e){}
  if(document.hidden&&window.cxNotificar)cxNotificar(t,`${p.cliente_nome||"Cliente"} pagou pelo app. Toque pra aceitar.`,"pedloja-"+p.id);
  toast(t);
  let a=$("dl-alerta");if(!a){a=document.createElement("button");a.id="dl-alerta";a.type="button";document.body.appendChild(a)}
  a.textContent=t+" · Ver pedido";a.hidden=false;a.onclick=()=>{a.hidden=true;window.cxNavUser=Date.now();go("lojas");setTimeout(()=>{const c=document.querySelector(".dl-ped");if(c)c.scrollIntoView({behavior:"smooth",block:"center"})},300)};
}
function acoesPed(p){
  if(p.status==="pago")return`<button class="btn full" type="button" data-pdid="${p.id}" data-pdst="aceito">Aceitar pedido</button>`;
  if(p.retirada){ // cliente busca na loja: sem motoboy
    const fm=`<form class="dl-ent" data-pdent="${p.id}"><input inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="Código" aria-label="Código de retirada do cliente" required><button class="btn" type="submit">Retirado ✓</button></form><small class="hint" style="margin:0">Quando o cliente chegar, peça o código de 4 números que aparece no app dele.</small>`;
    if(p.status==="aceito")return`<button class="btn full" type="button" data-pdid="${p.id}" data-pdst="saiu">✅ Pedido pronto: avisar o cliente</button>`+fm;
    return p.status==="saiu"?fm:"";
  }
  if(p.entrega_app){ // entrega automática: o cliente já pagou a entrega
    if(!p.corrida_id&&p.status==="aceito")return`<button class="btn full" type="button" data-pdpronto="${p.id}">✅ Pedido pronto: chamar motoboy</button><small class="hint" style="margin:0">A entrega já foi paga pelo cliente. O motoboy recebe quando entregar, com o código do cliente. Você não paga nada.</small>`;
    if(p.corrida_id&&["aceito","saiu"].includes(p.status))return`<div class="dl-moto">🛵 Motoboy · ${esc(motoSt(p.corrida_id))}<br><small class="hint">A corrida já está paga. Na coleta, passe o código de coleta que aparece em Pedidos.</small></div>`;
    return"";
  }
  const desp=p.status==="aceito"?(p.corrida_id?`<div class="dl-moto">🚀 Entregador chamado · ${esc(motoSt(p.corrida_id))}<br><small class="hint">Quando ele coletar, o cliente é avisado que saiu pra entrega. Pague a corrida em Pedidos quando ele aceitar.</small></div><button class="btn ghost full" type="button" data-pdid="${p.id}" data-pdst="saiu">Saiu pra entrega (sem o app)</button>`:`<button class="btn full" type="button" data-pdmoto="${p.id}">🚀 Despachar: moto, bike ou frete</button><button class="btn ghost full" type="button" data-pdid="${p.id}" data-pdst="saiu">Saiu pra entrega (sem o app)</button>`):"";
  const cod=["aceito","saiu"].includes(p.status)&&!p.corrida_id?`<form class="dl-ent" data-pdent="${p.id}"><input inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="Código" aria-label="Código de entrega do cliente" required><button class="btn" type="submit">Entregue ✓</button></form><small class="hint" style="margin:0">Na entrega, peça ao cliente o código de 4 números que aparece no app dele.</small>`:"";
  return desp+cod;
}
function pedLojaHtml(){
  if(!perfil.loja_pix)return"";
  const ativos=pedLoja.filter(p=>p.status!=="entregue"),feitos=pedLoja.filter(p=>p.status==="entregue").slice(0,5);
  const um=p=>{const w=so(p.cliente_whats);if(p.status==="aguardando")return`<div class="dl-ped dl-cam"><div class="row"><b>${p.numero?`#${p.numero} · `:""}${new Date(p.criado_em).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})} · ${esc(p.cliente_nome||"Cliente")}</b><span class="dl-pill">⏳ Aguardando o Pix</span></div>
    <div>${(p.itens||[]).map(i=>`${i.n}× ${esc(i.nome)}`).join("<br>")}</div>
    <small class="dl-camt">🛒 <b>Pedido a caminho.</b> O cliente gerou o Pix de ${brl(Number(p.total))} e está pagando. <b>Ainda não prepare</b>: avisamos com som quando o pagamento cair. Se ele não pagar em 30 minutos, o pedido some sozinho.</small></div>`;
    return`<div class="dl-ped"><div class="row"><b>${p.numero?`#${p.numero} · `:""}${new Date(p.criado_em).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})} · ${esc(p.cliente_nome||"Cliente")}</b><span class="dl-pill${p.status==="pago"?"":" on"}">${esc(stTxt(p))}</span></div>
    <div>${(p.itens||[]).map(i=>`${i.n}× ${esc(i.nome)}`).join("<br>")}</div>
    ${p.retirada?`<small class="dl-retl">🏪 O cliente vai buscar na loja${p.obs?` · Obs.: ${esc(p.obs)}`:""}</small>`:`<small class="hint">Entregar em: ${esc(p.endereco)}${p.bairro?" — "+esc(p.bairro):""}${p.obs?` · Obs.: ${esc(p.obs)}`:""}</small>`}
    <small class="hint">Produtos ${brl(Number(p.subtotal))} − 12% Cadernex${p.entrega_app||p.retirada||!Number(p.entrega)?"":` + entrega ${brl(Number(p.entrega))}`} = <b>você recebe ${brl(Number(p.repasse))}</b>${["enviado","manual"].includes(p.repasse_status)?" · no seu Pix ✓":p.repasse_status==="erro"?" · em conferência":""}${p.entrega_app?` · entrega de ${brl(Number(p.entrega))} paga pelo cliente`:""}</small><button class="dl-comp" type="button" data-dlcomp="${p.id}">🧾 Comprovante: rota do dinheiro</button>
    ${w?`<a class="link" href="https://wa.me/55${w}" target="_blank" rel="noopener">WhatsApp do cliente</a>`:""}
    ${acoesPed(p)}</div>`};
  return`<div class="card stack"><div><div class="eyebrow">Pagos pelo app</div><h2 style="margin:2px 0 0">Pedidos da loja</h2></div>
    ${ativos.length?ativos.map(um).join(""):`<p class="hint" style="margin:0">Nenhum pedido em andamento. Quando um cliente pagar, ele aparece aqui na hora.</p>`}
    ${feitos.length?`<details class="dl-entr"><summary>Entregues (${feitos.length})</summary>${feitos.map(um).join("")}</details>`:""}</div>`;
}
/* os pedidos recebidos também aparecem em Pedidos (app da loja), no topo */
function pedRecRender(){const w=$("pd-lojarec");if(!w)return;const h=ehLoja()?pedLojaHtml():"";w.innerHTML=h;w.hidden=!h;
  if(!w.dataset.ok){w.dataset.ok=1;w.addEventListener("click",e=>{
    const ps=e.target.closest("[data-pdst]");if(ps){pedStatus(ps.dataset.pdid,ps.dataset.pdst,ps);return}
    const pm=e.target.closest("[data-pdmoto]");if(pm){chamarMoto(pm.dataset.pdmoto,pm);return}
    const pp=e.target.closest("[data-pdpronto]");if(pp){pp.disabled=true;pp.textContent="Chamando o motoboy…";
      safe(async()=>{const r=await sb.rpc("pedido_loja_pronto",{pid:pp.dataset.pdpronto});if(r.error){pp.disabled=false;pp.textContent="✅ Pedido pronto: chamar motoboy";throw Object.assign(r.error,{cxMsg:r.error.message})}
        if(typeof corrLoad==="function")corrLoad();await pedLojaLoad()},"Motoboy chamado! Avisamos quando alguém aceitar.")}})}}
/* chamar motoboy: a corrida já sai pronta com a coleta na loja e a entrega no endereço do pedido */
function motoSt(cid){const c=(typeof minhas!=="undefined"&&Array.isArray(minhas)?minhas:[]).find(x=>x.id===cid);
  return!c?"procurando":c.status==="aberta"?"procurando motoboy":c.status==="aceita"?"a caminho da loja":c.status==="coletada"?"levando até o cliente":c.status==="entregue"?"entregue ✓":c.status==="cancelada"?"cancelada":"procurando"}
/* ---------- despacho multimodal: a loja escolhe moto, bike, picape ou caminhão ---------- */
const MODAIS=[
  {v:"moto",i:"🛵",n:"Moto",d:"Rápido: comida, celular, itens pequenos"},
  {v:"bike",i:"🚲",n:"Bike",d:"Pertinho e leve, até 5 km"},
  {v:"picape_p",i:"🛻",n:"Picape pequena",d:"Volumes médios: caixas, eletros pequenos",fr:1},
  {v:"picape_m",i:"🛻",n:"Picape média",d:"Volumes grandes: móveis, material de obra",fr:1},
  {v:"caminhao",i:"🚚",n:"Caminhão pequeno",d:"Carga pesada ou muita coisa",fr:1}];
const TX_SERV=0.14,TX_APP=3,AJUD=typeof AJUDANTE!=="undefined"?AJUDANTE:70;
const precoModal=(m,k,aj)=>m.fr?(typeof precoFrete==="function"?precoFrete(m.v,k,aj,0):Math.ceil(((m.v==="picape_p"?40:m.v==="picape_m"?60:150)+(m.v==="picape_p"?3:m.v==="picape_m"?3.5:5)*k+aj*AJUD)*2)/2)
  :(typeof justo==="function"?justo(k):Math.max(6,Math.ceil(1.25*Math.max(0,k)*2)/2));
const totLoja=v=>Math.round((v*(1+TX_SERV)+TX_APP)*100)/100;
async function kmPedido(p){
  try{let a=perfil.loja_lat&&perfil.loja_lng?{lat:+perfil.loja_lat,lng:+perfil.loja_lng}:null;
    if(!a&&window.cxGeo)a=await cxGeo.ponto(perfil.loja_end+", Goiânia, GO");
    const cep=(String(p.endereco).match(/CEP (\d{5})-?(\d{3})/)||[]).slice(1).join("");
    let b=cep.length===8?await cepPonto(cep):null;
    if(!b&&window.cxGeo)b=await cxGeo.ponto([String(p.endereco).replace(/ — CEP.*$/,""),p.bairro,"Goiânia","GO"].filter(Boolean).join(", "));
    if(!a||!b)return null;
    let m=window.cxGeo?await cxGeo.rotaMetros(a,b):null;
    if(!m){const R=6371e3,r=x=>x*Math.PI/180,dl=r(b.lat-a.lat),dn=r(b.lng-a.lng),h=Math.sin(dl/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dn/2)**2;m=2*R*Math.asin(Math.sqrt(h))*1.3}
    return Math.round(m/100)/10}catch(e){return null}}
async function chamarMoto(pid,b){
  const p=pedLoja.find(x=>x.id===pid);if(!p||p.corrida_id)return;
  if(!String(perfil.loja_end||"").trim()){toast("Coloque o endereço da loja primeiro (em Logo, capa e endereço)");return}
  b.disabled=true;const t0=b.textContent;b.textContent="Calculando a distância…";
  const k=await kmPedido(p);b.disabled=false;b.textContent=t0;
  despachoAbrir(p,k);
}
function despachoAbrir(p,k){
  let esc_=$("dsp-bg");if(esc_)esc_.remove();
  let sel=null,aj=0;
  const bg=document.createElement("div");bg.id="dsp-bg";bg.setAttribute("role","dialog");bg.setAttribute("aria-modal","true");bg.setAttribute("aria-label","Despachar pedido");
  const kmTxt=k!=null?`${String(k).replace(".",",")} km até o cliente`:"Não achamos a distância: confira o valor";
  const kk=k!=null?k:3;
  const opc=()=>MODAIS.map(m=>{const off=m.v==="bike"&&kk>5,v=precoModal(m,kk,m.fr?aj:0);
    return`<button type="button" class="dsp-op${sel&&sel.v===m.v?" on":""}" data-dspv="${m.v}"${off?" disabled":""}><span class="dsp-i">${m.i}</span><span class="dsp-t"><b>${m.n}</b><small>${off?"Mais de 5 km: bike não vai":m.d}</small></span><span class="dsp-p"><b>${brl(v)}</b><small>você paga ${brl(totLoja(v))}</small></span></button>`}).join("");
  bg.innerHTML=`<div id="dsp-box"><div class="dsp-h"><div><div class="eyebrow">Despachar${p.numero?" pedido #"+p.numero:" pedido"}</div><h2 style="margin:2px 0 0">Como vai a entrega?</h2></div><button type="button" class="dsp-x" aria-label="Fechar" data-dspx>✕</button></div>
    <p class="hint" style="margin:0">${esc(perfil.loja_bairro||"Sua loja")} → ${esc(p.bairro||"cliente")} · ${kmTxt}</p>
    <div class="dsp-ops">${opc()}</div>
    <label class="dsp-aj" hidden><input type="checkbox" id="dsp-ajc"> Precisa de ajudante pra carregar (+ ${brl(AJUD)})</label>
    <label class="dsp-val" hidden>Valor da corrida (pode aumentar pra achar entregador mais rápido)<input id="dsp-v" inputmode="decimal"></label>
    <p class="hint dsp-res" style="margin:0"></p>
    <button class="btn full" type="button" id="dsp-ok" disabled>Escolha o veículo</button>
    <p class="hint" style="margin:0;font-size:12px">Por cima da corrida: 14% de serviço + R$ 3,00 de taxa do app. O cliente pagou ${brl(Number(p.entrega)||0)} de entrega.</p></div>`;
  document.body.appendChild(bg);
  const ops=bg.querySelector(".dsp-ops"),vin=bg.querySelector("#dsp-v"),res=bg.querySelector(".dsp-res"),ok=bg.querySelector("#dsp-ok");
  const minimo=()=>sel?precoModal(sel,kk,sel.fr?aj:0):0;
  const valor=()=>{const v=Math.round(Number(String(vin.value).replace(/\./g,"").replace(",","."))*100)/100;return isFinite(v)?v:0};
  const atual=()=>{if(!sel)return;const v=Math.max(valor(),0);res.innerHTML=`Você paga <b>${brl(totLoja(v))}</b> · o entregador recebe ${brl(Math.round(v*0.92*100)/100)}`;ok.disabled=v<minimo();ok.textContent=v<minimo()?`Mínimo ${brl(minimo())}`:`Chamar ${sel.n.toLowerCase()} · ${brl(v)}`};
  const escolhe=m=>{sel=m;bg.querySelector(".dsp-aj").hidden=!m.fr;if(!m.fr){aj=0;bg.querySelector("#dsp-ajc").checked=false}
    ops.innerHTML=opc();bg.querySelector(".dsp-val").hidden=false;vin.value=minimo().toFixed(2).replace(".",",");atual()};
  ops.addEventListener("click",e=>{const o=e.target.closest("[data-dspv]");if(!o||o.disabled)return;escolhe(MODAIS.find(m=>m.v===o.dataset.dspv))});
  bg.querySelector("#dsp-ajc").onchange=e=>{aj=e.target.checked?1:0;if(sel){ops.innerHTML=opc();vin.value=minimo().toFixed(2).replace(".",",");atual()}};
  vin.addEventListener("input",atual);
  const fecha=()=>bg.remove();
  bg.addEventListener("click",e=>{if(e.target===bg||e.target.closest("[data-dspx]"))fecha()});
  // sugestão: moto pra até 5 itens, picape pra pedido grande
  const qtd=(p.itens||[]).reduce((s,i)=>s+Number(i.n||1),0);escolhe(MODAIS[qtd>15?2:0]);
  ok.onclick=()=>{const v=valor();if(!sel||v<minimo())return;ok.disabled=true;ok.textContent="Chamando…";
    despachar(p,sel,v,k,aj).then(fecha,()=>{ok.disabled=false;atual()})};
}
async function despachar(p,m,valor,k,aj){
  const item=("Pedido"+(p.numero?" #"+p.numero:"")+" de "+(p.cliente_nome||"cliente")+": "+(p.itens||[]).map(i=>i.n+"× "+i.nome).join(", ")).slice(0,120);
  try{
    const ins={coleta_bairro:perfil.loja_bairro||"Loja",entrega_bairro:p.bairro||"Cliente",item,valor,veiculo:m.v,distancia_km:k};
    if(m.fr)Object.assign(ins,{tipo:"frete",ajudantes:aj,andares:0,agendado_para:null});
    const{data,error}=await sb.from("corridas").insert(ins).select().single();if(error)throw error;
    const r=await sb.from("corridas_det").insert({corrida_id:data.id,coleta_end:perfil.loja_end,entrega_end:p.endereco+(p.bairro?" — "+p.bairro:""),contato:so(p.cliente_whats)||perfil.telefone||null,obs:p.obs||null});
    if(r.error){await sb.rpc("mudar_corrida",{cid:data.id,acao:"cancelar"});throw r.error}
    const l=await sb.rpc("pedido_loja_corrida",{pid:p.id,cid:data.id});if(l.error)throw l.error;
    toast(`${m.n} chamado! Avisamos quando alguém aceitar.`);
    if(typeof corrLoad==="function")corrLoad();pedLojaLoad();
  }catch(e){console.error(e);toast(e&&e.message&&/foto|Pix|mínimo|Falta/i.test(e.message)?e.message:"Não deu pra chamar agora. Confira a internet e tente de novo.");throw e}
}
document.addEventListener("submit",e=>{const f=e.target.closest("[data-pdent]");if(!f)return;e.preventDefault();
  const i=f.querySelector("input"),b=f.querySelector("button"),cod=so(i.value);if(cod.length!==4){toast("O código tem 4 números");i.focus();return}
  b.disabled=true;safe(async()=>{const r=await sb.rpc("pedido_loja_entregar",{pid:f.dataset.pdent,cod});b.disabled=false;
    if(r.error){i.value="";i.focus();throw Object.assign(r.error,{cxMsg:r.error.message})}await pedLojaLoad();if(window.cxAvaliar)setTimeout(cxAvaliar,1500)},"Pedido entregue ✓ Código conferido")});
function pedStatus(id,novo,b){b.disabled=true;safe(async()=>{const r=await sb.rpc("pedido_loja_status",{pid:id,novo});b.disabled=false;if(r.error)throw Object.assign(r.error,{cxMsg:r.error.message});await pedLojaLoad()},novo==="aceito"?"Pedido aceito ✓":novo==="saiu"?"Cliente avisado ✓":"Pedido entregue ✓")}

/* ---------- ligações com o resto do app ---------- */
async function abrirDoLink(){const v=linkPend();if(!v||!uid)return;try{localStorage.removeItem(LINK_KEY)}catch(e){}
  const id=await idDoLink(v);if(!id)return;
  window.cxNavUser=Date.now(); // não deixa o app puxar de volta pro início
  if(id===uid){go("lojas");return}go("lojas");abrirLoja(id)}
function entrar(){admRender();if(!loja)lojasLoad();if(ehLoja()&&!meus.length)meusLoad();pedLojaLoad();meusPedLoad()}
if(typeof go==="function"){const g=go;go=function(v){g(v);if(v==="lojas")entrar()}}
const _al=window.agendaLoad;window.agendaLoad=async()=>{await _al();vitrineFechar();meusLoad();pedLojaLoad();await dadosPendentes();abrirDoLink()};
if(uid)setTimeout(()=>{meusLoad();abrirDoLink()},0);
window.cxDelivery={abrir:abrirLoja};
})();
