# Kompletní přesun Ukaž, co víš! na GitHub + Cloudflare

## Co je už připraveno v repozitáři

- Kompletní původní HTML hry je archivováno v `backups/original-game/ukaz-co-vis-responsive.html`.
- Zachovaná původní obrazovková struktura a herní režimy jsou v `frontend/legacy/index.html`.
- Firebase SDK bylo z původního klienta odstraněno a nahrazeno kompatibilní vrstvou `frontend/legacy/legacy-firebase-bridge.js`.
- `legacy-worker.js` / `worker/legacy-worker.js` poskytuje Cloudflare Durable Object databázi pro původní datové cesty.
- `worker/worker.js` zůstává novým serverově autoritativním herním API pro postupný přesun pravidel hry.
- Dva oddělené Wrangler staging konfiguráky umožňují nasadit oba Workery.
- `scripts/Deploy-Staging.ps1` nasadí oba Workery, ověří jejich health endpointy a publikuje kompletní původní UI na Cloudflare Pages.
- GitHub Actions kontroluje syntaxi, herní testy, kompatibilní databázi a oba Cloudflare bundly.

## Co tento mezikrok skutečně znamená

Původní UI a jeho režimy zůstávají zachovány. Čtení/zápis dat místo Firebase míří na Cloudflare Durable Objects. Staré UI tak může začít běžet na nové infrastruktuře bez přepsání všech obrazovek najednou.

**Pozor:** toto je migrační most pro izolované testování. Některá původní herní pravidla, vyhodnocení a bodování stále běží v klientském JavaScriptu. Nesmí se zatím používat jako veřejná produkční verze. Nové serverové herní API je připravené souběžně, ale původní UI zatím není kompletně převedeno na jeho autoritativní akce.

## Přesun dat

- Otázky, mapové cíle, logo a obrazovky jsou součástí původního frontendu a jeho zdroj je v GitHubu.
- Trvalé profily a statistiky jsou v Firebase pod `playerStats`. Skript `scripts/Migrate-Firebase-Stats-To-Cloudflare.ps1` je exportuje, uloží lokální JSON zálohu a po jednotlivých profilech je nahraje do Cloudflare.
- Aktivní `rooms/*` se záměrně nepřenášejí: jsou to dočasné herní relace, ne trvalá data. Firebase zůstane nedotčená jako rollback/záloha.
- Migraci statistik spusť až po nasazení Cloudflare DB Workeru.

## Nasazení testovací platformy

V PowerShellu v checkoutu větve `backend/repair-v1`:

    npx wrangler login
    Set-ExecutionPolicy -Scope Process Bypass
    .\scripts\Deploy-Staging.ps1

Po úspěchu skript vypíše adresu Cloudflare Pages webu, herního API a databáze.

## Migrace hráčských statistik

Po nasazení databáze:

    .\scripts\Migrate-Firebase-Stats-To-Cloudflare.ps1 -CloudflareDbUrl "https://URL-LEGACY-DB.workers.dev"

Skript vytvoří soubor `firebase-playerStats-backup-*.json` v aktuálním adresáři, nahraje profily a ověří počet. Zdrojová Firebase data nemaže.

## Co zbývá před ostrým provozem

1. Převést odpovědi, bodování, schopnosti, tajné kategorie, finále, moderaci a rematch na serverové akce Durable Objects.
2. Převést dlouhodobé statistiky z kompatibilní DO vrstvy do D1 s verzovaným schématem a idempotentním zápisem.
3. Převést kresby a další binární obsah do R2, pokud jejich velikost a retence vyžadují objektové úložiště.
4. Nahradit polling kompatibilní vrstvy efektivním realtime transportem a doplnit autentizaci jednotlivých relací.
5. Otestovat všechny režimy na více skutečných zařízeních, obnovu spojení a oprávnění TV obrazovky.
6. Teprve poté odstranit migrační most, dokončit release a přepnout veřejnou doménu.

## Stav

- Zdrojová hra v GitHubu: ano, archiv + zachované původní UI.
- Cloudflare kompatibilní databázová vrstva: implementována a testována v CI.
- Cloudflare autoritativní herní API: implementováno částečně a testováno v CI.
- Cloudflare Pages/Workers reálně nasazeny: zatím ne; vyžaduje lokální přihlášení Wrangler.
- Firebase trvalé statistiky fyzicky přeneseny: zatím ne; připraven bezpečný export/import se zálohou.
- Ostrá produkce: beze změny.
