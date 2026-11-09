# Bezpečnostní audit herních režimů — stav po opravách

Datum: 2026-11-09  
Rozsah: statická kontrola Workeru/Durable Object enginu, identit a oprávnění, veřejného stavu místnosti, časovačů, bodování a testovacího pokrytí.  
Validace: GitHub Actions CI po opravách PR #14 a následné CI pracovní větve. Nejde o živý penetrační test ani browser/multi-device E2E.

## Shrnutí

V auditovaných cestách nebylo potvrzeno přímé klientské přepsání skóre, answer key, držitele bomby nebo výsledků. Byla nalezena a opravena jedna návrhová slabina střední závažnosti a několik nedostatků vstupní validace/test coverage. Opravy byly sloučeny do pracovní migrační větve, nikoli do `main`.

## Nálezy a stav

### UCVA-01 — Automatické předání moderátora po neaktivitě
- Původní závažnost: střední (P2).
- Původní chování: po 45 sekundách bez heartbeat se moderátorský token automaticky předal nejstaršímu aktivnímu hráči.
- Oprava: automatické předání při pouhé neaktivitě bylo odstraněno. Původní moderátorský token zůstává platný; moderátor může obnovit přítomnost heartbeat akcí. Při explicitním odchodu moderátora zůstává dosavadní předání moderování aktivnímu hráči zachováno.
- Stav: **opraveno v PR #14**, CI úspěšné.
- Poznámka: při trvalém výpadku moderátora bez explicitního odchodu zůstane místnost bez aktivního moderátora, dokud se moderátor nevrátí. Je to vědomý bezpečnostní kompromis proti tichému převzetí oprávnění.

### UCVA-02 — Volnější typová validace číselných vstupů
- Původní závažnost: nízká (P3, hardening).
- Oprava: quiz answer index, souřadnice Blind Map, souřadnice/tloušťka kreslicích tahů a risk stake vyžadují skutečné JSON number hodnoty; indexy a sázky navíc bezpečná celá čísla. Řetězce, booleany a null se nepřevádějí automaticky na čísla.
- Stav: **opraveno v PR #14**, CI úspěšné.

### UCVA-03 — Chybějící hraniční regresní testy
- Původní závažnost: nízká (P3).
- Doplněno: limit tří tipů a zákaz hádání kreslíře, opakované správné tipy, soukromí promptu kreslení, read-only display token pro mutační akce, neměnný deadline bomby při chybném tipu a správné předání bomby, soukromí souřadnic a bodů Blind Map do odhalení, obnovení moderátora po návratu.
- Stav: **doplněno v PR #14**, CI úspěšné.

## Kontrola režimů

| Režim | Kontrolované ochrany | Výsledek |
|---|---|---|
| Kvíz | Serverové vyhodnocení, answer key, indexy, pořadí odpovědí, druhá šance, duel, hlasování, risk/power, sabotáž | Bez potvrzeného obejití bodování; přísnější validace vstupů |
| Slepá mapa | Výběr cíle, souřadnice, výpočet bodů, jeden pokus, soukromí do reveal | Klient neurčuje body; souřadnice vyžadují number |
| Kreslení | Tajný prompt, oprávnění kreslíře, validace tahů, limit tipů, serverové odměny | Ověřeno novými regresními testy |
| Přesmyčky | Skrytá odpověď, normalizace, limit tipů, serverové odměny | Ověřeno novými regresními testy |
| Bomba | Oprávnění držitele, deadline, předání po správné odpovědi, neprodloužení času po chybné odpovědi | Ověřeno novým regresním testem |

## Pozitivní kontroly
- Room tokeny jsou kryptograficky generované a v Durable Objectu se ukládají jejich SHA-256 hashe.
- Neznámé a chybně formátované bearer tokeny se odmítají.
- Display token nemůže provádět mutační akce.
- Preview endpoint nevrací herní tajemství.
- Kvízový answer key není během hraní součástí veřejné otázky.
- Blind Map skrývá souřadnice cíle i souřadnice/body ostatních hráčů do odhalení.
- Klientem dodané body Blind Map se nepoužívají.
- Legacy klientské zápisy `classic-meta`/`classic-player` jsou zakázané.
- Akce v místnosti jsou serializované a duplicitní odpověď se odmítá.

## Testy a CI
- PR #14: https://github.com/tomasbohm98/ukaz-co-vis/pull/14 — CI run #312 úspěšný: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42654633486.
- Post-merge CI pracovní větve run #313 úspěšný: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42654735005.
- Produkční read-only preflight a dry-run validace run #7: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42654735030.

## Omezení a zbývající práce
- Neproběhl živý penetrační test ani skutečné hraní v několika prohlížečích/telefonech.
- Neověřuje se zde XSS/CSP, bezpečnost účtů Cloudflare/Netlify ani dodavatelský řetězec.
- Stále je nutné provést staging browser/multi-device E2E pro všechny režimy, reconnecty, uspání mobilu, časovače, oprávnění a synchronizaci.
- Produkční nasazení nebylo spuštěno. Workflow po push provedl pouze read-only kontrolu D1 migrací a dry-run Worker bundlu; žádné D1 migrace ani deploy se neprovedly.
