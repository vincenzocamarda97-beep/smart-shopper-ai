import os
import csv
import io
import sqlite3
import secrets
import time
from pathlib import Path
from functools import wraps
from urllib.parse import quote_plus

from flask import Flask, request, jsonify, session, send_from_directory
from werkzeug.security import generate_password_hash, check_password_hash

ROOT = Path(__file__).resolve().parent
DB_PATH = os.getenv("DATABASE_PATH", str(ROOT / "smartshopper.db"))

app = Flask(__name__, static_folder=".", static_url_path="")
secret_key = os.getenv("SECRET_KEY")
if not secret_key:
    # Local development fallback only. Set SECRET_KEY in Render before production.
    secret_key = "local-development-only-change-this"
app.secret_key = secret_key
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.getenv("COOKIE_SECURE", "0") == "1",
    MAX_CONTENT_LENGTH=2 * 1024 * 1024,
)

# These are public retailer search pages, not live-price/API integrations.
RETAILERS = [
    {"name": "Galaxus", "country": "CH", "search_url": "https://www.galaxus.ch/search?q=", "note": "Risultati del negozio; prezzo e disponibilità da verificare"},
    {"name": "Digitec", "country": "CH", "search_url": "https://www.digitec.ch/search?q=", "note": "Risultati del negozio; prezzo e disponibilità da verificare"},
    {"name": "Brack.ch", "country": "CH", "search_url": "https://www.brack.ch/search?query=", "note": "Risultati del negozio; prezzo e disponibilità da verificare"},
    {"name": "Manor", "country": "CH", "search_url": "https://www.manor.ch/it/search?query=", "note": "Risultati del negozio; prezzo e disponibilità da verificare"},
    {"name": "Interdiscount", "country": "CH", "search_url": "https://www.interdiscount.ch/it/search?query=", "note": "Risultati del negozio; prezzo e disponibilità da verificare"},
    {"name": "MediaMarkt Svizzera", "country": "CH", "search_url": "https://www.mediamarkt.ch/", "note": "Apri il negozio e cerca il prodotto"},
    {"name": "Migros", "country": "CH", "search_url": "https://www.migros.ch/", "note": "Apri il negozio e cerca il prodotto"},
    {"name": "Coop", "country": "CH", "search_url": "https://www.coop.ch/", "note": "Apri il negozio e cerca il prodotto"},
    {"name": "Ricardo", "country": "CH", "search_url": "https://www.ricardo.ch/", "note": "Marketplace: controlla venditore e condizioni"},
    {"name": "Amazon Svizzera", "country": "CH", "search_url": "https://www.amazon.ch/s?k=", "note": "Controlla venditore e consegna"},
    {"name": "eBay Svizzera", "country": "CH", "search_url": "https://www.ebay.ch/sch/i.html?_nkw=", "note": "Controlla venditore e consegna"},
    {"name": "Amazon Italia", "country": "IT", "search_url": "https://www.amazon.it/s?k=", "note": "Controlla costi e idoneità della spedizione"},
    {"name": "eBay Italia", "country": "IT", "search_url": "https://www.ebay.it/sch/i.html?_nkw=", "note": "Controlla venditore e consegna"},
    {"name": "Amazon Germania", "country": "DE", "search_url": "https://www.amazon.de/s?k=", "note": "Controlla costi e idoneità della spedizione"},
    {"name": "eBay Germania", "country": "DE", "search_url": "https://www.ebay.de/sch/i.html?_nkw=", "note": "Controlla venditore e consegna"},
    {"name": "AliExpress", "country": "INT", "search_url": "https://www.aliexpress.com/w/wholesale-", "note": "Marketplace internazionale: verifica dazi e consegna"},
]

def db():
    con = sqlite3.connect(DB_PATH, timeout=20)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    return con

def init_db():
    with db() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS users(
          id INTEGER PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          is_admin INTEGER NOT NULL DEFAULT 0,
          plan TEXT NOT NULL DEFAULT 'free'
        );
        CREATE TABLE IF NOT EXISTS products(
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT '',
          description TEXT DEFAULT '',
          image TEXT DEFAULT '',
          currency TEXT NOT NULL,
          price REAL NOT NULL,
          product_url TEXT DEFAULT '',
          retailer TEXT DEFAULT '',
          external_id TEXT DEFAULT '',
          updated_at INTEGER NOT NULL,
          source TEXT DEFAULT 'demo'
        );
        CREATE TABLE IF NOT EXISTS price_history(
          id INTEGER PRIMARY KEY,
          product_id INTEGER NOT NULL,
          currency TEXT NOT NULL,
          price REAL NOT NULL,
          checked_at INTEGER NOT NULL,
          FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS favorites(
          user_id INTEGER NOT NULL,
          product_id INTEGER NOT NULL,
          PRIMARY KEY(user_id, product_id),
          FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS watchlist(
          id INTEGER PRIMARY KEY,
          user_id INTEGER NOT NULL,
          product_id INTEGER NOT NULL,
          target_price REAL NOT NULL,
          currency TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          UNIQUE(user_id, product_id),
          FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS stores(
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          country TEXT NOT NULL,
          search_url TEXT NOT NULL,
          note TEXT DEFAULT ''
        );
        """)
        if c.execute("SELECT COUNT(*) FROM products").fetchone()[0] == 0:
            demo = [
                ("Robot da cucina multifunzione", "Cucina", "Prodotto dimostrativo: non è un'offerta live.", "CHF", 179, "https://www.galaxus.ch/search?q=robot%20da%20cucina", "Galaxus"),
                ("Impastatrice planetaria", "Cucina", "Prodotto dimostrativo: non è un'offerta live.", "CHF", 149, "https://www.brack.ch/search?query=impastatrice", "Brack.ch"),
                ("Asciugacapelli professionale", "Bellezza", "Prodotto dimostrativo: non è un'offerta live.", "CHF", 89, "https://www.manor.ch/it/search?query=asciugacapelli", "Manor"),
                ("MacBook Air 13 pollici", "Tecnologia", "Prodotto dimostrativo: non è un'offerta live.", "CHF", 899, "https://www.digitec.ch/search?q=macbook", "Digitec"),
                ("Cuffie wireless", "Tecnologia", "Prodotto dimostrativo: non è un'offerta live.", "CHF", 69, "https://www.digitec.ch/search?q=cuffie", "Digitec"),
                ("Friggitrice ad aria 6L", "Casa", "Prodotto dimostrativo: non è un'offerta live.", "CHF", 79, "https://www.galaxus.ch/search?q=friggitrice%20aria", "Galaxus"),
                ("Spazzola ad aria calda", "Bellezza", "Prodotto dimostrativo: non è un'offerta live.", "EUR", 59, "https://www.amazon.it/s?k=spazzola+aria+calda", "Amazon.it"),
                ("Lampada smart", "Casa", "Prodotto dimostrativo: non è un'offerta live.", "EUR", 39, "https://www.amazon.it/s?k=lampada+smart", "Amazon.it"),
            ]
            now = int(time.time())
            c.executemany("""INSERT INTO products
                (name,category,description,currency,price,product_url,retailer,updated_at,source)
                VALUES(?,?,?,?,?,?,?,?, 'sample')""",
                [(*p, now) for p in demo])
        # Idempotent store seeding: also adds new retailers to existing databases.
        for store in RETAILERS:
            exists = c.execute("SELECT 1 FROM stores WHERE name=? AND country=? LIMIT 1",
                               (store["name"], store["country"])).fetchone()
            if not exists:
                c.execute(
                    "INSERT INTO stores(name,country,search_url,note) VALUES(?,?,?,?)",
                    (store["name"], store["country"], store["search_url"], store["note"])
                )

init_db()

def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not session.get("user_id"):
            return jsonify(error="Autenticazione richiesta"), 401
        return fn(*args, **kwargs)
    return wrapper

def admin_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not session.get("is_admin"):
            return jsonify(error="Permessi amministratore richiesti"), 403
        return fn(*args, **kwargs)
    return wrapper

@app.after_request
def security_headers(resp):
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Cache-Control"] = "no-store" if request.path.startswith("/api/") else "public, max-age=300"
    return resp

@app.get("/")
def home():
    return send_from_directory(str(ROOT), "index.html")

@app.get("/api/health")
def health():
    return jsonify(status="ok", app="Smart Shopper AI", version="3.0", mode="catalog-and-retailer-search")

@app.get("/api/me")
def me():
    if not session.get("user_id"):
        return jsonify(user=None)
    return jsonify(user={
        "id": session["user_id"], "email": session["email"],
        "plan": session.get("plan", "free"),
        "is_admin": bool(session.get("is_admin"))
    })

@app.post("/api/register")
def register():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    if len(email) > 254 or "@" not in email or len(password) < 10:
        return jsonify(error="Inserisci un'email valida e una password di almeno 10 caratteri."), 400
    try:
        with db() as c:
            cur = c.execute(
                "INSERT INTO users(email,password_hash,created_at) VALUES(?,?,?)",
                (email, generate_password_hash(password), int(time.time()))
            )
            uid = cur.lastrowid
        session.clear()
        session.update(user_id=uid, email=email, plan="free", is_admin=False)
        return jsonify(ok=True, user={"id": uid, "email": email, "plan": "free"})
    except sqlite3.IntegrityError:
        return jsonify(error="Questa email è già registrata."), 409

@app.post("/api/login")
def login():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    with db() as c:
        user = c.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    if not user or not check_password_hash(user["password_hash"], str(data.get("password", ""))):
        return jsonify(error="Email o password non corretti."), 401
    session.clear()
    session.update(user_id=user["id"], email=user["email"], plan=user["plan"], is_admin=bool(user["is_admin"]))
    return jsonify(ok=True, user={"id": user["id"], "email": user["email"], "plan": user["plan"], "is_admin": bool(user["is_admin"])})

@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify(ok=True)

@app.get("/api/products")
def products():
    q = request.args.get("q", "").strip()[:120]
    category = request.args.get("category", "").strip()[:60]
    currency = request.args.get("currency", "CHF").upper()
    max_price = request.args.get("max_price", "").strip()
    if currency not in ("CHF", "EUR"):
        return jsonify(error="Valuta non supportata"), 400
    sql = "SELECT * FROM products WHERE currency=?"
    args = [currency]
    if q:
        sql += " AND (name LIKE ? OR category LIKE ? OR description LIKE ?)"
        args.extend([f"%{q}%"] * 3)
    if category:
        sql += " AND category=?"
        args.append(category)
    if max_price:
        try:
            budget = float(max_price)
            if budget <= 0:
                raise ValueError()
            sql += " AND price<=?"
            args.append(budget)
        except ValueError:
            return jsonify(error="Budget non valido"), 400
    sql += " ORDER BY price ASC LIMIT 100"
    with db() as c:
        rows = c.execute(sql, args).fetchall()
    return jsonify(
        products=[dict(r) for r in rows],
        disclaimer="Il catalogo contiene dati dimostrativi o importati. Non rappresenta prezzi live verificati."
    )

@app.get("/api/search")
def search():
    """Returns local catalog matches plus official retailer search links.
    It deliberately does not scrape stores or claim their prices are live.
    """
    q = request.args.get("q", "").strip()[:120]
    market = request.args.get("market", "ch").lower()
    if not q:
        return jsonify(error="Inserisci un prodotto da cercare."), 400
    if market not in ("ch", "it", "de"):
        return jsonify(error="Mercato non supportato."), 400
    currency = "EUR" if market == "it" else "CHF"
    country = market.upper()
    with db() as c:
        rows = c.execute(
            """SELECT * FROM products
               WHERE currency=? AND (name LIKE ? OR category LIKE ? OR description LIKE ?)
               ORDER BY price ASC LIMIT 50""",
            (currency, f"%{q}%", f"%{q}%", f"%{q}%")
        ).fetchall()
        stores = c.execute("SELECT * FROM stores WHERE country IN (?, 'INT') ORDER BY name", (country,)).fetchall()
    links = []
    for s in stores:
        base = s["search_url"]
        # Home-page-only retailers are still useful destinations; append query only for search URLs.
        url = base + quote_plus(q) if ("?q=" in base or "?query=" in base or "?k=" in base or "_nkw=" in base or "wholesale-" in base) else base
        links.append({"name": s["name"], "country": s["country"], "url": url, "note": s["note"]})
    return jsonify(
        query=q, market=market, currency=currency,
        catalog_products=[dict(r) for r in rows],
        retailer_searches=links,
        live_prices=False,
        message="I link aprono le ricerche dei negozi. I prezzi esterni non vengono letti automaticamente in questa versione."
    )

@app.get("/api/stores")
def stores():
    with db() as c:
        rows = c.execute("SELECT * FROM stores ORDER BY country,name").fetchall()
    return jsonify(stores=[dict(r) for r in rows])

@app.get("/api/favorites")
@login_required
def get_favorites():
    with db() as c:
        rows = c.execute(
            """SELECT p.* FROM products p JOIN favorites f ON f.product_id=p.id
               WHERE f.user_id=? ORDER BY p.name""", (session["user_id"],)
        ).fetchall()
    return jsonify(products=[dict(r) for r in rows])

@app.post("/api/favorites/<int:pid>")
@login_required
def toggle_favorite(pid):
    with db() as c:
        if not c.execute("SELECT id FROM products WHERE id=?", (pid,)).fetchone():
            return jsonify(error="Prodotto non trovato"), 404
        exists = c.execute(
            "SELECT 1 FROM favorites WHERE user_id=? AND product_id=?",
            (session["user_id"], pid)
        ).fetchone()
        if exists:
            c.execute("DELETE FROM favorites WHERE user_id=? AND product_id=?", (session["user_id"], pid))
            saved = False
        else:
            c.execute("INSERT INTO favorites(user_id,product_id) VALUES(?,?)", (session["user_id"], pid))
            saved = True
    return jsonify(saved=saved)

@app.get("/api/watchlist")
@login_required
def get_watchlist():
    with db() as c:
        rows = c.execute(
            """SELECT w.*,p.name,p.retailer,p.price AS current_price
               FROM watchlist w JOIN products p ON p.id=w.product_id WHERE w.user_id=?""",
            (session["user_id"],)
        ).fetchall()
    return jsonify(items=[dict(r) for r in rows])

@app.post("/api/watchlist")
@login_required
def add_watch():
    data = request.get_json(silent=True) or {}
    try:
        pid = int(data["product_id"])
        target = float(data["target_price"])
        currency = str(data["currency"]).upper()
    except (KeyError, TypeError, ValueError):
        return jsonify(error="Dati non validi"), 400
    if target <= 0 or currency not in ("CHF", "EUR"):
        return jsonify(error="Prezzo o valuta non validi"), 400
    with db() as c:
        if not c.execute("SELECT id FROM products WHERE id=?", (pid,)).fetchone():
            return jsonify(error="Prodotto non trovato"), 404
        c.execute(
            """INSERT INTO watchlist(user_id,product_id,target_price,currency,created_at)
               VALUES(?,?,?,?,?) ON CONFLICT(user_id,product_id) DO UPDATE SET
               target_price=excluded.target_price,currency=excluded.currency,created_at=excluded.created_at""",
            (session["user_id"], pid, target, currency, int(time.time()))
        )
    return jsonify(ok=True, note="Obiettivo salvato. Gli avvisi automatici richiedono un feed prezzi e un servizio notifiche.")

@app.delete("/api/watchlist/<int:wid>")
@login_required
def delete_watch(wid):
    with db() as c:
        c.execute("DELETE FROM watchlist WHERE id=? AND user_id=?", (wid, session["user_id"]))
    return jsonify(ok=True)

@app.post("/api/assistant")
def assistant():
    data = request.get_json(silent=True) or {}
    prompt = str(data.get("prompt", "")).strip()[:2000]
    if not prompt:
        return jsonify(error="Scrivi cosa stai cercando."), 400
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        return jsonify(answer="Assistente in modalità base: indica prodotto, budget e caratteristiche. Per attivare l'AI configura OPENAI_API_KEY nelle variabili di ambiente Render. Non vengono inventati prezzi o disponibilità."), 200
    try:
        import requests
        response = requests.post(
            "https://api.openai.com/v1/responses",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={
                "model": os.getenv("OPENAI_MODEL", "gpt-4.1-mini"),
                "input": "Sei Smart Shopper AI. Aiuta a definire criteri di acquisto. Non inventare prezzi, disponibilità o recensioni. Distingui sempre i suggerimenti dai dati verificati. Richiesta: " + prompt
            },
            timeout=25
        )
        response.raise_for_status()
        obj = response.json()
        answer = " ".join(
            part.get("text", "")
            for item in obj.get("output", [])
            for part in item.get("content", [])
            if part.get("type") == "output_text"
        )
        return jsonify(answer=answer or "Non ho generato una risposta.")
    except Exception:
        app.logger.exception("Errore chiamata servizio AI")
        return jsonify(error="Servizio AI temporaneamente non disponibile."), 502

@app.post("/api/admin/import-csv")
@admin_required
def import_csv():
    f = request.files.get("file")
    if not f:
        return jsonify(error="Carica un CSV."), 400
    try:
        reader = csv.DictReader(io.StringIO(f.stream.read().decode("utf-8-sig")))
        now = int(time.time())
        inserted = 0
        with db() as c:
            for row in reader:
                currency = str(row.get("currency", "")).upper()
                price = float(row.get("price", ""))
                name = str(row.get("name", "")).strip()
                if currency not in ("CHF", "EUR") or price <= 0 or not name:
                    continue
                c.execute(
                    """INSERT INTO products(name,category,description,currency,price,product_url,
                       retailer,external_id,updated_at,source)
                       VALUES(?,?,?,?,?,?,?,?,?,'admin_csv')""",
                    (name, row.get("category", ""), row.get("description", ""), currency, price,
                     row.get("product_url", ""), row.get("retailer", ""), row.get("external_id", ""), now)
                )
                inserted += 1
        return jsonify(ok=True, imported=inserted)
    except Exception:
        return jsonify(error="CSV non valido: controlla colonne e prezzi numerici."), 400

@app.get("/api/admin/summary")
@admin_required
def admin_summary():
    with db() as c:
        return jsonify(
            users=c.execute("SELECT COUNT(*) FROM users").fetchone()[0],
            products=c.execute("SELECT COUNT(*) FROM products").fetchone()[0],
            watchlists=c.execute("SELECT COUNT(*) FROM watchlist").fetchone()[0]
        )

@app.post("/api/admin/create-first-admin")
def create_first_admin():
    bootstrap_secret = os.getenv("BOOTSTRAP_ADMIN_SECRET")
    if not bootstrap_secret:
        return jsonify(error="Bootstrap disattivato: configura BOOTSTRAP_ADMIN_SECRET solo per la creazione iniziale."), 403
    data = request.get_json(silent=True) or {}
    if not secrets.compare_digest(str(data.get("secret", "")), bootstrap_secret):
        return jsonify(error="Secret non valido."), 403
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    if "@" not in email or len(password) < 14:
        return jsonify(error="Email non valida o password troppo corta (minimo 14)."), 400
    with db() as c:
        if c.execute("SELECT 1 FROM users WHERE is_admin=1").fetchone():
            return jsonify(error="Amministratore già creato."), 409
        cur = c.execute(
            "INSERT INTO users(email,password_hash,created_at,is_admin,plan) VALUES(?,?,?,?,?)",
            (email, generate_password_hash(password), int(time.time()), 1, "admin")
        )
        uid = cur.lastrowid
    session.clear()
    session.update(user_id=uid, email=email, plan="admin", is_admin=True)
    return jsonify(ok=True)

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "8000")), debug=False)
