# Bezpečnostní audit herních režimů

Datum: 2026-11-09  
Auditovaná větev: `migration/server-authoritative-engine-2026-11-07`  
Rozsah: statická kontrola Workeru/Durable Object enginu, identity a autorizačních cest, serializace akcí, veřejného stavu místnosti a existujících testů.  
Typ auditu: zdrojový kód + kontrola testovacího pokrytí. Nejde o penetrační test živého Cloudflare prostředí ani o kompletní browser/multi-device E2E.

## Shrnutí

V kontrolovaných cestách nebyla potvrzena přímá možnost klientem nastavit skóre, změnit správnou odpověď, obejít kontrolu držitele bomby nebo opakovat bodovanou akci v témže kole. Herní stav a bodování jsou v hlavních cestách vyhodnocovány v Durable Objectu; akce místnosti jsou serializované frontou.

Bylo identifikováno jedno středně závažné návrhové riziko související s automatickým předáním role moderátora a několik nízkých hardening/test-coverage nedostatků. Žádná z níže uvedených položek nebyla ověřena proti nasazenému Workeru.

## Nálezy

### UCVA-01 — Automatické předání moderátora po 45 sekundách neaktivity

- **Závažnost:** Střední (P2, návrhové riziko / podmíněné převzetí oprávnění)
- **Místo:** `worker/worker.js`, `GameRoom.refreshPresence()`
- **Pozorování:** Pokud moderátor nemá heartbeat déle než 45 sekund, systém automaticky předá `hostHash` nejstaršímu aktivnímu hráči s tokenem. Tento hráč následně získá oprávnění pro moderátorské akce (start, next, reveal, pause/resume, kick, end).
- **Dopad:** Hráč může získat moderátorskou kontrolu, když se moderátorovi uspí mobilní prohlížeč, dočasně vypadne síť nebo je moderátor jinak neaktivní. Nejde o prolomení tokenu; jde o důsledek zvolené failover politiky.
- **Doporučení:** Předání moderátora explicitně potvrdit (např. potvrzení nástupcem a oznámení všem), případně zavést delší grace period a jasný stav „moderátor se odpojil“. Automatické předání ponechat jen jako vědomě zvolenou volbu místnosti.
- **Poznámka:** Stávající test „stale host is handed over to the oldest active player“ potvrzuje, že toto chování je záměrně implementováno. Nález proto není tvrzením o náhodné chybě v kódu, ale bezpečnostním kompromisem, který je potřeba výslovně přijmout nebo změnit.

### UCVA-02 — Volnější typová validace číselných vstupů

- **Závažnost:** Nízká (P3, hardening)
- **Místa:** `map-guess`, `answer`, `stroke`, `set-risk` v `worker/worker.js`
- **Pozorování:** Některé vstupy se převádějí přes `Number(value)`. JavaScript tak například převede `null` a prázdný řetězec na nulu a boolean `true` na jedničku. U souřadnic slepé mapy to znamená, že chybně typovaný vstup může být přijat jako skutečná souřadnice.
- **Dopad:** Nejde o obejití serverového výpočtu skóre; server stále počítá vzdálenost ze svých souřadnic cíle. Může to ale vést k nechtěným platným pokusům a ztížit odhalování vadných klientských požadavků.
- **Doporučení:** Vyžadovat skutečné JSON number hodnoty (`typeof value === "number"` a `Number.isFinite(value)`) před výpočtem; u indexů a sázek rovněž odmítnout řetězce, booleany a null.

### UCVA-03 — Chybějící cílené regresní testy pro některé hranice režimů

- **Závažnost:** Nízká (P3, test coverage)
- **Pozorování:** Kód obsahuje ochrany, pro které v hlavní sadě testů chybí samostatné hraniční scénáře:
  - limit tří tipů na hráče v kreslení a přesmyčkách;
  - kreslíř nesmí hádat vlastní tajný prompt;
  - tajný prompt kreslíře není dostupný ostatním hráčům ani display tokenu;
  - display token nemůže provádět žádnou mutační akci;
  - opakované správné tipy v kreslení/přesmyčkách nemohou přidat odměnu znovu;
  - bomba: chybná odpověď změní otázku, ale nepřenastaví čas výbuchu; správná odpověď předá bombu v pořadí;
  - slepá mapa: souřadnice a body ostatních hráčů zůstávají skryté až do reveal/timeout.
- **Doporučení:** Doplnit tyto scénáře do `tests/worker.test.mjs` a doplnit browser E2E testy pro více zařízení. Testy mají ověřovat skutečné HTTP identity/token cesty, ne pouze přímé volání `room.act()`.

## Kontrola podle režimu

| Režim | Kontrolované ochrany | Výsledek statické kontroly |
|---|---|---|
| Kvíz | Odpovědi, serverové skóre, skrytý answer key, pořadí odpovědí, druhá šance, čas, duel, hlasování, sabotáž a risk/power omezení | Bez potvrzeného přímého obejití skóre v kontrolovaných cestách |
| Slepá mapa | Serverový výběr cíle, validace souřadnic, serverový výpočet bodů, jeden pokus na hráče/kolo, skrytí cílových souřadnic a bodů do odhalení | Bez potvrzeného klientského přepsání skóre; UCVA-02 |
| Kreslení | Tajný prompt jen kreslíři, kreslení jen kreslířem, omezené a ořezané tahy, zákaz hádání kreslíři, limit tipů, serverová odměna | Ochrany jsou v kódu; chybí část cílených regresních testů (UCVA-03) |
| Přesmyčky | Tajná odpověď mimo veřejný stav, normalizace odpovědi, limit tipů, serverová odměna a přechod do reveal | Ochrany jsou v kódu; chybí část cílených regresních testů (UCVA-03) |
| Bomba | Odpovídat smí pouze držitel, serverový čas výbuchu, serverové předávání, trest při výbuchu | Bez potvrzeného obejití držitele; doplnit testy neměnnosti deadline a opakovaných požadavků |

## Pozitivní bezpečnostní kontroly

- Room tokeny jsou generovány kryptograficky pomocí 32 náhodných bajtů a v Durable Objectu se ukládá jejich SHA-256 hash.
- Neznámé a chybně formátované bearer tokeny jsou odmítány.
- Display token je read-only; endpoint akcí jej odmítá.
- Veřejný preview endpoint vrací pouze stav/fázi/režim místnosti, nikoli herní tajemství.
- Kvízový answer key se během hraní neposílá v objektu otázky.
- Slepá mapa neposílá souřadnice cíle ani souřadnice/počet bodů tipů ostatních hráčů před odhalením.
- Klientem dodaná hodnota `points` u mapového tipu se nepoužívá pro výpočet skóre.
- Hráč nemůže změnit skóre, stav jiného hráče ani starý Firebase-compatible stav přes `classic-meta`/`classic-player`.
- Akce v jedné místnosti jsou serializovány; existuje regresní test souběžného dvojitého odeslání odpovědi.
- Limity požadavků existují na úrovni IP i hráče/místnosti.

## Co audit nepotvrzuje

- Neověřuje reálné Cloudflare bindingy, D1 schéma ani produkční/staging runtime.
- Neověřuje chování v reálném prohlížeči na více telefonech, při uspání aplikace, reconnectu nebo výpadku sítě.
- Nejde o audit XSS/CSP, bezpečnosti dodavatelského řetězce, účtů Cloudflare/Netlify ani tajných klíčů v CI.
- Neznamená to, že je hra připravena k veřejnému spuštění.

## Doporučené pořadí další práce

1. Rozhodnout, zda má být automatické předání moderátora zachováno, nebo nahrazeno potvrzovaným handoffem.
2. Zpřísnit typovou validaci číselných vstupů.
3. Doplnit UCVA-03 regresní testy.
4. Spustit celý test suite a následně staging browser/multi-device E2E.
5. Teprve po úspěšném ověření a výslovném schválení připravit produkční nasazení.
