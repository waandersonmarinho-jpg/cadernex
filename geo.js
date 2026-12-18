/* Cadernex — mapa: busca de endereço e distância de rota.
   Usa o Geoapify (chave em config.js). Se ele falhar ou não achar, cai no OpenStreetMap
   (Nominatim / OSRM), como era antes. Devolve no mesmo formato do Nominatim pra o resto do app não mudar. */
(function(){
  const KEY=(window.CORRE_CONFIG||{}).GEOAPIFY_KEY||"";
  const prazo=(u,ms=8000)=>{const ac=new AbortController(),t=setTimeout(()=>ac.abort(),ms);
    return fetch(u,{signal:ac.signal,headers:{"Accept-Language":"pt-BR"}}).finally(()=>clearTimeout(t))};
  const CLASSE={building:"building",amenity:"amenity",street:"highway"};
  // resultado do Geoapify → formato do Nominatim (lat, lon, address, class, boundingbox)
  const comoNomi=r=>{const b=r.bbox;return{
    lat:String(r.lat),lon:String(r.lon),display_name:r.formatted||"",name:r.name||r.address_line1||"",
    class:CLASSE[r.result_type]||"place",type:r.result_type||"",
    address:{road:r.street,suburb:r.suburb,neighbourhood:r.neighbourhood||r.district,city_district:r.district,
      quarter:r.quarter,residential:r.residential,city:r.city,state:r.state,postcode:r.postcode},
    ...(b&&b.lat1!=null?{boundingbox:[String(Math.min(b.lat1,b.lat2)),String(Math.max(b.lat1,b.lat2)),String(Math.min(b.lon1,b.lon2)),String(Math.max(b.lon1,b.lon2))]}:{})}};

  async function geoapify(q,limit){
    const u=`https://api.geoapify.com/v1/geocode/search?format=json&lang=pt&filter=countrycode:br&limit=${limit}&text=${encodeURIComponent(q)}&apiKey=${KEY}`;
    const r=await prazo(u);if(!r.ok)throw new Error("geoapify "+r.status);
    return ((await r.json()).results||[]).map(comoNomi);
  }
  async function nominatim(q,limit){
    const r=await prazo(`https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=${limit}&countrycodes=br&q=${encodeURIComponent(q)}`);
    return await r.json();
  }
  // lista de lugares (formato Nominatim). precisaCaixa: só serve resultado com boundingbox (caixa da cidade)
  async function busca(q,limit=5,precisaCaixa=false){
    if(KEY){try{const l=await geoapify(q,limit);if(l.length&&(!precisaCaixa||l.some(x=>x.boundingbox)))return l}catch(e){}}
    return nominatim(q,limit);
  }
  // primeiro ponto achado: {lat,lng} ou null
  async function ponto(q){try{const d=await busca(q,1);return d&&d[0]?{lat:+d[0].lat,lng:+d[0].lon}:null}catch(e){return null}}
  // distância de carro em metros, ou null
  async function rotaMetros(a,b){
    if(KEY){try{const r=await prazo(`https://api.geoapify.com/v1/routing?mode=drive&waypoints=${a.lat},${a.lng}|${b.lat},${b.lng}&apiKey=${KEY}`);
      if(r.ok){const d=await r.json(),m=d.features&&d.features[0]&&d.features[0].properties.distance;if(m>0)return m}}catch(e){}}
    try{const r=await prazo(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`);
      const d=await r.json();if(d.routes&&d.routes[0])return d.routes[0].distance}catch(e){}
    return null;
  }
  // endereço de um ponto (rua, número, bairro), ou null
  async function endereco(lat,lng){
    const fmt=(rua,num,bairro,cidade)=>({rua:rua||"",num:num||"",bairro:bairro||"",cidade:cidade||""});
    if(KEY){try{const r=await prazo(`https://api.geoapify.com/v1/geocode/reverse?lat=${lat}&lon=${lng}&format=json&lang=pt&apiKey=${KEY}`);
      if(r.ok){const x=((await r.json()).results||[])[0];if(x&&(x.street||x.suburb))return fmt(x.street,x.housenumber,x.suburb||x.district||x.neighbourhood,x.city)}}catch(e){}}
    try{const r=await prazo(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&addressdetails=1&lat=${lat}&lon=${lng}`);
      const a=(await r.json()).address||{};if(a.road||a.suburb)return fmt(a.road,a.house_number,a.suburb||a.neighbourhood||a.city_district,a.city||a.town)}catch(e){}
    return null;
  }
  // rota de carro/moto com o desenho do caminho e as manobras:
  // {m: metros, s: segundos, linha: [[lat,lng],...], passos: [{i: índice na linha, m: metros do trecho, txt, tipo}]} ou null
  const OSRM_TXT=(st)=>{const mv=st.maneuver||{},md=mv.modifier||"",rua=st.name?` na ${st.name}`:"";
    const lado={right:"à direita","sharp right":"à direita","slight right":"levemente à direita",left:"à esquerda","sharp left":"à esquerda","slight left":"levemente à esquerda",uturn:"o retorno",straight:"em frente"}[md]||"";
    switch(mv.type){case"depart":return`Siga${rua||" em frente"}`;case"arrive":return"Você chegou ao destino";
      case"roundabout":case"rotary":return`Na rotatória, pegue a ${mv.exit||1}ª saída${rua}`;
      case"continue":case"new name":return`Continue${md&&md!=="straight"?" "+lado:" em frente"}${rua}`;
      case"merge":return`Entre${rua||" na via"}`;case"fork":return`Na bifurcação, mantenha-se ${lado}${rua}`;
      case"end of road":case"turn":default:return md==="uturn"?`Faça o retorno${rua}`:lado?`Vire ${lado}${rua}`:`Siga${rua}`}};
  // o serviço de rotas escreve em português de Portugal: troca pro jeito daqui
  const br=t=>t.replace(/rotundas?/gi,m=>/s$/i.test(m)?"rotatórias":"rotatória").replace(/saia na saída (\d+)\s*[ºª°]?/gi,"pegue a $1ª saída").replace(/\bsaída (\d+)\s*[ºª°]/gi,"$1ª saída")
    .replace(/\bem direcção\b/gi,"em direção").replace(/\bauto-?estrada\b/gi,"rodovia");
  const tipoDe=t=>/retorno|uturn/i.test(t)?"retorno":/rotat[oó]ria/i.test(t)?"rotatoria":/chegou|destino/i.test(t)?"chegada":/levemente à direita|mantenha-se à direita/i.test(t)?"dir-leve":/levemente à esquerda|mantenha-se à esquerda/i.test(t)?"esq-leve":/direita/i.test(t)?"dir":/esquerda/i.test(t)?"esq":"reto";
  async function rota(a,b){
    if(KEY){try{const r=await prazo(`https://api.geoapify.com/v1/routing?mode=drive&lang=pt&details=instruction_details&waypoints=${a.lat},${a.lng}|${b.lat},${b.lng}&apiKey=${KEY}`);
      if(r.ok){const f=((await r.json()).features||[])[0];if(f&&f.properties.distance>0){const g=f.geometry,ls=g.type==="MultiLineString"?g.coordinates[0]:g.coordinates;
        const leg=(f.properties.legs||[])[0]||{},passos=(leg.steps||[]).map(x=>{const t=br((x.instruction&&x.instruction.text)||"");return{i:x.from_index||0,m:x.distance||0,txt:t,tipo:tipoDe(t)}});
        return{m:f.properties.distance,s:f.properties.time,linha:ls.map(c=>[c[1],c[0]]),passos}}}}catch(e){}}
    try{const r=await prazo(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson&steps=true`);
      const d=await r.json(),x=d.routes&&d.routes[0];if(x){const linha=x.geometry.coordinates.map(c=>[c[1],c[0]]);
        const perto=(lat,lng)=>{let k=0,mb=1e18;linha.forEach((p,i)=>{const dd=(p[0]-lat)**2+(p[1]-lng)**2;if(dd<mb){mb=dd;k=i}});return k};
        const passos=((x.legs[0]||{}).steps||[]).map(st=>{const t=OSRM_TXT(st),loc=st.maneuver.location;return{i:perto(loc[1],loc[0]),m:st.distance,txt:t,tipo:tipoDe(t)}});
        return{m:x.distance,s:x.duration,linha,passos}}}catch(e){}
    return null;
  }
  window.cxGeo={busca,ponto,rotaMetros,endereco,rota};
})();
