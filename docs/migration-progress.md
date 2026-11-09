# Průběh kompletní migrace — Ukaž co víš

Aktualizováno: 2026-11-03  
Pracovní větev: `backend/repair-v1`  
PR: #1 (draft; neslučovat bez výslovného souhlasu)

## Celkový postup

<progress>

**22 % — dokončeno**

</progress>

Toto je orientační vážený odhad dokončení celého produktu, nikoli procento napsaného kódu ani počet testů. Započítává zachování původních funkcí, jejich serverovou implementaci, původní uživatelské rozhraní a ověření na více klientech. Funkce se považuje za hotovou až po přenesení pravidel i UI a po testu chování.

## Stav podle oblastí

| Oblast | Dokončeno | Poznámka |
|---|---:|---|
| Audit původní hry a migrační plán | 100 % | Zdroj 680 KB, 268 HTML ID, 162 funkcí; inventář a technická specifikace v repozitáři |
| Cloudflare základ / autentizace / místnosti | 70 % | Worker + Durable Object, tokeny, role, stav místnosti; chybí produkční ověření, presence a robustní reconnect |
| Hlavní kvíz | 25 % | Základ otázek, odpovědí a skóre, sběr odpovědí, základní risk/power, hlasování kategorií a pauza; chybí většina původních pravidel |
| Bomba | 35 % | Základní herní smyčka; chybí úplná shoda s původním chováním, edge cases a E2E testy |
| Přesmyčky | 20 % | Základní serverové tipování; chybí původní lobby, kompletní fáze, výsledky a původní UI |
| Kreslení | 25 % | Tahy, tipování a mazání plátna; chybí plnohodnotná rotace, zadání, body, kola a původní UI |
| Slepá mapa | 15 % | Základ souřadnic a bodování; chybí Leaflet mapa, původní sólový i online zážitek |
| Schopnosti, sabotáž a speciální efekty | 10 % | Základní nabíjení/zdvojení bodů; štít, druhá šance a sabotáž nejsou migrovány |
| Tajná kategorie, duel, finále a rematch | 0 % | Zatím neimplementováno |
| Vlastní otázky a správa obsahu | 0 % | Editor, import/export a bezpečné ukládání nejsou migrovány |
| Statistiky, rivality, achievementy a žebříčky | 0 % | D1 schéma/API a trvalé ukládání nejsou implementovány |
| Původní kompletní UI, PWA, avatary, QR, zvuky a haptika | 0 % | Současný frontend je testovací UI, nikoli port původní hry |
| Integrační a víceklientské testy / release | 15 % | CI a unit testy běží; reálné browser/multi-device a produkční ověření chybí |

## Co je ověřeno v CI

- Worker JavaScript syntax.
- 19+ backend testů (po posledním rozšíření testů; aktuální počet ověřit v běhu CI).
- Frontend JavaScript syntax.
- Základní autorizace hosta/hráče/TV, room flow, odpovědi a základní herní režimy.
- Hlasování o kategorii: jedinečný hlas, validace možností a serverové vyhodnocení.
- Pauza/pokračování: zachování zbývajícího času a zákaz pro ne-host hráče.

Poslední ověřený běh po doplnění frontendových ovládacích prvků: [GitHub Actions](https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/41662931877) — úspěšný. Tento běh neznamená, že proběhl skutečný browser test nebo test nasazeného Cloudflare Workeru.

## Další milníky

1. **Hlavní kvíz – kompletní pravidla:** tajná kategorie, druhá šance, štít, sabotáž, reakce, finálové násobitele, duel, rematch, moderátor.
2. **Obsah a profily:** vlastní otázky, import/export, D1 statistiky, rivality, achievementy a žebříčky.
3. **Plná migrace režimů:** slepá mapa s Leaflet, kreslení a přesmyčky se všemi původními obrazovkami a pravidly.
4. **Původní frontend:** zachovat design a obrazovky, nahradit Firebase datovou vrstvu Cloudflare API.
5. **Ověření:** browser E2E, více hráčů, TV, reconnect, timeouty, souběžné příkazy, bezpečnostní testy.
6. **Vydání:** ověřit Cloudflare konfiguraci, připravit rollback a nasadit pouze po výslovném schválení.

## Pravidla výpočtu

Celkových 22 % je zaokrouhlený vážený odhad podle dokončených částí produktu. Neznamená to, že 22 % původních 162 funkcí je hotových. Některé funkce jsou zatím jen částečně pokryté backendovým základem. Procento se zvýší až po dokončení celého milníku a jeho ověření; samotné přidání tlačítka nebo endpointu nestačí.

## Bezpečnost a zachování původní verze

- Původní HTML a zálohy se nemažou ani nepřepisují.
- Práce zůstává na `backend/repair-v1`; PR #1 je draft.
- Produkční deploy, databázové migrace a změny Netlify se neprovádějí bez výslovného souhlasu.


## Aktualizace 2026-11-06 — odstranění Firebase z původního klienta

- Z původního `frontend/legacy/index.html` byla odstraněna Firebase konfigurace včetně API klíče, Firebase URL, inicializace SDK a všech textových/identifikačních výskytů Firebase.
- Původní UI nyní inicializuje databázového klienta přes `window.ukazCloudflareDatabase` a `cloudflareReady`.
- Kompatibilitní klient byl přejmenován na `frontend/legacy/cloudflare-db-client.js`; komunikuje s Cloudflare databázovým Workerem a zachovává původní `db.ref` kontrakt, aby šlo zachovat existující obrazovky během postupného převodu na doménové API.
- Staging skript nyní nasazuje tuto pracovní větev a nahrazuje nový placeholder `__CLOUDFLARE_DB_URL__`.

**Co tato změna NEZNAMENÁ:** Firebase už není inicializován v původním klientovi, ale starý databázový datový model a část herní logiky v prohlížeči zatím zůstávají. Cloudflare kompatibilitní DB je migrační mezivrstva, nikoli konečný autoritativní backend. Následuje převod všech zápisů a herních operací na Worker/ Durable Objects, profilových dat na D1 a odstranění obecných `db.ref` operací. Žádné testy ani nasazení nebyly v rámci této změny spuštěny.
