/* Cadernex — GPS ao vivo da corrida: o entregador liga, o cliente acompanha no mapa */
(function(){
const ATIVO=["aceita","coletada"],VEL={moto:25,bike:14,qualquer:20,carroceria:22,picape_p:25,picape_m:25,caminhao:20};
const icV=v=>(VEIC[v]||VEIC.moto).i; // km/h médios na cidade
let gpsOn=false,watchId=null,ultimo=null,enviado=null,erroEnvio=false,wake=null,carregou=false,canal=null,leafletP=null;
const pos={},mapas={};
try{gpsOn=sessionStorage.getItem("cx-gps")==="1"}catch(e){}
const guarda=()=>{try{sessionStorage.setItem("cx-gps",gpsOn?"1":"0")}catch(e){}};
const ativasEnt=()=>minhas.filter(c=>c.entregador_id===uid&&ATIVO.includes(c.status));
const ativasCli=()=>minhas.filter(c=>c.cliente_id===uid&&c.entregador_id&&ATIVO.includes(c.status));
function metros(a,b,c,d){const R=6371e3,r=x=>x*Math.PI/180;const h=Math.sin(r(c-a)/2)**2+Math.cos(r(a))*Math.cos(r(c))*Math.sin(r(d-b)/2)**2;return 2*R*Math.asin(Math.sqrt(h))}
const haS=t=>{const s=Math.max(0,Math.round((Date.now()-t)/1000));return s<10?"agora":s<60?`há ${s} s`:s<3600?`há ${Math.floor(s/60)} min`:"há mais de 1 hora"};
const kmTxt=m=>m<1000?`${Math.round(m/10)*10} m`:`${String((m/1000).toFixed(1)).replace(".",",")} km`;

/* ---------- entregador ---------- */
function ligar(){
  if(!navigator.geolocation){toast("Seu celular não liberou a localização");return}
  gpsOn=true;guarda();
  if(watchId==null)watchId=navigator.geolocation.watchPosition(onPos,onErr,{enableHighAccuracy:true,maximumAge:5000,timeout:30000});
  pedirWake();pintar();
}
function desligar(msg){
  gpsOn=false;guarda();if(watchId!=null)navigator.geolocation.clearWatch(watchId);watchId=null;ultimo=null;
  if(wake){wake.release().catch(()=>{});wake=null}
  pintar();if(msg)toast(msg);
}
async function pedirWake(){try{if(gpsOn&&!wake&&navigator.wakeLock&&!document.hidden){wake=await navigator.wakeLock.request("screen");wake.addEventListener("release",()=>wake=null)}}catch(e){}}
document.addEventListener("visibilitychange",()=>{if(!document.hidden)pedirWake()});
async function onPos(p){
  ultimo={lat:+p.coords.latitude.toFixed(6),lng:+p.coords.longitude.toFixed(6),precisao:Math.round(p.coords.accuracy||0),t:Date.now()};
  const as=ativasEnt();if(!as.length){if(carregou)desligar("GPS desligado: você não tem corrida em andamento.");return}
  // manda no máximo a cada 8 s, e só se andou 15 m ou se passou 30 s
  const longe=!enviado||metros(enviado.lat,enviado.lng,ultimo.lat,ultimo.lng)>15;
  if(enviado&&(Date.now()-enviado.t<8000||(!longe&&Date.now()-enviado.t<30000))){pintar();return}
  enviado={...ultimo,t:Date.now()};
  const agora=new Date().toISOString();
  const{error}=await sb.from("corrida_pos").upsert(as.map(c=>({corrida_id:c.id,lat:ultimo.lat,lng:ultimo.lng,precisao:ultimo.precisao,atualizado_em:agora})));
  erroEnvio=!!error;if(error)enviado=null;pintar();
}
function onErr(e){if(e.code===1)desligar("Você bloqueou a localização. Libere nas configurações do navegador pra ligar o GPS.")}

/* ---------- cliente ---------- */
async function posLoad(){
  const ids=ativasCli().map(c=>c.id);if(!ids.length)return;
  const r=await sb.from("corrida_pos").select("*").in("corrida_id",ids);
  if(!r.error)r.data.forEach(x=>pos[x.corrida_id]=x);pintar();
}
function posSub(){
  if(canal||!sb.channel)return;
  canal=sb.channel("corrida_pos").on("postgres_changes",{event:"*",schema:"public",table:"corrida_pos"},p=>{
    if(p.eventType==="DELETE"){delete pos[p.old.corrida_id];pintar();return}
    if(p.new&&minhas.some(c=>c.id===p.new.corrida_id&&c.cliente_id===uid)){pos[p.new.corrida_id]=p.new;pintar()}}).subscribe();
}
function leaflet(){
  if(window.L)return Promise.resolve();
  if(leafletP)return leafletP;
  leafletP=new Promise((ok,falha)=>{
    const css=document.createElement("link");css.rel="stylesheet";css.href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";document.head.appendChild(css);
    const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";s.onload=ok;s.onerror=()=>{leafletP=null;falha()};document.head.appendChild(s)});
  return leafletP;
}
const pino=(t,cls)=>L.divIcon({className:"rpin "+cls,html:`<span>${t}</span>`,iconSize:[26,26],iconAnchor:[13,13]});
// o mapa segue o motoqueiro; se a pessoa mexer no mapa, para de seguir por 20 s e mostra o botão "Seguir"
const PAUSA=20000;
function seguidor(el,voltar,rot){
  const st={em:0},b=document.createElement("button");b.type="button";b.className="rseg";b.hidden=true;b.textContent=rot||"◎ Seguir o entregador";
  b.addEventListener("click",ev=>{ev.stopPropagation();st.em=0;b.hidden=true;voltar()});
  ["touchstart","mousedown","wheel"].forEach(t=>el.addEventListener(t,ev=>{if(ev.target===b||(ev.target.closest&&ev.target.closest(".rbusca,.rdest")))return;st.em=Date.now();b.hidden=false},{passive:true}));
  el.appendChild(b);if(window.L&&L.DomEvent){L.DomEvent.disableClickPropagation(b);L.DomEvent.disableScrollPropagation(b)}
  st.livre=()=>{if(st.em&&Date.now()-st.em>PAUSA){st.em=0;b.hidden=true}return!st.em};
  return st;
}
/* ---------- tipos de mapa: padrão, relevo e satélite (a escolha fica salva neste celular) ---------- */
const SVG_CAM='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 8l10 5 10-5-10-5Z"/><path d="m2 13 10 5 10-5"/><path d="m2 17.5 10 5 10-5" opacity=".5"/></svg>';
const SVG_CHEIA='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
const SVG_X='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const SVG_BUS='<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><g class="agulha"><path d="M12 2.5l3.6 9.5H8.4z" fill="#e5484d"/><path d="M12 21.5 8.4 12h7.2z" fill="currentColor" opacity=".45"/><circle cx="12" cy="12" r="1.6" fill="#fff"/></g></svg>';
/* ---------- tipos de mapa: padrão, relevo e satélite (a escolha fica salva neste celular) ---------- */
function camadas(map){
  map.options.maxZoom=20;
  const osm=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:20,maxNativeZoom:19,keepBuffer:1,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'});
  const rel=L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",{maxZoom:20,maxNativeZoom:17,keepBuffer:1,subdomains:"abc",attribution:'© OpenStreetMap · © <a href="https://opentopomap.org">OpenTopoMap</a>'});
  // satélite com nome das ruas por cima (híbrido). Imagem até o zoom 18 (o que existe em Goiânia); acima disso só amplia
  const esri=n=>`https://server.arcgisonline.com/ArcGIS/rest/services/${n}/MapServer/tile/{z}/{y}/{x}`;
  const sat=L.layerGroup([
    L.tileLayer(esri("World_Imagery"),{maxZoom:20,maxNativeZoom:18,keepBuffer:1,attribution:"Imagens © Esri"}),
    L.tileLayer(esri("Reference/World_Transportation"),{maxZoom:20,maxNativeZoom:18,keepBuffer:1,pane:"overlayPane",opacity:.85}),
    L.tileLayer(esri("Reference/World_Boundaries_and_Places"),{maxZoom:20,maxNativeZoom:18,keepBuffer:1,pane:"overlayPane"})]);
  // miniatura de cada tipo: o pedaço do mapa onde a pessoa está agora
  const mini=k=>{const c=map.getCenter(),z=Math.min(15,Math.max(11,Math.round(map.getZoom()-1))),n=2**z,x=Math.floor((c.lng+180)/360*n),
      rd=c.lat*Math.PI/180,y=Math.floor((1-Math.log(Math.tan(rd)+1/Math.cos(rd))/Math.PI)/2*n);
    return k==="padrao"?`https://tile.openstreetmap.org/${z}/${x}/${y}.png`:k==="relevo"?`https://a.tile.opentopomap.org/${z}/${x}/${y}.png`:esri("World_Imagery").replace("{z}",z).replace("{y}",y).replace("{x}",x)};
  const tipos={padrao:{n:"Padrão",l:osm},relevo:{n:"Relevo",l:rel},satelite:{n:"Satélite",l:sat}};
  const antigo={"🗺️ Mapa":"padrao","⛰️ Relevo":"relevo","🛰️ Satélite":"satelite"};
  let esc="padrao";try{let v=localStorage.getItem("cx-mapa-tipo");v=antigo[v]||v;if(v&&tipos[v])esc=v}catch(e){}
  const el=map.getContainer();
  const marca=()=>{el.classList.toggle("map-natural",esc!=="padrao");el.classList.toggle("map-sat",esc==="satelite")};
  tipos[esc].l.addTo(map);marca();
  if(map.attributionControl)map.attributionControl.setPrefix(false);
  const Ctl=L.Control.extend({options:{position:"bottomleft"},onAdd(){
    const w=L.DomUtil.create("div","rcam");
    w.innerHTML=`<button type="button" class="rbtn rcam-b" aria-label="Tipo de mapa" aria-expanded="false">${SVG_CAM}</button><div class="rcam-p" hidden><b>Tipo de mapa</b><div class="rcam-l"></div></div>`;
    const b=w.querySelector(".rcam-b"),pn=w.querySelector(".rcam-p"),li=w.querySelector(".rcam-l");
    const fecha=()=>{pn.hidden=true;b.setAttribute("aria-expanded","false");document.removeEventListener("pointerdown",fora,true)};
    const fora=e=>{if(!w.contains(e.target))fecha()};
    const abre=()=>{li.innerHTML=Object.entries(tipos).map(([k,t])=>`<button type="button" class="rcam-o${k===esc?" on":""}" data-t="${k}" aria-pressed="${k===esc}"><span class="rcam-i ${k}"><img alt="" loading="lazy" src="${mini(k)}" onerror="this.remove()"></span>${t.n}</button>`).join("");
      pn.hidden=false;b.setAttribute("aria-expanded","true");document.addEventListener("pointerdown",fora,true)};
    b.addEventListener("click",()=>pn.hidden?abre():fecha());
    li.addEventListener("click",e=>{const o=e.target.closest("[data-t]");if(!o)return;const k=o.dataset.t;
      if(k!==esc){map.removeLayer(tipos[esc].l);esc=k;tipos[k].l.addTo(map);marca();try{localStorage.setItem("cx-mapa-tipo",k)}catch(x){}}fecha()});
    L.DomEvent.disableClickPropagation(w);L.DomEvent.disableScrollPropagation(w);return w}});
  const ctl=new Ctl().addTo(map);
  // mapa que gira: os controles ficam fora da parte que gira (senão somem nos cantos)
  const fora=el.classList.contains("dmap-rot")?el.parentElement:null;
  if(fora){const c=ctl.getContainer();c.classList.add("ctl-fora","ctl-camadas");fora.appendChild(c);
    if(map.attributionControl){const a=map.attributionControl.getContainer();a.classList.add("ctl-fora","ctl-atrib");fora.appendChild(a)}}
}
function montaMapa(el,c){
  const id=c.id;
  if(mapas[id]){if(mapas[id].el!==el){el.replaceWith(mapas[id].el);mapas[id].map.invalidateSize()}return mapas[id]}
  if(!window.L){leaflet().then(()=>pintar()).catch(()=>{el.innerHTML=`<p class="hint" style="margin:8px">Não deu pra carregar o mapa. Verifique a internet.</p>`});return null}
  const map=L.map(el,{zoomControl:false,attributionControl:true}).setView([-14.235,-51.925],4); // Brasil (o mapa centraliza na pessoa quando tem a posição)
  camadas(map);
  const m={el,map,ent:null,pts:L.layerGroup().addTo(map)};
  m.seg=seguidor(el,()=>{const cc=minhas.find(x=>x.id===id);if(cc)atualizaMapa(m,cc)});
  const d=dets[id];
  if(d&&d.coleta_lat!=null)L.marker([d.coleta_lat,d.coleta_lng],{icon:pino("C","col"),title:"Coleta"}).addTo(m.pts);
  if(d&&d.entrega_lat!=null)L.marker([d.entrega_lat,d.entrega_lng],{icon:pino("E","ent"),title:"Entrega"}).addTo(m.pts);
  mapas[id]=m;setTimeout(()=>map.invalidateSize(),50);return m;
}
function atualizaMapa(m,c){
  const p=pos[c.id];if(!m)return;
  if(p){const ll=[p.lat,p.lng];
    if(!m.ent)m.ent=L.marker(ll,{icon:pino(icV(c.ent_veiculo||c.veiculo),"mot suave"),zIndexOffset:1000,title:"Entregador"}).addTo(m.map);else m.ent.setLatLng(ll);
    if(m.seg.livre()){const d=dets[c.id],alvo=c.status==="aceita"?[d?.coleta_lat,d?.coleta_lng]:[d?.entrega_lat,d?.entrega_lng];
      if(!m.el.offsetWidth)return;m.map.invalidateSize({pan:false});
      const z=m.map.getZoom(),dentro=m.map.getBounds().pad(-0.15).contains(ll);
      // perto do destino: enquadra os dois; longe: centraliza no motoqueiro com zoom de rua
      if(alvo[0]!=null&&m.map.distance(ll,alvo)<2500)m.map.fitBounds([ll,alvo],{padding:[40,40],maxZoom:17});
      else if(!m.ini||z<14)m.map.setView(ll,16);
      else m.map.panTo(ll,{animate:true,duration:dentro?0.8:0.4});
      m.ini=true}}
  else if(m.ent){m.ent.remove();m.ent=null}
}

/* ---------- pintar os blocos de GPS nos cartões ---------- */
function pintar(){
  document.querySelectorAll(".gps[data-gps]").forEach(el=>{
    const id=el.dataset.gps,c=minhas.find(x=>x.id===id);if(!c)return;
    if(el.dataset.papel==="ent")el.innerHTML=blocoEnt();else blocoCli(el,c);
  });
  // tira mapas de corridas que acabaram
  Object.keys(mapas).forEach(id=>{if(!ativasCli().some(c=>c.id===id)){mapas[id].map.remove();delete mapas[id]}});
}
function blocoEnt(){
  if(!gpsOn)return `<div class="gps-h"><span class="gps-dot off"></span><b>GPS pro cliente desligado</b></div>
    <p class="hint">Ligue pra o cliente ver você no mapa até a entrega. Só ele vê, e só durante esta corrida.</p>
    <button class="btn full" type="button" data-gpson>Ligar GPS pro cliente</button>`;
  const st=erroEnvio?`<span style="color:var(--bad)">Falha ao enviar. Confira a internet.</span>`:enviado?`Enviado ${haS(enviado.t)}${ultimo&&ultimo.precisao?` · precisão ~${ultimo.precisao} m`:""}`:"Procurando sinal do GPS…";
  return `<div class="gps-h"><span class="gps-dot"></span><b>GPS ligado</b><button class="link" type="button" data-gpsoff style="margin-left:auto;padding:0">Desligar</button></div>
    <p class="hint">${st}</p>
    <p class="hint">Deixe o Cadernex aberto na tela: a tela não apaga sozinha enquanto o GPS estiver ligado. Se sair do app ou apagar a tela, o cliente fica vendo o último ponto enviado.</p>`;
}
function blocoCli(el,c){
  const p=pos[c.id],d=dets[c.id];
  let box=el.querySelector(".gps-mapa"),txt=el.querySelector(".gps-txt");
  if(!box){el.innerHTML=`<div class="gps-mapa"><div class="rmap" data-rmap="${c.id}"></div></div><p class="hint gps-txt"></p>`;box=el.querySelector(".gps-mapa");txt=el.querySelector(".gps-txt")}
  const cont=box.querySelector(".rmap");
  if(!p&&!mapas[c.id]){box.hidden=true;txt.innerHTML=`<b>Mapa ao vivo</b><br>Aparece aqui quando ${esc(c.entregador_nome||"o entregador")} ligar o GPS. Você também pode pedir pela conversa da corrida.`;return}
  box.hidden=false;
  const m=montaMapa(cont,c);atualizaMapa(m,c);
  if(!p){txt.textContent="O entregador desligou o GPS. Mostrando o mapa sem a posição dele.";return}
  const alvo=c.status==="aceita"?[d?.coleta_lat,d?.coleta_lng,"da coleta"]:[d?.entrega_lat,d?.entrega_lng,"da entrega"];
  const velha=Date.now()-new Date(p.atualizado_em)>120000;
  let t=`<b>${esc(c.entregador_nome||"Entregador")}</b> · posição ${haS(new Date(p.atualizado_em))}`;
  if(alvo[0]!=null){const mm=metros(p.lat,p.lng,alvo[0],alvo[1])*1.3,min=Math.max(1,Math.round(mm/1000/(VEL[c.veiculo]||20)*60));
    t+=`<br>A uns ${kmTxt(mm)} ${alvo[2]}${mm>150?`, cerca de ${min} min`:" — chegando!"}`}
  if(velha)t+=`<br><span style="color:var(--muted)">Sem atualização faz um tempo. O app dele pode estar fechado ou sem sinal.</span>`;
  txt.innerHTML=t;
}

/* ---------- ligar tudo ao app ---------- */
document.addEventListener("click",e=>{
  if(e.target.closest("[data-gpson]")){ligar();return}
  if(e.target.closest("[data-gpsoff]")){desligar("GPS desligado");return}
});

/* ---------- mapa de quem está disponível ---------- */
const GRADE=0.004,arred=x=>+(Math.round(x/GRADE)*GRADE).toFixed(3),GYN=[-16.6869,-49.2648];
let dWatch=null,dEu=null,dEnviado=null,dNegado=false,dMapEnt=null,dMarkEnt=null,dMarkVei=null,dCentrou=false,dSeg=null,dMapCli=null,dMarksCli=[],dKey="";
function novoMapa(el,ll,z){const map=L.map(el,{zoomControl:false}).setView(ll,z);
  camadas(map);
  setTimeout(()=>map.invalidateSize(),60);return map}
function dispLigar(){
  if(dWatch!=null||dNegado||!navigator.geolocation)return;
  dWatch=navigator.geolocation.watchPosition(async p=>{
    if(dWatch==null)return; // o GPS já foi desligado: ignora a última posição que chegou atrasada
    const eu={lat:p.coords.latitude,lng:p.coords.longitude,prec:Math.round(p.coords.accuracy||0)};dEu=eu;
    dirGps(p,eu);
    pintarDisp();navTick(eu);
    if(dWatch==null||!uid)return;
    const la=arred(eu.lat),ln=arred(eu.lng);
    if(dEnviado&&dEnviado.lat===la&&dEnviado.lng===ln)return; // só manda quando muda de quadra (~400 m)
    dEnviado={lat:la,lng:ln};await sb.from("disponiveis").update({lat:la,lng:ln}).eq("user_id",uid);
  },e=>{if(e.code===1){dNegado=true;dispDesligar();pintarDisp()}},{enableHighAccuracy:true,maximumAge:10000,timeout:30000});
}
let dAuto=false,dPrec=null;
/* ---------- endereço onde o entregador está (barra embaixo do mapa, tipo app de navegação) ---------- */
const dEnd={lat:null,lng:null,em:0,busy:false,txt:"",bar:null};
function endAtualiza(el,eu){
  if(!dEnd.bar||!el.contains(dEnd.bar)){const b=document.createElement("div");b.className="rend";b.innerHTML=`<span class="rend-p" aria-hidden="true"></span><div><b>Localizando endereço…</b><small></small></div>`;el.appendChild(b);dEnd.bar=b;
    if(window.L&&L.DomEvent){L.DomEvent.disableClickPropagation(b);L.DomEvent.disableScrollPropagation(b)}}
  // navegando: atualiza o nome da rua mais vezes (a cada ~40 m, no máximo a cada 6 s)
  const longe=dEnd.lat==null||metros(dEnd.lat,dEnd.lng,eu.lat,eu.lng)>(nav.on?40:60);
  if(dEnd.busy||!longe||Date.now()-dEnd.em<(nav.on?6000:15000)||!window.cxGeo||!cxGeo.endereco)return;
  dEnd.busy=true;dEnd.em=Date.now();
  cxGeo.endereco(eu.lat,eu.lng).then(a=>{dEnd.busy=false;if(!a)return;dEnd.lat=eu.lat;dEnd.lng=eu.lng;
    const b=dEnd.bar;if(!b)return;b.querySelector("b").textContent=a.rua?(a.rua+(a.num?", "+a.num:"")):(a.bairro||"Endereço não encontrado");
    const ba=a.rua?a.bairro:"",ci=a.cidade&&ba.toLowerCase()!==a.cidade.toLowerCase()?a.cidade:"";b.querySelector("small").textContent=[ba,ci].filter(Boolean).join(" · ")}).catch(()=>{dEnd.busy=false})}
/* ---------- busca de endereço no mapa do motoqueiro (como nos apps de GPS): mostra o ponto, o caminho, a distância e abre no Google Maps ou Waze ---------- */
let dDest=null,dDestMk=null,dRota=null,dDestCard=null,dRt=null;
// o trajeto fica guardado neste celular: se o app fechar ou recarregar, ele volta com o destino e a navegação
const NAVK="cx-nav";
const navGuarda=on=>{try{if(dDest)localStorage.setItem(NAVK,JSON.stringify({d:dDest,on:!!on,t:Date.now()}));else localStorage.removeItem(NAVK)}catch(e){}};
async function navRestaura(el){let g=null;try{g=JSON.parse(localStorage.getItem(NAVK)||"null")}catch(e){}
  if(!g||!g.d||Date.now()-g.t>3*3600e3){try{localStorage.removeItem(NAVK)}catch(e){}return}
  const i=el.querySelector(".rbusca input"),x=el.querySelector(".rbusca-x");if(i)i.value=g.d.nome||"";if(x)x.hidden=false;
  await destPoe(g.d,true);if(g.on&&dRt&&dDest)navInicia()}
function buscaMapa(el){
  const bw=document.createElement("div");bw.className="rbusca";
  bw.innerHTML=`<label class="rbusca-i"><span aria-hidden="true">🔎</span><input type="search" placeholder="Buscar endereço" enterkeyhint="search" autocomplete="off" aria-label="Buscar endereço no mapa"><button type="button" class="rbusca-x" hidden aria-label="Limpar a busca">✕</button></label><div class="rbusca-l" role="listbox" hidden></div>`;
  el.appendChild(bw);if(window.L&&L.DomEvent){L.DomEvent.disableClickPropagation(bw);L.DomEvent.disableScrollPropagation(bw)}
  const inp=bw.querySelector("input"),lst=bw.querySelector(".rbusca-l"),x=bw.querySelector(".rbusca-x");let t=null,seq=0,res=[];
  const fecha=()=>{lst.hidden=true};
  const procura=async()=>{const q=inp.value.trim();x.hidden=!q;if(q.length<3){fecha();return}const n=++seq;
    const qq=/goi[aâ]nia|aparecida|senador|trindade|anápolis|anapolis|\bgo\b/i.test(q)?q:q+", Goiânia, GO";
    lst.hidden=false;lst.innerHTML=`<p class="rbusca-m">Procurando…</p>`;
    let l=[];try{l=window.cxGeo?await cxGeo.busca(qq,5):[]}catch(e){}if(n!==seq)return;
    res=(l||[]).filter(p=>p&&p.lat);
    lst.innerHTML=res.length?res.map((p,i)=>{const a=p.address||{},t1=p.name||[a.road,a.house_number].filter(Boolean).join(", ")||String(p.display_name||"").split(",")[0],
        t2=[a.suburb||a.neighbourhood||a.city_district,a.city].filter(Boolean).join(" · ")||String(p.display_name||"").split(",").slice(1,3).join(",");
        return`<button type="button" role="option" data-i="${i}"><b>${esc(t1)}</b><small>${esc(t2)}</small></button>`}).join("")
      :`<p class="rbusca-m">Nada encontrado. Tente rua e número, ou o nome do lugar.</p>`};
  inp.addEventListener("input",()=>{clearTimeout(t);t=setTimeout(procura,450)});
  inp.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();clearTimeout(t);procura()}});
  x.addEventListener("click",()=>{inp.value="";x.hidden=true;fecha();destLimpa()});
  lst.addEventListener("click",e=>{const b=e.target.closest("[data-i]");if(!b)return;const p=res[+b.dataset.i];if(!p)return;
    const a=p.address||{};inp.value=b.querySelector("b").textContent;fecha();inp.blur();
    destPoe({lat:+p.lat,lng:+p.lon,nome:inp.value,sub:b.querySelector("small").textContent})});
  document.addEventListener("pointerdown",e=>{if(!bw.contains(e.target))fecha()},true);
  setTimeout(()=>navRestaura(el),400);
}
function destLimpa(){if(nav.on)navFim(true);dDest=null;dRt=null;try{localStorage.removeItem(NAVK)}catch(e){}if(dDestMk){dDestMk.remove();dDestMk=null}if(dRota){dRota.remove();dRota=null}if(dDestCard){dDestCard.remove();dDestCard=null}
  if(dRot.el)dRot.el.classList.remove("tem-dest")}
async function destPoe(d,volta){if(!dMapEnt)return;destLimpa();dDest=d;if(!volta)navGuarda(false);else try{localStorage.setItem(NAVK,JSON.stringify({d,on:false,t:Date.now()}))}catch(e){}
  // ponto de chegada: o 📍 com o nome do lugar embaixo (ex.: o nome do açaí)
  const nm=String(d.nome||"").split(",")[0].slice(0,32);
  dDestMk=L.marker([d.lat,d.lng],{icon:L.divIcon({className:"rdest-pin",html:`<div class="rdest-pw"><span class="rdest-ic">📍</span><b class="rdest-nm">🏁 ${esc(nm)}</b></div>`,iconSize:[1,1],iconAnchor:[0,0]}),title:d.nome,zIndexOffset:900}).addTo(dMapEnt);
  const el=dRot.el;el.classList.add("tem-dest");
  const c=document.createElement("div");c.className="rdest";dDestCard=c;el.appendChild(c);if(L.DomEvent){L.DomEvent.disableClickPropagation(c);L.DomEvent.disableScrollPropagation(c)}
  const fora=`<small class="rdest-f">Abrir em: <a href="https://www.google.com/maps/dir/?api=1&destination=${d.lat},${d.lng}&travelmode=driving" target="_blank" rel="noopener">Google Maps</a> · <a href="https://waze.com/ul?ll=${d.lat},${d.lng}&navigate=yes" target="_blank" rel="noopener">Waze</a></small>`;
  const pinta=info=>{c.innerHTML=`<div class="rdest-t"><b>${esc(d.nome)}</b><small>${info}${d.sub?" · "+esc(d.sub):""}</small></div><div class="rdest-a"><button type="button" class="rdest-ir"${dRt?"":" disabled"}>▶ Iniciar rota</button><button type="button" class="rdest-x" aria-label="Tirar o destino">✕</button></div>${fora}`;
    c.querySelector(".rdest-x").addEventListener("click",()=>{const i=el.querySelector(".rbusca input");if(i)i.value="";const xb=el.querySelector(".rbusca-x");if(xb)xb.hidden=true;destLimpa()});
    c.querySelector(".rdest-ir").addEventListener("click",navInicia)};
  pinta("Calculando o caminho…");
  const eu=dEu?{lat:dEu.lat,lng:dEu.lng}:null;
  if(eu)dMapEnt.fitBounds(L.latLngBounds([[eu.lat,eu.lng],[d.lat,d.lng]]).pad(.25),{maxZoom:17});else dMapEnt.setView([d.lat,d.lng],17);
  if(dSeg){dSeg.em=Date.now()}
  if(!eu){pinta("Ligue o GPS pra ver o caminho");return}
  let rt=null;try{rt=window.cxGeo&&cxGeo.rota?await cxGeo.rota(eu,d):null}catch(e){}
  if(dDest!==d)return;
  dRt=rt;if(rt){dRota=L.polyline(rt.linha,{color:"#2f80ed",weight:6,opacity:.9,lineCap:"round",interactive:false}).addTo(dMapEnt);dRota.bringToBack&&dRota.bringToBack();
    const km=rt.m/1000,min=Math.max(1,Math.round(rt.s/60));pinta(`${km<1?Math.round(rt.m)+" m":km.toFixed(1).replace(".",",")+" km"} · ~${min} min`)}
  else{const m=metros(eu.lat,eu.lng,d.lat,d.lng);pinta(`${m<1000?Math.round(m)+" m":(m/1000).toFixed(1).replace(".",",")+" km"} em linha reta`)}
}
/* ---------- navegação dentro do app: segue o caminho, mostra a próxima manobra, fala em voz alta e recalcula se sair da rota ---------- */
const nav={on:false,cum:null,ult:0,fora:0,recalc:0,falou:{},voz:true,top:null,bot:null};
try{nav.voz=localStorage.getItem("cx-nav-voz")!=="0"}catch(e){}
const SETA={dir:"↱",esq:"↰","dir-leve":"↗","esq-leve":"↖",reto:"↑",retorno:"↶",rotatoria:"⟳",chegada:"🏁"};
const dTxt=m=>m<1000?`${Math.max(10,Math.round(m/10)*10)} m`:`${(m/1000).toFixed(1).replace(".",",")} km`;
const dFala=m=>m<1000?`${Math.max(10,Math.round(m/10)*10)} metros`:`${(m/1000).toFixed(1).replace(".",",")} quilômetros`;
function fala(t){if(!nav.voz||!window.speechSynthesis)return;try{const u=new SpeechSynthesisUtterance(t.replace(/\.$/,""));u.lang="pt-BR";u.rate=1.05;speechSynthesis.cancel();speechSynthesis.speak(u)}catch(e){}}
function navPrepara(rt){const l=rt.linha,c=[0];for(let i=1;i<l.length;i++)c.push(c[i-1]+metros(l[i-1][0],l[i-1][1],l[i][0],l[i][1]));nav.cum=c;nav.ult=0;nav.fora=0;nav.falou={}}
// ponto mais perto da rota (projeção no trecho): {s: trecho, ao: metros já andados na rota, d: distância até a rota}
function navProj(eu){const l=dRt.linha,c=nav.cum,ini=Math.max(0,nav.ult-8),fim=Math.min(l.length-2,nav.ult+80);let b={s:ini,ao:c[ini],d:1e9};
  const kx=Math.cos(eu.lat*Math.PI/180)*111320,ky=110540;
  for(let i=ini;i<=fim;i++){const ax=(l[i][1]-eu.lng)*kx,ay=(l[i][0]-eu.lat)*ky,bx=(l[i+1][1]-eu.lng)*kx,by=(l[i+1][0]-eu.lat)*ky,dx=bx-ax,dy=by-ay,L2=dx*dx+dy*dy;
    const t=L2?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/L2)):0,px=ax+t*dx,py=ay+t*dy,d=Math.hypot(px,py);
    if(d<b.d)b={s:i,ao:c[i]+t*(c[i+1]-c[i]),d,pt:[l[i][0]+t*(l[i+1][0]-l[i][0]),l[i][1]+t*(l[i+1][1]-l[i][1])]}}
  return b}
function navInicia(){if(!dRt||!dEu||!dMapEnt||nav.on)return;const el=dRot.el,w=$("co-dmap-w");navPrepara(dRt);nav.on=true;navGuarda(true);
  if(w&&!w.classList.contains("cheio")){const fb=el.querySelector(".rfull");if(fb)fb.click()}
  el.classList.add("navegando");if(!dRot.on)rotLiga(true);if(dSeg)dSeg.em=0;dMapEnt.setZoom(17);
  nav.top=document.createElement("div");nav.top.className="rnav-top";nav.top.setAttribute("role","status");nav.top.setAttribute("aria-live","polite");
  nav.bot=document.createElement("div");nav.bot.className="rnav-bot";el.appendChild(nav.top);el.appendChild(nav.bot);
  [nav.top,nav.bot].forEach(x=>{if(L.DomEvent){L.DomEvent.disableClickPropagation(x);L.DomEvent.disableScrollPropagation(x)}});
  nav.bot.addEventListener("click",e=>{if(e.target.closest(".rnav-fim"))navFim();
    else if(e.target.closest(".rnav-voz")){nav.voz=!nav.voz;try{localStorage.setItem("cx-nav-voz",nav.voz?"1":"0")}catch(x){}if(!nav.voz&&window.speechSynthesis)speechSynthesis.cancel();navTick(dEu,true)}});
  const p1=(dRt.passos||[]).find(p=>p.i>0);fala(p1?`Rota iniciada. ${p1.txt}`:"Rota iniciada. Siga em frente");nav.falou[p1?p1.i+"l":"x"]=1;
  navTick(dEu,true)}
function navFim(silencioso){nav.on=false;if(dDest)navGuarda(false);const el=dRot.el;if(el)el.classList.remove("navegando");if(nav.top){nav.top.remove();nav.top=null}if(nav.bot){nav.bot.remove();nav.bot=null}
  if(window.speechSynthesis)speechSynthesis.cancel();if(!silencioso&&dDest&&dDestMk)destPoe(dDest)}
async function navRecalc(eu){if(Date.now()-nav.recalc<12000||!dDest)return;nav.recalc=Date.now();fala("Recalculando a rota");
  let rt=null;try{rt=await cxGeo.rota({lat:eu.lat,lng:eu.lng},dDest)}catch(e){}if(!rt||!nav.on)return;
  dRt=rt;navPrepara(rt);if(dRota)dRota.setLatLngs(rt.linha);else dRota=L.polyline(rt.linha,{color:"#2f80ed",weight:6,opacity:.9,lineCap:"round",interactive:false}).addTo(dMapEnt)}
function navTick(eu,forca){if(!nav.on||!dRt||!eu||!nav.top)return;
  const b=navProj(eu),total=nav.cum[nav.cum.length-1],resta=Math.max(0,total-b.ao);nav.ult=b.s;
  if(b.d>55&&(eu.prec||99)<45){if(++nav.fora>=3){nav.fora=0;navRecalc(eu)}}else nav.fora=0;
  if(dRota&&b.pt)dRota.setLatLngs([b.pt,...dRt.linha.slice(b.s+1)]);
  if(resta<35){nav.top.innerHTML=`<span class="rnav-s">🏁</span><div><b>Você chegou</b><small>${esc(dDest?dDest.nome:"")}</small></div>`;
    nav.bot.innerHTML=`<div class="rnav-i"><b>Chegou</b><small>🏁 ${esc(dDest?String(dDest.nome||"").split(",")[0]:"")}</small></div><button type="button" class="rnav-fim">Encerrar</button>`;
    if(!nav.falou.fim){nav.falou.fim=1;fala("Você chegou ao destino");setTimeout(()=>{if(nav.on)navFim(true);destLimpa()},6000)}return}
  const px=(dRt.passos||[]).find(p=>p.i>b.s&&p.tipo!=="chegada")||{i:dRt.linha.length-1,txt:"Chegada ao destino",tipo:"chegada"};
  const ate=Math.max(0,nav.cum[Math.min(px.i,nav.cum.length-1)]-b.ao);
  nav.top.innerHTML=`<span class="rnav-s">${SETA[px.tipo]||"↑"}</span><div><b>${dTxt(ate)}</b><small>${esc(px.txt)}</small></div>`;
  const seg=dRt.s*(resta/(dRt.m||1)),min=Math.max(1,Math.round(seg/60)),cheg=new Date(Date.now()+seg*1000);
  nav.bot.innerHTML=`<div class="rnav-i"><b>${min} min</b><small>${dTxt(resta)} · chegada ${String(cheg.getHours()).padStart(2,"0")}:${String(cheg.getMinutes()).padStart(2,"0")}</small>${dDest?`<small class="rnav-dst">🏁 ${esc(String(dDest.nome||"").split(",")[0])}</small>`:""}</div>
    <button type="button" class="rnav-voz" aria-label="${nav.voz?"Desligar a voz":"Ligar a voz"}">${nav.voz?"🔊":"🔇"}</button><button type="button" class="rnav-fim">Encerrar</button>`;
  // voz: avisa a uns 250 m e de novo na hora da manobra
  if(px.tipo!=="chegada"){if(ate<=260&&ate>60&&!nav.falou[px.i+"l"]){nav.falou[px.i+"l"]=1;fala(`Em ${dFala(ate)}, ${px.txt.charAt(0).toLowerCase()+px.txt.slice(1)}`)}
    if(ate<=45&&!nav.falou[px.i+"p"]){nav.falou[px.i+"p"]=1;nav.falou[px.i+"l"]=1;fala(px.txt)}}}
/* ---------- girar o mapa com a direção (modo navegação): andando, vale a direção do GPS; parado, a bússola ---------- */
const dRot={on:false,bus:false,ang:0,inn:null,el:null,btn:null,ev:null,hd:null,gpsEm:0,ult:null};
const rumo=(a,b,c,d)=>{const r=Math.PI/180,y=Math.sin((d-b)*r)*Math.cos(c*r),x=Math.cos(a*r)*Math.sin(c*r)-Math.sin(a*r)*Math.cos(c*r)*Math.cos((d-b)*r);return(Math.atan2(y,x)/r+360)%360};
function dirGps(p,eu){const c=p.coords,r=dRot;let h=null;
  if(c.heading!=null&&!isNaN(c.heading)&&(c.speed||0)>1.4)h=c.heading;
  else if(r.ult&&metros(r.ult.lat,r.ult.lng,eu.lat,eu.lng)>=12&&(c.accuracy||99)<30)h=rumo(r.ult.lat,r.ult.lng,eu.lat,eu.lng);
  if(!r.ult||metros(r.ult.lat,r.ult.lng,eu.lat,eu.lng)>=12)r.ult={lat:eu.lat,lng:eu.lng};
  if(h==null)return;r.gpsEm=Date.now();dirAplica(h)}
function dirAplica(h){const r=dRot;r.hd=h;if(dMarkEnt){const e=dMarkEnt.getElement();if(e){e.style.setProperty("--hd",h+"deg");e.classList.add("tem-dir")}}
  if(r.on)rotPara(h)}
// mostra o motoqueiro mais pra baixo da tela no modo navegação, pra ver mais da rua à frente
function navVer(ll,z){const m=dMapEnt;if(!m)return;
  if(!dRot.on||dRot.hd==null||!dRot.el){m.setView(ll,z,{animate:true});return}
  const b=(-dRot.ang)*Math.PI/180,off=dRot.el.clientHeight*0.22,pt=m.project(ll,z);
  m.setView(m.unproject(L.point(pt.x+Math.sin(b)*off,pt.y-Math.cos(b)*off),z),z,{animate:true})}
function rotTam(){const r=dRot,el=r.el,inn=r.inn;if(!el||!inn)return;const w=el.clientWidth,h=el.clientHeight,d=Math.ceil(Math.hypot(w,h))+4;
  inn.style.width=inn.style.height=d+"px";inn.style.left=Math.round((w-d)/2)+"px";inn.style.top=Math.round((h-d)/2)+"px"}
function rotBotao(){const b=dRot.btn;if(!b)return;b.classList.toggle("on",dRot.on);const t=dRot.on?"Girando com a direção. Toque pra deixar o norte pra cima":"Norte pra cima. Toque pra girar com a direção";b.setAttribute("aria-label",t);b.title=t;agulha()}
function agulha(){const g=dRot.btn&&dRot.btn.querySelector(".agulha");if(g)g.style.transform=`rotate(${dRot.ang}deg)`}
function rotPara(h){if(h==null||isNaN(h))return;const r=dRot;let alvo=-h;let d=((alvo-r.ang)%360+540)%360-180;if(Math.abs(d)<4)return;r.ang+=d;
  if(r.inn){r.inn.style.transform=`rotate(${r.ang}deg)`;r.inn.style.setProperty("--mrot",`${-r.ang}deg`)}agulha()}
function rotOri(e){if(Date.now()-dRot.gpsEm<6000)return; // andando: o GPS manda
  let h=null;if(e.webkitCompassHeading!=null)h=e.webkitCompassHeading;else if(e.absolute&&e.alpha!=null)h=360-e.alpha;if(h==null)return;
  const so=(screen.orientation&&screen.orientation.angle)||window.orientation||0;h=(h+so+360)%360;
  // a bússola do celular treme muito: faz a média e só gira o mapa quando muda de verdade (8°), no máximo 3x por segundo
  const r=dRot,rd=h*Math.PI/180;if(r.bx==null){r.bx=Math.cos(rd);r.by=Math.sin(rd)}else{r.bx+=(Math.cos(rd)-r.bx)*.12;r.by+=(Math.sin(rd)-r.by)*.12}
  const m=(Math.atan2(r.by,r.bx)*180/Math.PI+360)%360,ag=Date.now();if(ag-(r.busEm||0)<330)return;
  if(r.hd!=null&&Math.abs(((m-r.hd)%360+540)%360-180)<8)return;r.busEm=ag;r.bus=true;dirAplica(m)}
async function rotLiga(on,auto){const r=dRot;
  if(on){try{if(!auto&&typeof DeviceOrientationEvent!=="undefined"&&typeof DeviceOrientationEvent.requestPermission==="function"){const ok=await DeviceOrientationEvent.requestPermission();if(ok!=="granted")toast("Sem a bússola: o mapa gira pelo GPS quando você estiver andando")}}catch(e){}
    r.on=true;r.ev="ondeviceorientationabsolute" in window?"deviceorientationabsolute":"deviceorientation";addEventListener(r.ev,rotOri);
    if(!auto)toast("Mapa girando com a sua direção 🧭")}
  else{r.on=false;r.bus=false;if(r.ev)removeEventListener(r.ev,rotOri);r.ang=0;if(r.inn){r.inn.style.transform="rotate(0deg)";r.inn.style.setProperty("--mrot","0deg")}}
  try{localStorage.setItem("cx-mapa-gira2",r.on?"1":"0")}catch(e){}rotBotao();
  if(r.hd!=null&&r.on)rotPara(r.hd);if(dEu&&dMapEnt&&(!dSeg||dSeg.livre()))navVer(L.latLng(dEu.lat,dEu.lng),dMapEnt.getZoom())}
function dispDesligar(){const w=$("co-dmap-w");if(w&&w.classList.contains("cheio")){w.classList.remove("cheio");document.body.style.overflow="";const b=w.querySelector(".rfull");if(b){b.innerHTML=SVG_CHEIA;b.setAttribute("aria-label","Tela cheia")}}if(dWatch!=null)navigator.geolocation.clearWatch(dWatch);dWatch=null;dEu=null;dEnviado=null;dCentrou=false}
// disponível: o Pix de saque desce pra baixo do mapa (o mapa fica grande lá em cima); indisponível: volta pro card de ganhos
function pixLugar(disp){const px=$("gn-pix"),lug=$("co-pixlug"),gc=$("gn-card");if(!px||!lug||!gc)return;
  if(disp){if(px.parentElement!==lug)lug.appendChild(px)}else if(px.parentElement!==gc)gc.appendChild(px)}
function pintarDisp(){
  if(typeof meuDisp!=="function")return;
  // entregador: ele mesmo no mapa, ponto exato (só no celular dele)
  const md=meuDisp(),w=$("co-dmap-w"),el=$("co-dmap"),tx=$("co-dtxt");
  pixLugar(!!(md&&perfil.tipo==="entregador"&&!perfil.bloqueado));
  if(md&&perfil.tipo==="entregador"&&!perfil.bloqueado){
    dispLigar();w.hidden=false;
    if(dNegado){el.hidden=true;tx.textContent="Libere a localização do navegador pra aparecer no mapa.";}
    else if(!dEu){el.hidden=true;tx.textContent="Procurando seu GPS…";}
    else if(!window.L){leaflet().then(pintarDisp).catch(()=>{tx.textContent="Não deu pra carregar o mapa. Verifique a internet."});}
    else{el.hidden=false;const ll=[dEu.lat,dEu.lng],ic=icV(md.veiculo);
      if(!el.offsetWidth)return; // tela não visível ainda
      if(!dMapEnt){const inn=document.createElement("div");inn.className="dmap-rot";el.appendChild(inn);dRot.inn=inn;dRot.el=el;rotTam();
        dMapEnt=novoMapa(inn,ll,16);dSeg=seguidor(el,()=>{if(dEu&&dMapEnt)navVer(L.latLng(dEu.lat,dEu.lng),Math.max(dMapEnt.getZoom(),15))},"◎ Centralizar em mim");dSeg.el=el;
        const fb=document.createElement("button");fb.type="button";fb.className="rbtn rfull";fb.innerHTML=SVG_CHEIA;fb.setAttribute("aria-label","Tela cheia");el.appendChild(fb);
        if(L.DomEvent){L.DomEvent.disableClickPropagation(fb);L.DomEvent.disableScrollPropagation(fb)}
        fb.addEventListener("click",()=>{const on=w.classList.toggle("cheio");fb.innerHTML=on?SVG_X:SVG_CHEIA;fb.setAttribute("aria-label",on?"Fechar tela cheia":"Tela cheia");document.body.style.overflow=on?"hidden":"";
          setTimeout(()=>{rotTam();dMapEnt.invalidateSize();if(dEu&&(!dSeg||dSeg.livre()))navVer(L.latLng(dEu.lat,dEu.lng),dMapEnt.getZoom())},60)});
        // 🧭 girar o mapa com a direção (como o Waze)
        const rb=document.createElement("button");rb.type="button";rb.className="rbtn rgira";rb.innerHTML=SVG_BUS;el.appendChild(rb);dRot.btn=rb;
        if(L.DomEvent){L.DomEvent.disableClickPropagation(rb);L.DomEvent.disableScrollPropagation(rb)}
        rb.addEventListener("click",()=>rotLiga(!dRot.on));rotBotao();
        buscaMapa(el);
        let pref=true;try{pref=localStorage.getItem("cx-mapa-gira2")!=="0"}catch(e){}if(pref)rotLiga(true,true)}else{rotTam();dMapEnt.invalidateSize()}
      if(dMarkEnt&&dMarkVei!==ic){dMarkEnt.remove();dMarkEnt=null}
      if(!dMarkEnt){dMarkEnt=L.marker(ll,{icon:L.divIcon({className:"rpin mot on",html:`<i class="rseta" aria-hidden="true"></i><span>${ic}</span>`,iconSize:[26,26],iconAnchor:[13,13]}),title:"Você",zIndexOffset:1000}).addTo(dMapEnt);dMarkVei=ic;
        const me=dMarkEnt.getElement();if(me)me.classList.add("suave");
        if(dRot.hd!=null)dirAplica(dRot.hd)}else dMarkEnt.setLatLng(ll);
      // círculo da precisão do GPS (azul clarinho), como nos apps de navegação
      if(dEu.prec&&dEu.prec<150){if(!dPrec)dPrec=L.circle(ll,{radius:dEu.prec,stroke:false,fillColor:"#3b82f6",fillOpacity:.13,interactive:false}).addTo(dMapEnt);else{dPrec.setLatLng(ll);dPrec.setRadius(dEu.prec)}}
      else if(dPrec){dPrec.remove();dPrec=null}
      if(!dSeg||dSeg.livre()){dAuto=true;navVer(L.latLng(ll),dCentrou?dMapEnt.getZoom():16);dAuto=false;dCentrou=true}
      endAtualiza(el,dEu);
      tx.textContent=`Quem pede vê só uma posição aproximada, de uns 400 m${dEu.prec?` · precisão do GPS ~${dEu.prec} m`:""}.`}
  }else{w.hidden=true;if(dWatch!=null)dispDesligar();}
  // cliente: entregadores disponíveis por perto (posição aproximada)
  const cw=$("pd-dmap-w"),on=(disp||[]).filter(d=>fresco(d)&&d.lat!=null&&d.lng!=null&&d.user_id!==uid&&(pfTipo==="frete")===FRETE_VEIC.includes(d.veiculo));
  if(!on.length){cw.hidden=true;return}
  if(!window.L){leaflet().then(pintarDisp).catch(()=>{cw.hidden=true});return}
  cw.hidden=false;
  if(!$("pd-dmap").offsetWidth)return;
  if(!dMapCli)dMapCli=novoMapa($("pd-dmap"),GYN,13);else dMapCli.invalidateSize();
  const k=on.map(d=>d.user_id+d.veiculo+d.lat+","+d.lng).join("|");
  if(k!==dKey){dKey=k;dMarksCli.forEach(m=>m.remove());
    dMarksCli=on.map(d=>L.marker([d.lat,d.lng],{icon:pino(icV(d.veiculo),"mot on"),title:d.nome||"Entregador"}).addTo(dMapCli));
    if(on.length===1)dMapCli.setView([on[0].lat,on[0].lng],14);else dMapCli.fitBounds(on.map(d=>[d.lat,d.lng]),{padding:[30,30],maxZoom:15})}
  $("pd-dtxt").textContent=`${on.length} ${pfTipo==="frete"?"freteiro"+(on.length>1?"s":""):"entregador"+(on.length>1?"es":"")} no mapa agora. A posição é aproximada (uns 400 m) pra proteger quem trabalha.`;
}
if(typeof go==="function"){const g1=go;go=function(v){g1(v);if(v==="pedir"||v==="corridas"||v==="resumo")setTimeout(pintarDisp,30)}}

window.cxMapa={leaflet,novoMapa,pino,metros,kmTxt};
if(typeof corrRender==="function"){const _render=corrRender;corrRender=function(){_render();pintar();pintarDisp()}}
if(typeof corrLoad==="function"){const _load=corrLoad;corrLoad=async function(){await _load();carregou=true;
  if(gpsOn&&ativasEnt().length)ligar();else if(gpsOn&&!ativasEnt().length)desligar();
  posSub();posLoad()}}
setInterval(()=>{if(document.querySelector(".gps[data-gps]"))pintar()},15000);
if(uid&&typeof minhas!=="undefined"&&minhas.length){carregou=true;posSub();posLoad();pintar()}
if(uid)pintarDisp();
})();
