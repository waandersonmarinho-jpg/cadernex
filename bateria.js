/* Cadernex — bateria do motoqueiro: precisa de 15% ou mais (ou estar no carregador) pra ficar disponível.
   Usa a bateria do celular quando o navegador informa (Chrome no Android). Se não informar, não bloqueia. */
(()=>{
const MIN=0.15;let bat=null;
const pct=()=>Math.round(bat.level*100);
const baixa=()=>bat&&!bat.charging&&bat.level<MIN;
function aviso(){const box=document.getElementById("co-on"),f=document.getElementById("fDisp");if(!box||!f)return;
  let a=document.getElementById("bat-aviso");
  if(!a){a=document.createElement("p");a.id="bat-aviso";a.className="bat-aviso";a.setAttribute("role","alert");
    const card=document.getElementById("co-dispbox");if(!card)return;card.prepend(a)}
  if(!baixa()){a.hidden=true;return}
  const on=!box.hidden;
  a.textContent=on?`🔋 Bateria em ${pct()}%. Ligue o carregador: se o celular desligar, você some do mapa e pode perder corridas.`
                  :`🔋 Bateria em ${pct()}%. Pra ficar disponível, a bateria precisa estar em 15% ou mais, ou o celular no carregador.`;
  a.hidden=false}
if(navigator.getBattery)navigator.getBattery().then(b=>{bat=b;aviso();
  ["levelchange","chargingchange"].forEach(ev=>b.addEventListener(ev,()=>{const antes=document.getElementById("bat-aviso");const era=antes&&!antes.hidden;aviso();
    const on=document.getElementById("co-on");if(!era&&baixa()&&on&&!on.hidden&&typeof toast==="function")toast(`Bateria em ${pct()}%: ligue o carregador`)}))}).catch(()=>{});
// muda o texto do aviso quando fica disponível ou sai
const box=document.getElementById("co-on");if(box)new MutationObserver(aviso).observe(box,{attributes:true,attributeFilter:["hidden"]});
document.addEventListener("submit",e=>{
  if(e.target.id!=="fDisp"||!baixa())return;
  e.preventDefault();e.stopImmediatePropagation();aviso();
  const a=document.getElementById("bat-aviso");if(a)a.scrollIntoView({behavior:"smooth",block:"center"});
  if(typeof toast==="function")toast(`Bateria em ${pct()}%: carregue até 15% pra ficar disponível`);
},true);
})();
