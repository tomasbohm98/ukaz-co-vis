# Ukaž co víš — inventory původních funkcí a migrační mapa

Datum auditu: 2026-11-03  
Zdroj UI: původní `ukaz-co-vis-responsive.html` (680 KB), nikoli nová testovací obrazovka.  
Cíl: zachovat původní herní zážitek a přesunout autoritativní stav a pravidla na Cloudflare.

## Zásadní zjištění

Původní aplikace není jen kvíz. Obsahuje hlavní online kvíz, samostatnou slepou mapu, samostatnou online kreslící hru a samostatnou online hru Přesmyčky. Má 268 HTML ID, 162 deklarovaných funkcí a přímé Firebase Realtime Database operace. Nový `frontend/index.html` je pouze nová základní klientská obrazovka; není náhradou původního UI a zatím nezachovává všechny jeho funkce.

## Inventář původního produktu

### Hlavní online kvíz
- Vytvoření místnosti, připojení hráče, QR / sdílení kódu, seznam hráčů a lobby.
- Výběr témat a kategorií; hlasování hráčů o kategorii.
- Tajná kategorie.
- Vlastní otázky: přidání, úprava, export a import.
- Rizikové body / sázka.
- Duelové finále.
- Časovač, průběžné skóre, pořadí, portréty hráčů, odpovědi a odhalení výsledku.
- Pauza, pokračování, předčasné ukončení, přeskočení otázky, odhalení odpovědi a další kolo.
- Speciální schopnosti: vlastní schopnost, štít, druhá šance a sabotáž; sabotážní cíle a efekty.
- Freeze challenge, flash, shuffle, combo/streak, zvukové a haptické efekty, reakce hráčů.
- Finálové násobitele, výsledkové obrazovky, stupně vítězů, odznaky a odvetný zápas.
- Statistiky hráče, rekordy, oblíbené kategorie, rivality, žebříčky a achievementy.
- PWA instalace, avatar picker, QR kód a návrat do menu.

### Slepá mapa
- Samostatné menu, výběr jména a kategorie, interaktivní Leaflet mapa.
- Výběr místa kliknutím do mapy, vyhodnocení vzdálenosti a bodů.
- Kola, výsledková obrazovka, restart, změna kategorie a žebříček.
- Online varianta má samostatné kolo, cíl, tipy hráčů a odhalení výsledku.

### Kreslení online
- Samostatné vytvoření a připojení místnosti, lobby a seznam hráčů.
- Rotace kreslíře, tajné zadání, 60sekundový limit.
- Plátno, barva/tužka, guma, vymazání plátna a synchronizace tahů.
- Tipování ostatních hráčů, průběžné tipy, body pro hádajícího i kreslíře.
- Konec kola, další kolo, skóre a závěrečné pořadí.

### Přesmyčky online
- Samostatné vytvoření a připojení místnosti, lobby a seznam hráčů.
- Kategorie, zamíchané písmena, 45sekundový limit.
- Tipování, vyhodnocení prvního správného hráče, body, konec kola a další kolo.
- Skóre a závěrečné pořadí.

## Migrační princip

- Klient smí posílat pouze záměr (odpověď, tip, tah, hlas, volbu schopnosti).
- Worker / Durable Object ověřuje identitu, roli, fázi, limit a pravidla a sám vypočítá skóre.
- Tajné odpovědi, cíle, zadání, neveřejné tipy a nevyhodnocené volby se neposílají nepovolaným klientům.
- TV zůstává pouze zobrazovací klient.
- D1 bude ukládat dokončené zápasy a statistiky; R2 soubory; Queue idempotentní zápis výsledků. Tyto části zatím nejsou implementované ani ověřené v produkci.

## Stav backendu na větvi backend/repair-v1

| Oblast | Stav |
|---|---|
| Vytvoření / připojení místnosti a autentizace | Základ existuje |
| Stav místnosti a role display | Základ existuje |
| Hlavní kvíz, kolektivní sběr odpovědí | Základ existuje |
| Bomba | Základ existuje |
| Přesmyčky | Základní tipování a vyhodnocení existuje |
| Kreslení | Základní tahy, tipování a mazání existují |
| Slepá mapa | Základní souřadnice a bodování existují |
| Rizikové body | Částečně existují |
| Speciální schopnosti | Pouze základní nabití / zdvojení; původní čtyři schopnosti nejsou portované |
| Hlasování o kategorii | Částečně migrováno: hlas, validace možností, serverové vyhodnocení a timeout; původní UX / nastavení kategorií je neúplné |
| Tajná kategorie | Chybí |
| Vlastní otázky (import/export/sdílení) | Chybí |
| Duelové finále a finálové násobitele | Chybí |
| Pauza / pokračování / skip / reveal / rematch | Pauza a pokračování mají serverové akce a testy; skip/reveal/rematch jsou částečné nebo chybí |
| Reakce a sabotážní efekty | Chybí |
| Statistiky / rivality / achievementy / žebříčky | Chybí trvalé úložiště a API |
| Původní kompletní UI | Není migrováno; existuje pouze nová základní obrazovka |
| PWA / avatary / zvuky / haptika / QR | V nové obrazovce nejsou kompletně portované |

## Doporučené pořadí implementace

1. Zafixovat verzovaný datový kontrakt a doplnit backendové stavy / akce pro všechny původní funkce.
2. Převést původní hlavní kvíz UI na Cloudflare klienta bez přímých Firebase zápisů.
3. Portovat hlasování, tajnou kategorii, vlastní otázky, duelové finále, risk a schopnosti.
4. Portovat samostatnou slepou mapu včetně mapového UI a online výsledků.
5. Portovat kreslení a přesmyčky do stejného room lifecycle; odstranit duplicitní Firebase room struktury.
6. Doplnit D1 statistiky, rivality, achievementy a žebříčky; Queue persistence musí být idempotentní.
7. Zachovat vizuální a PWA vrstvy, zvuky, haptiku, avatary, QR a výsledkové obrazovky.
8. Automatizovat testy všech režimů, oprávnění, reconnectu, časovačů, souběžných hráčů a TV read-only režimu.

## Release gate

Tento audit nic nenasazuje. PR #1 zůstává draft. Produkční Cloudflare migrace, D1/R2/Queue provisioning a přepnutí Netlify se nesmí provést, dokud nebude zkontrolován živý Cloudflare stav a projdou testy skutečných Durable Objects a více zařízení.
