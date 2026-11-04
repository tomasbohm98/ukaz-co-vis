# Úplná migrace Firebase Realtime Database do Cloudflare

## Co se přenáší

Migrační skript čte celý kořen Firebase Realtime Database přes `/.json`, nejprve vytvoří lokální JSON zálohu a následně přenese všechny kořenové větve do Cloudflare Legacy DB.

- `playerStats`: trvalá data hráčských profilů.
- `rooms`: existující herní místnosti a jejich podstromy. Cloudflare je ukládá do samostatných Durable Objects s původní šestiměsíční? Ne — **šestihodinovou expirací**, stejně jako dosavadní legacy vrstva.
- Ostatní kořenové větve: ukládají se do trvalého Durable Object úložiště.

Skript nepřepisuje ani nemaže Firebase. Po importu načte každou zapsanou cest zpět a porovná JSON. Při chybě skončí a ponechá zálohu i manifest.

## Předpoklady

1. Je nasazený staging Worker `ukaz-co-vis-legacy-db-staging`.
2. Máš jeho URL ve tvaru `https://....workers.dev`.
3. PowerShell má přístup k původní Firebase Realtime Database a Cloudflare Workeru.
4. Cloudflare Durable Object úložiště má dostatek prostoru. Velké nedělitelné položky nad 220 kB skript bezpečně odmítne místo změny struktury.

## Postup

Nejprve pouze kontrolní běh:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\Migrate-Firebase-Full-Database-To-Cloudflare.ps1 -CloudflareDbUrl "https://ukaz-co-vis-legacy-db-staging.<subdomain>.workers.dev" -WhatIf
```

Pokud kontrola vypíše očekávané počty a objem dat, spusť skutečný import:

```powershell
.\scripts\Migrate-Firebase-Full-Database-To-Cloudflare.ps1 -CloudflareDbUrl "https://ukaz-co-vis-legacy-db-staging.<subdomain>.workers.dev"
```

V aktuálním adresáři vzniknou:
- `firebase-full-backup-*.json` — úplná exportní záloha Firebase,
- `firebase-migration-manifest-*.json` — počty, cílová URL a výsledek ověření.

Zálohu ulož také mimo počítač, ideálně šifrovaně.

## Důležité limity před vypnutím Firebase

- **Firebase zatím nevypínej.** Import musí proběhnout po nasazení staging DB a musí skončit hláškou `OVĚŘENO`.
- Místnosti jsou provozní data; po importu expirují po šesti hodinách. Před finálním přepnutím je vhodné ukončit probíhající hry a provést poslední synchronizaci.
- Původní vlastní otázky se podle auditu ukládají do `localStorage` (`ukazCoNevisCustomQuestionsV1`) v jednotlivých prohlížečích, nikoli do Firebase. Je nutné je exportovat z každého zařízení/prohlížeče, kde jsou vytvořené, a importovat do nové správy otázek. Záloha Firebase je neobsahuje.
- Přenos dat neznamená, že je původní UI už napojené na nový herní API. Starý frontend stále používá kompatibilní databázový most a část logiky zůstává klientská.
- Statistiky jsou po tomto kroku bezpečně uložené v Cloudflare Legacy DB, nikoli ještě v cílovém D1 modelu. Před definitivním odstraněním legacy vrstvy je nutný následný převod do D1.
- Před zrušením Firebase musí být dokončen frontendový přechod, ověřeno přihlášení/room lifecycle na více zařízeních, statistiky, vlastní otázky, kreslení, přesmyčky a slepá mapa.

## Co se nesmí udělat automaticky

Tento postup nemaže Firebase projekt, nevypíná Realtime Database, nemaže Netlify ani nemění produkční DNS. Zrušení Firebase je samostatný poslední krok až po úspěšném staging a produkčním ověření.
