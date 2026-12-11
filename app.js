/* SMART SHOPPER AI 3.0 */

const $ = id => document.getElementById(id);

const categories = ["Tutti","Tecnologia","Casa","Bellezza","Cucina"];

const icons = {
  Cucina:"🥣",
  Bellezza:"✨",
  Tecnologia:"💻",
  Casa:"🏠"
};

let products = [];
let category = "Tutti";
let favorites = JSON.parse(localStorage.getItem("ssa-favs") || "[]");
let comparison = JSON.parse(localStorage.getItem("ssa-compare") || "[]");
let retailerLinks = [];
let loading = false;

const market = () => $("market")?.value || "ch";

const currencyCode = () =>
  market() === "it" ? "EUR" : "CHF";

const money = (value,currency="CHF") =>
  new Intl.NumberFormat(
    currency==="CHF" ? "de-CH" : "it-IT",
    {style:"currency",currency}
  ).format(Number(value)||0);

function escapeHtml(value) {
  return String(value??"").replace(/[&<>"']/g,ch=>({
    "&":"&amp;",
    "<":"&lt;",
    ">":"&gt;",
    '"':"&quot;",
    "'":"&#39;"
  })[ch]);
}

function normalizeProduct(p) {
  return {
    id:Number(p.id),
    n:p.name||"Prodotto",
    c:p.category||"Altro",
    e:icons[p.category]||"🛍️",
    d:p.description||"",
    price:Number(p.price),
    currency:p.currency||"CHF",
    url:p.product_url||"",
    retailer:p.retailer||"Catalogo",
    source:p.source||"unknown"
  };
}

/* MERCATI */

function addGermanyOptions() {
  ["market","shop-market","pref-market"].forEach(id=>{
    const select=$(id);
    if(!select) return;

    if(![...select.options].some(o=>o.value==="de")){
      const option=document.createElement("option");
      option.value="de";
      option.textContent="🇩🇪 Germania";
      select.appendChild(option);
    }
  });
}

/* PRODOTTI */

function productCard(p) {
  const demo=["sample","demo"].includes(p.source);

  return `
  <article class="card">
    <div class="photo">${p.e}</div>
    <div class="body">

      <div class="tiny">
        ${escapeHtml(p.c)} · ${escapeHtml(p.retailer)}
      </div>

      <b>${escapeHtml(p.n)}</b>

      <p class="tiny">${escapeHtml(p.d)}</p>

      <div class="price">
        ${money(p.price,p.currency)}
      </div>

      <div class="tiny">
        ${demo?"Prezzo dimostrativo — non live":"Dato importato — verifica nel negozio"}
      </div>

      <div class="row" style="margin-top:8px;flex-wrap:wrap">

        <button class="action" data-detail="${p.id}">
          Dettagli
        </button>

        <button class="action" data-compare="${p.id}">
          ${comparison.includes(p.id)?"✓ Confronto":"⇄ Confronta"}
        </button>

        <button class="heart" data-fav="${p.id}">
          ${favorites.includes(p.id)?"♥":"♡"}
        </button>

      </div>
    </div>
  </article>`;
}

async function loadProducts() {

  if(loading) return;

  loading=true;

  $("count").textContent="Ricerca in corso...";
  $("products").innerHTML=
    '<div class="notice">Sto cercando...</div>';

  const q=$("query").value.trim();
  const budget=$("budget").value.trim();

  const params=new URLSearchParams({
    currency:currencyCode()
  });

  if(q) params.set("q",q);

  if(category!=="Tutti"){
    params.set("category",category);
  }

  if(budget && Number(budget)>0){
    params.set("max_price",budget);
  }

  try {

    const response=await fetch(
      `/api/products?${params}`
    );

    const data=await response.json();

    if(!response.ok){
      throw new Error(data.error||"Errore ricerca");
    }

    products=(data.products||[]).map(normalizeProduct);

    renderProducts(data.disclaimer);

    renderFavorites();
    renderCompare();

    if(q){
      await loadRetailerSearches(q,market());
    }

  } catch(error){

    $("products").innerHTML=
      `<div class="notice">${escapeHtml(error.message)}</div>`;

  } finally {
    loading=false;
  }
}

/* RICERCA NEI NEGOZI */

async function loadRetailerSearches(q,selectedMarket) {

  try {

    const response=await fetch(
      `/api/search?q=${encodeURIComponent(q)}&market=${encodeURIComponent(selectedMarket)}`
    );

    const data=await response.json();

    if(!response.ok){
      throw new Error(data.error||"Errore negozi");
    }

    retailerLinks=data.retailer_searches||[];

    renderShops();

    if($("count") && data.live_prices===false){
      $("count").textContent +=
        " · Prezzi esterni non ancora disponibili in tempo reale.";
    }

  } catch(error){
    console.error(error);
  }
}

function renderShops() {

  const target=$("shop-links");
  if(!target) return;

  const selected=$("shop-market")?.value||market();

  const list=retailerLinks.filter(s=>
    s.country===selected.toUpperCase() ||
    s.country==="INT"
  );

  target.innerHTML=list.map(s=>`
    <a class="shop"
       href="${escapeHtml(s.url)}"
       target="_blank"
       rel="noopener noreferrer">

       <b>${escapeHtml(s.name)} ↗</b>

       <span class="tiny" style="color:white">
         ${escapeHtml(s.note||"Apri negozio")}
       </span>

    </a>
  `).join("") ||
  '<div class="notice">Cerca un prodotto per visualizzare i negozi.</div>';
}

/* VISUALIZZAZIONE */

function renderProducts(disclaimer="") {

  let list=[...products];

  if($("sort").value==="price"){
    list.sort((a,b)=>a.price-b.price);
  }

  $("products").innerHTML=
    list.map(productCard).join("") ||
    '<div class="notice">Nessun prodotto trovato.</div>';

  $("count").textContent=
    `${list.length} prodotti nel catalogo. ${disclaimer||""}`;
}

/* PREFERITI */

function renderFavorites() {

  const list=products.filter(p=>
    favorites.includes(p.id)
  );

  $("saved-products").innerHTML=
    list.map(productCard).join("");

  $("saved-empty").hidden=list.length>0;
}

/* CONFRONTO */

function renderCompare() {

  const list=products.filter(p=>
    comparison.includes(p.id)
  );

  $("compare-list").innerHTML=list.map(p=>`
    <div class="panel">
      <div class="row">

        <span style="font-size:28px">${p.e}</span>

        <div style="flex:1">
          <b>${escapeHtml(p.n)}</b>
          <div class="price">${money(p.price,p.currency)}</div>
          <div class="tiny">${escapeHtml(p.retailer)}</div>
        </div>

        <button data-remove-compare="${p.id}">
          Rimuovi
        </button>

      </div>
    </div>
  `).join("");

  $("compare-empty").hidden=list.length>0;
}

/* DETTAGLI */

function renderDetail(id) {

  const p=products.find(x=>x.id===id);
  if(!p) return;

  $("modal-title").textContent=p.n;

  $("modal-content").innerHTML=`

    <div style="font-size:48px;text-align:center;padding:18px">
      ${p.e}
    </div>

    <p>${escapeHtml(p.d)}</p>

    <div class="price">
      ${money(p.price,p.currency)}
    </div>

    <p class="muted">
      Verifica sempre il prezzo direttamente nel negozio.
    </p>

    ${p.url?
      `<p><a href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer">Apri negozio ↗</a></p>`
      :""}

    <button class="primary" id="modal-compare">
      Aggiungi al confronto
    </button>
  `;

  $("modal").classList.add("open");

  $("modal-compare").onclick=()=>{

    if(!comparison.includes(id)){
      comparison.push(id);
    }

    localStorage.setItem(
      "ssa-compare",
      JSON.stringify(comparison)
    );

    renderCompare();
    renderProducts();

    $("modal").classList.remove("open");
  };
}

/* ASSISTENTE AI */

async function askAssistant() {

  const prompt=$("assistant-query").value.trim();

  if(!prompt){
    $("assistant-answer").textContent=
      "Scrivi cosa vuoi acquistare.";
    return;
  }

  $("assistant-answer").textContent=
    "✦ Smart Shopper AI sta elaborando...";

  try {

    const response=await fetch("/api/assistant",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({prompt})
    });

    const data=await response.json();

    if(!response.ok){
      throw new Error(data.error||"Errore AI");
    }

    $("assistant-answer").textContent=data.answer;

  } catch(error){

    $("assistant-answer").textContent=
      "Assistente non disponibile: "+error.message;
  }
}

/* INIZIALIZZAZIONE */

function initSmartShopper() {

  addGermanyOptions();

  $("categories").innerHTML=categories.map(name=>`
    <button class="chip ${name==="Tutti"?"active":""}"
      data-category="${name}">
      ${name}
    </button>
  `).join("");

  $("search").addEventListener("click",loadProducts);

  $("query").addEventListener("keydown",e=>{
    if(e.key==="Enter") loadProducts();
  });

  $("budget").addEventListener("change",loadProducts);
  $("market").addEventListener("change",loadProducts);

  $("sort").addEventListener("change",renderProducts);

  $("assistant-go").addEventListener("click",askAssistant);

  $("assistant-query").addEventListener("keydown",e=>{
    if(e.key==="Enter") askAssistant();
  });

  $("shop-search").addEventListener("click",async()=>{
    retailerLinks=[];
    await loadRetailerSearches(
      $("shop-query").value.trim(),
      $("shop-market").value
    );
  });

  $("shop-market").addEventListener("change",()=>{
    retailerLinks=[];
    renderShops();
  });

  $("shop-query").addEventListener("keydown",e=>{
    if(e.key==="Enter") $("shop-search").click();
  });

  $("categories").addEventListener("click",e=>{

    const btn=e.target.closest("[data-category]");
    if(!btn) return;

    category=btn.dataset.category;

    document.querySelectorAll("[data-category]")
      .forEach(b=>b.classList.toggle("active",b===btn));

    loadProducts();
  });

  document.addEventListener("click",e=>{

    const fav=e.target.closest("[data-fav]");
    const comp=e.target.closest("[data-compare]");
    const detail=e.target.closest("[data-detail]");
    const remove=e.target.closest("[data-remove-compare]");

    if(fav){

      const id=Number(fav.dataset.fav);

      favorites=favorites.includes(id)
        ?favorites.filter(x=>x!==id)
        :[...favorites,id];

      localStorage.setItem(
        "ssa-favs",
        JSON.stringify(favorites)
      );

      renderProducts();
      renderFavorites();
    }

    if(comp){

      const id=Number(comp.dataset.compare);

      comparison=comparison.includes(id)
        ?comparison.filter(x=>x!==id)
        :[...comparison,id];

      localStorage.setItem(
        "ssa-compare",
        JSON.stringify(comparison)
      );

      renderProducts();
      renderCompare();
    }

    if(detail){
      renderDetail(Number(detail.dataset.detail));
    }

    if(remove){

      comparison=comparison.filter(
        x=>x!==Number(remove.dataset.removeCompare)
      );

      localStorage.setItem(
        "ssa-compare",
        JSON.stringify(comparison)
      );

      renderCompare();
      renderProducts();
    }
  });

  $("close-modal").addEventListener("click",()=>{
    $("modal").classList.remove("open");
  });

  $("modal").addEventListener("click",e=>{
    if(e.target===$("modal")){
      $("modal").classList.remove("open");
    }
  });

  document.querySelectorAll("[data-page]").forEach(btn=>{

    btn.addEventListener("click",()=>{

      const target=btn.dataset.page;

      document.querySelectorAll(".page")
        .forEach(p=>p.classList.remove("active"));

      $(target)?.classList.add("active");

      document.querySelectorAll("[data-page]")
        .forEach(b=>b.classList.toggle("active",b===btn));

      if(target==="favorites") renderFavorites();
      if(target==="compare") renderCompare();
      if(target==="shops") renderShops();
    });
  });

  $("pref-market").addEventListener("change",()=>{
    $("market").value=$("pref-market").value;
    loadProducts();
  });

  $("shop-market").value=market();

  renderShops();
  loadProducts();
}

if(document.readyState==="loading"){
  document.addEventListener("DOMContentLoaded",initSmartShopper);
}else{
  initSmartShopper();
}
