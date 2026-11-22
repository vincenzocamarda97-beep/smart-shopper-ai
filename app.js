/* SMART SHOPPER AI - VERSIONE 2.0 */

const $ = id => document.getElementById(id);

const shopCatalog = [
  {name:"Galaxus",country:"CH",sub:"Casa, tecnologia e lifestyle",url:"https://www.galaxus.ch/search?q="},
  {name:"Digitec",country:"CH",sub:"Informatica ed elettronica",url:"https://www.digitec.ch/search?q="},
  {name:"Brack.ch",country:"CH",sub:"Tecnologia, casa e ufficio",url:"https://www.brack.ch/search?query="},
  {name:"Manor",country:"CH",sub:"Casa, bellezza e moda",url:"https://www.manor.ch/it/search?query="},
  {name:"Interdiscount",country:"CH",sub:"Elettronica",url:"https://www.interdiscount.ch/it/search?query="},
  {name:"MediaMarkt Svizzera",country:"CH",sub:"Elettronica",url:"https://www.mediamarkt.ch/"},
  {name:"Migros",country:"CH",sub:"Casa e alimentari",url:"https://www.migros.ch/"},
  {name:"Coop",country:"CH",sub:"Casa e alimentari",url:"https://www.coop.ch/"},
  {name:"Ricardo",country:"CH",sub:"Nuovo e usato",url:"https://www.ricardo.ch/"},
  {name:"Amazon Svizzera",country:"CH",sub:"Marketplace",url:"https://www.amazon.ch/s?k="},
  {name:"eBay Svizzera",country:"CH",sub:"Marketplace",url:"https://www.ebay.ch/sch/i.html?_nkw="},
  {name:"Amazon Italia",country:"IT",sub:"Marketplace",url:"https://www.amazon.it/s?k="},
  {name:"eBay Italia",country:"IT",sub:"Marketplace",url:"https://www.ebay.it/sch/i.html?_nkw="},
  {name:"Amazon Germania",country:"DE",sub:"Marketplace",url:"https://www.amazon.de/s?k="},
  {name:"AliExpress",country:"INT",sub:"Marketplace internazionale",url:"https://www.aliexpress.com/w/wholesale-"},
  {name:"Mytheresa",country:"INT",sub:"Moda e lusso",url:"https://www.mytheresa.com/ch/en/"},
  {name:"Farfetch",country:"INT",sub:"Moda internazionale",url:"https://www.farfetch.com/ch/"},
  {name:"NET-A-PORTER",country:"INT",sub:"Moda e designer",url:"https://www.net-a-porter.com/en-ch/"},
  {name:"Gucci",country:"INT",sub:"Moda italiana",url:"https://www.gucci.com/"},
  {name:"Prada",country:"INT",sub:"Moda italiana",url:"https://www.prada.com/"},
  {name:"Louis Vuitton",country:"INT",sub:"Moda e pelletteria",url:"https://www.louisvuitton.com/"},
  {name:"Dior",country:"INT",sub:"Moda e bellezza",url:"https://www.dior.com/"},
  {name:"Chanel",country:"INT",sub:"Moda e profumi",url:"https://www.chanel.com/"},
  {name:"Valentino",country:"INT",sub:"Alta moda",url:"https://www.valentino.com/"},
  {name:"Versace",country:"INT",sub:"Moda italiana",url:"https://www.versace.com/"}
];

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
let loading = false;

const currencyCode = () =>
  $("market")?.value === "it" ? "EUR" : "CHF";

const money = (value,currency="CHF") =>
  new Intl.NumberFormat(currency==="CHF"?"de-CH":"it-IT",{
    style:"currency",
    currency
  }).format(Number(value)||0);

function escapeHtml(value) {
  return String(value??"").replace(/[&<>"']/g,ch=>({
    "&":"&amp;","<":"&lt;",">":"&gt;",
    '"':"&quot;","'":"&#39;"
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
    retailer:p.retailer||"Negozio",
    source:p.source||"unknown"
  };
}

/* PRODOTTI */

function productCard(p) {
  return `
  <article class="card">
    <div class="photo">${p.e}</div>
    <div class="body">
      <div class="tiny">${escapeHtml(p.c)} · ${escapeHtml(p.retailer)}</div>
      <b>${escapeHtml(p.n)}</b>
      <p class="tiny">${escapeHtml(p.d)}</p>
      <div class="price">${money(p.price,p.currency)}</div>
      <div class="tiny">
        ${p.source==="sample"?"Prezzo dimostrativo":"Dato importato"}
      </div>
      <div class="row" style="margin-top:8px;flex-wrap:wrap">
        <button class="action" data-detail="${p.id}">Dettagli</button>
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
  $("products").innerHTML='<div class="notice">Sto cercando i prodotti...</div>';

  const params=new URLSearchParams({
    currency:currencyCode()
  });

  const q=$("query").value.trim();
  const budget=$("budget").value.trim();

  if(q) params.set("q",q);

  if(category!=="Tutti") {
    params.set("category",category);
  }

  if(budget && Number(budget)>0) {
    params.set("max_price",budget);
  }

  try {
    const response=await fetch(`/api/products?${params}`);

    if(!response.ok) {
      throw new Error("Errore durante la ricerca");
    }

    const data=await response.json();

    products=(data.products||[]).map(normalizeProduct);

    renderProducts(data.disclaimer);
    renderFavorites();
    renderCompare();

  } catch(error) {
    $("products").innerHTML=
      `<div class="notice">${escapeHtml(error.message)}. Riprova.</div>`;
    $("count").textContent="Ricerca non disponibile.";
  }

  loading=false;
}

function renderProducts(disclaimer="") {
  const list=[...products];

  if($("sort").value==="price") {
    list.sort((a,b)=>a.price-b.price);
  }

  $("products").innerHTML=
    list.map(productCard).join("")||
    '<div class="notice">Nessun prodotto trovato. Prova un'altra ricerca.</div>';

  $("count").textContent=
    `${list.length} prodotti trovati. ${disclaimer||""}`;
}

/* PREFERITI */

function renderFavorites() {
  const list=products.filter(p=>favorites.includes(p.id));

  $("saved-products").innerHTML=list.map(productCard).join("");

  $("saved-empty").hidden=list.length>0;
}

/* CONFRONTO */

function renderCompare() {
  const list=products.filter(p=>comparison.includes(p.id));

  $("compare-list").innerHTML=list.map(p=>`
    <div class="panel">
      <div class="row">
        <span style="font-size:28px">${p.e}</span>
        <div style="flex:1">
          <b>${escapeHtml(p.n)}</b>
          <div class="price">${money(p.price,p.currency)}</div>
          <div class="tiny">${escapeHtml(p.retailer)}</div>
        </div>
        <button data-remove-compare="${p.id}">Rimuovi</button>
      </div>
    </div>
  `).join("");

  $("compare-empty").hidden=list.length>0;
}

/* NEGOZI */

function renderShops() {
  const q=$("shop-query").value.trim();
  const choice=$("shop-market").value;

  const list=shopCatalog.filter(s=>
    s.country===choice.toUpperCase() || s.country==="INT"
  );

  $("shop-links").innerHTML=list.map(s=>{
    const href=s.url+encodeURIComponent(q);

    return `
      <a class="shop"
         target="_blank"
         rel="noopener noreferrer"
         href="${escapeHtml(href)}">
        <b>${escapeHtml(s.name)} ↗</b>
        <span class="tiny" style="color:white">
          ${escapeHtml(s.sub)}
        </span>
      </a>
    `;
  }).join("");
}

/* DETTAGLI */

function renderDetail(id) {
  const p=products.find(x=>x.id===id);
  if(!p) return;

  $("modal-title").textContent=p.n;

  $("modal-content").innerHTML=`
    <div style="font-size:48px;text-align:center;padding:18px">${p.e}</div>
    <p>${escapeHtml(p.d)}</p>
    <div class="price">${money(p.price,p.currency)}</div>
    <p class="muted">Verifica sempre il prezzo direttamente nel negozio.</p>
    ${p.url?`<p><a href="${escapeHtml(p.url)}" target="_blank" rel="noopener">Apri negozio ↗</a></p>`:""}
    <button class="primary" id="modal-compare">Aggiungi al confronto</button>
  `;

  $("modal").classList.add("open");

  $("modal-compare").onclick=()=>{
    if(!comparison.includes(id)) comparison.push(id);

    localStorage.setItem("ssa-compare",JSON.stringify(comparison));

    renderCompare();
    renderProducts();

    $("modal").classList.remove("open");
  };
}

/* ASSISTENTE AI */

async function askAssistant() {
  const prompt=$("assistant-query").value.trim();

  if(!prompt) {
    $("assistant-answer").textContent="Scrivi cosa vuoi acquistare.";
    return;
  }

  $("assistant-answer").textContent="✦ Smart Shopper AI sta elaborando...";

  try {
    const response=await fetch("/api/assistant",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({prompt})
    });

    const data=await response.json();

    if(!response.ok) {
      throw new Error(data.error||"Errore AI");
    }

    $("assistant-answer").textContent=data.answer;

  } catch(error) {
    $("assistant-answer").textContent=
      "Assistente momentaneamente non disponibile: "+error.message;
  }
}

/* EVENTI */

function initSmartShopper() {

  $("search").addEventListener("click",loadProducts);

  $("query").addEventListener("keydown",e=>{
    if(e.key==="Enter") loadProducts();
  });

  $("budget").addEventListener("change",loadProducts);

  $("market").addEventListener("change",loadProducts);

  $("sort").addEventListener("change",()=>renderProducts());

  $("assistant-go").addEventListener("click",askAssistant);

  $("assistant-query").addEventListener("keydown",e=>{
    if(e.key==="Enter") askAssistant();
  });

  $("shop-search").addEventListener("click",renderShops);

  $("shop-market").addEventListener("change",renderShops);

  $("categories").innerHTML=categories.map(name=>`
    <button class="chip ${name==="Tutti"?"active":""}"
      data-category="${name}">
      ${name}
    </button>
  `).join("");

  $("categories").addEventListener("click",e=>{
    const btn=e.target.closest("[data-category]");
    if(!btn) return;

    category=btn.dataset.category;

    document.querySelectorAll("[data-category]").forEach(b=>
      b.classList.toggle("active",b===btn)
    );

    loadProducts();
  });

  document.addEventListener("click",e=>{

    const fav=e.target.closest("[data-fav]");
    const comp=e.target.closest("[data-compare]");
    const detail=e.target.closest("[data-detail]");
    const remove=e.target.closest("[data-remove-compare]");

    if(fav) {
      const id=Number(fav.dataset.fav);

      favorites=favorites.includes(id)
        ?favorites.filter(x=>x!==id)
        :[...favorites,id];

      localStorage.setItem("ssa-favs",JSON.stringify(favorites));

      renderProducts();
      renderFavorites();
    }

    if(comp) {
      const id=Number(comp.dataset.compare);

      comparison=comparison.includes(id)
        ?comparison.filter(x=>x!==id)
        :[...comparison,id];

      localStorage.setItem("ssa-compare",JSON.stringify(comparison));

      renderProducts();
      renderCompare();
    }

    if(detail) renderDetail(Number(detail.dataset.detail));

    if(remove) {
      comparison=comparison.filter(
        x=>x!==Number(remove.dataset.removeCompare)
      );

      localStorage.setItem("ssa-compare",JSON.stringify(comparison));

      renderCompare();
      renderProducts();
    }
  });

  $("close-modal").addEventListener("click",()=>
    $("modal").classList.remove("open")
  );

  $("modal").addEventListener("click",e=>{
    if(e.target===$("modal")) {
      $("modal").classList.remove("open");
    }
  });

  document.querySelectorAll("[data-page]").forEach(btn=>{
    btn.addEventListener("click",()=>{
      const target=btn.dataset.page;

      document.querySelectorAll(".page").forEach(p=>
        p.classList.remove("active")
      );

      $(target)?.classList.add("active");

      document.querySelectorAll("[data-page]").forEach(b=>
        b.classList.toggle("active",b===btn)
      );

      if(target==="favorites") renderFavorites();
      if(target==="compare") renderCompare();
      if(target==="shops") renderShops();
    });
  });

  $("shop-query").addEventListener("keydown",e=>{
    if(e.key==="Enter") renderShops();
  });

  $("pref-market").addEventListener("change",()=>{
    $("market").value=$("pref-market").value;
    loadProducts();
  });

  renderShops();
  loadProducts();
}

if(document.readyState==="loading") {
  document.addEventListener("DOMContentLoaded",initSmartShopper);
} else {
  initSmartShopper();
}
