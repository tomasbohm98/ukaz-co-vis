# Finální datová architektura — Ukaž co víš!

Tento dokument popisuje cílový stav. Firebase Realtime Database ani kompatibilní Realtime Database vrstva nejsou cílovou databází.

## Rozdělení odpovědností

### Cloudflare D1 — trvalá data
Schéma je v `worker/migrations/0001_initial.sql`.

- hráčské profily a normalizovaná identita hráče,
- souhrnné a kategoriální statistiky,
- dokončené hry, účastníci a výsledky jednotlivých kol,
- rivality mezi hráči,
- vlastní otázky,
- achievementy a jejich odemčení,
- historie použitých otázek pro omezení opakování,
- evidence jednorázového importu historických dat.

D1 je jediný zdroj pravdy pro dlouhodobé statistiky a obsah vytvořený hráči. Žebříčky se počítají z D1 dotazů; nemají samostatnou kopii dat.

### Durable Objects — živá hra
Každá místnost má vlastní GameRoom Durable Object.

- stav právě probíhající hry a jejího kola,
- připojení hráčů a jejich dočasné identifikátory,
- hlasování, reakce, hazardy a tahy,
- kreslicí tahy a průběžné hádání,
- přesmyčky a jejich průběžný stav,
- bomba, časovače a přechody mezi koly,
- moderátorské příkazy.

DO drží pouze provozní stav živé místnosti. Po dokončení hry předá finální výsledek do D1. Statistiky se aplikují idempotentně, aby opakovaný požadavek nezapočítal jednu hru dvakrát.

### Workers — autorita pravidel
Worker ověřuje každou akci, oprávnění hráče, fázi hry a pravidla bodování. Klient posílá záměr akce; nikdy neposílá důvěryhodný výsledek nebo konečné skóre.

## Povinné vlastnosti implementace

1. Všechny zápisy do statistik a výsledků provádí server.
2. Dokončení hry a připsání statistik musí být idempotentní.
3. Vlastní otázky se ukládají do D1, ne do localStorage.
4. Odpovědi a správné varianty se klientovi odhalují jen v okamžiku, kdy to pravidla dovolují.
5. Veřejné API vrací pouze veřejný stav místnosti.
6. Přístup k D1 je přes parametrizované SQL dotazy.
7. Všechny důležité operace mají testy včetně opakovaných požadavků a souběhu.
8. Žebříčky, rivality a achievementy se odvozují z trvalých výsledků.

## Migrace historických dat

Historická Firebase data se převedou přímo do D1 pomocí jednorázového importéru. Importér musí:
- vytvořit neměnnou lokální zálohu exportu,
- mapovat původní profily a statistiky do normalizovaných tabulek,
- zaznamenat průběh v `migration_imports`,
- používat stabilní ID a upsert, aby šel bezpečně opakovat,
- porovnat počty a kontrolní součty po importu,
- neodstraňovat ani neupravovat zdrojovou Firebase.

Vlastní otázky uložené v prohlížečích nejsou součástí Firebase exportu. Musí být načteny z každého původního prohlížeče, kde existují, a vloženy do D1 importním rozhraním.

## Co ještě není hotové

- D1 databáze musí být vytvořena v Cloudflare a její skutečné ID vloženo do staging konfigurace.
- Game Worker zatím nepoužívá D1 pro profily, ukládání výsledků ani vlastní otázky.
- Dokončovací transakce hry a idempotentní připsání statistik se musí doprogramovat.
- Frontend musí přestat používat Firebase kompatibilní bridge a volat pouze herní API.
- Musí vzniknout přímý Firebase → D1 importér a ověřovací report.
- Až po kompletním testu se provede finální synchronizace a odpojení Firebase.

## Bezpečnost nasazení

Žádné produkční přepnutí ani mazání Firebase není součástí vývoje. Nejprve se vše ověří ve staging prostředí; produkční cutover vyžaduje výslovné schválení.
