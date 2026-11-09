# Kompletní migrace původní hry — technický plán podle skutečného zdrojového kódu

Audit: 2026-11-03  
Zdroj: `/mnt/data/files/ukaz-co-vis-responsive.html`  
Velikost: 680 411 bajtů; SHA-256: `61ca2b57b93ac3719e16b7ef78bf3d44df8d3ae8de5ac0a29d2be79e6b834dbd`  
Inline aplikační JavaScript: 601 765 znaků; 162 deklarovaných funkcí.

> Tento dokument popisuje původní zdroj a migrační cíle. Není tvrzením, že je migrace hotová. Původní HTML zatím zůstává mimo pracovní frontend a současný `frontend/index.html` je jen dočasná Cloudflare testovací obrazovka.

## 1. Původní datová vrstva

Původní aplikace používá Firebase Realtime Database. V aplikačním skriptu bylo nalezeno 59 volání `db.ref` a následující operace:

| Operace | Počet |
|---|---:|
| push | 23 |
| remove | 21 |
| get | 17 |
| set | 14 |
| on | 13 |
| off | 10 |
| transaction | 6 |
| update | 4 |

Původní datové cesty (včetně dynamických částí):

- `rooms/{code}/meta`
- `rooms/{code}/players`
- `rooms/{code}/players/{playerId}`
- `rooms/{code}/hazards/{round}`
- `rooms/{code}/hazards/{round}/{attackerId}`
- `rooms/{code}/reactions`
- `rooms/{code}/votes/{voteRound}`
- `rooms/{code}/votes/{voteRound}/{playerId}`
- `rooms/{code}/drawGame/meta`, `players`, `strokes`, `guesses`
- `rooms/{code}/anagramGame/meta`, `players`, `guesses`
- `playerStats/{sanitizedPlayerName}`
- `.info/connected`

Samostatné online hry kreslení a přesmyček vytvářejí vlastní podstromy a samostatně poslouchají metadata, hráče, tahy/odhady. Tyto duplicity se při migraci sloučí do jednotného Durable Object room lifecycle.

## 2. Původní hlavní kvíz — pravidla, která musí zůstat zachována

- Host vytváří místnost, hráč vstupuje s přezdívkou a avatarem; místnost zobrazuje QR a sdílitelný odkaz.
- Host a hráči mají odlišné obrazovky a fáze hry; host sleduje odpovědi a automaticky odhalí otázku po odpovědi všech hráčů.
- Otázky se vybírají podle aktivních kategorií, poslední kategorie a již použitých klíčů; existují kombinované/vlastní kategorie.
- Hlasování o kategorii ukládá volbu každého hráče do `votes/{round}/{playerId}`; při remíze vybírá jednu z vedoucích kategorií náhodně.
- Tajná kategorie, rizikové body, finálové násobitele a duel finalistů jsou součástí metadat hry.
- Finále se připravuje několik kol před koncem; nejlepší dva hráči mohou být jediní oprávnění odpovídat v duelu.
- Pauza musí zachovat zbývající čas otázky; pokračování posune čas začátku o dobu pauzy.
- Moderátor může ukončit hru, přeskočit otázku a odhalit odpověď.
- Hráčské odpovědi zahrnují časové body, streak, power, druhou šanci, sabotáže a časové penalizace.
- Sabotáže používají oddělené hazard záznamy; reakce hráčů jsou samostatné události.
- Odveta/rematch propojuje starou a novou místnost.
- Výsledky aktualizují profilové statistiky, rekordy, počty výher, přesnosti, série a rivality.
- Odznaky/achievementy odemykají kosmetické odměny a případně sabotážní schopnosti.

## 3. Samostatné režimy

### Slepá mapa
- Solo hra s Leaflet mapou, kategoriemi, deseti koly, vzdáleností, body, výsledkovou obrazovkou a profilem v Síni slávy.
- Online varianta ukládá kategorii, cíl, odpovědi hráčů, fáze map_question/map_reveal/map_end.
- V nové architektuře se cíl nesmí posílat hráčům před odhalením; souřadnice tipů a bodování musí vyhodnotit server.

### Kreslení
- Samostatná lobby, rotace kreslíře, tajné zadání, 60 sekund, plátno, tahy, guma/vymazání, tipy, body kreslíři i hádajícímu a osm kol.
- Zadání je neveřejné pro ostatní hráče; tahy se přijímají pouze od aktuálního kreslíře.

### Přesmyčky
- Samostatná lobby, kategorie, zamíchaná písmena, 45 sekund, tipy, první správná odpověď, body a osm kol.
- Řešení nesmí být součástí veřejného stavu před odhalením.

## 4. Další původní funkce

- PWA a instalace, QR kód, avatar picker a odemykání avatarů.
- Zvukové efekty, fanfáry, reakce a vibrace.
- Síň slávy, hráčské statistiky, odznaky, achievementy, rivality.
- Import/export vlastních otázek a editor vlastních otázek.
- Kombo/streak, časové efekty, freeze challenge, flash, shuffle, štít, druhá šance a sabotáž.
- Responzivní rozhraní pro mobil, PC a TV.

## 5. Cílový Cloudflare kontrakt

Všechny zápisy musí být příkazy na Worker API, nikdy přímá mutace klientského stavu. Durable Object je autorita pro jednu místnost a všechny souběžné změny serializuje.

Doporučené doménové příkazy:
- room: create, join, leave, kick, reconnect, state, heartbeat, rematch
- host: start, pause, resume, skip, reveal, end, next
- quiz: submit-answer, vote-category, resolve-vote, activate-power, use-shield, second-chance, sabotage, react
- map: submit-map-guess, reveal-map-round
- drawing: submit-stroke, clear-canvas, submit-drawing-guess
- anagram: submit-anagram-guess
- content: custom-question-create/update/delete/import/export, category-settings
- profile: stats, leaderboard, badges, rivalry

Worker musí kontrolovat roli, fázi, aktuální kolo, časový limit, povolené cíle schopností, jedinečnost hlasů/odpovědí a idempotenci příkazů. Server drží správné odpovědi, tajné kategorie, cíle map, zadání kreslení/přesmyček a skóre. TV token má pouze read-only projekci stavu.

D1 je cílové úložiště profilů, statistik, žebříčků a vlastních otázek. Zápis výsledků musí být idempotentní (např. unique match ID); Durable Object nesmí být závislý na neověřené existenci D1. R2 je pro obrázky/avatar assety pouze pokud se skutečně používají. Provisioning těchto zdrojů není součástí této změny.

## 6. Migrační pořadí

1. Zmrazit původní HTML a jeho SHA-256; vytvořit obnovitelnou kopii v repozitáři.
2. Rozšířit Worker datový model o plnohodnotné původní herní fáze, nastavení, hráčské metriky a bezpečné projekce.
3. Portovat hlavní kvíz jako první: lobby, hlasování, otázky, odpovědi, schopnosti, riziko, pauza, moderátor, finále, duel, rematch.
4. Portovat profil/statistiky/achievementy a vlastní otázky.
5. Portovat slepou mapu včetně Leaflet UI a online multiplayeru.
6. Portovat kreslení a přesmyčky do jednotného room lifecycle.
7. Vrátit původní UI a design; nahradit pouze datovou vrstvu, nikoli zjednodušit produkt.
8. E2E testy: 2–8 klientů, host/TV, reconnect, souběžné odpovědi, timeout, útoky na role, tajné hodnoty, rematch a statistiky.
9. Až po schválení a ověření Cloudflare resources přepnout nasazení.

## 7. Release pravidla

- Původní HTML se nemaže ani nepřepisuje.
- Pracuje se ve větvi `backend/repair-v1`; PR #1 zůstává draft.
- Žádné produkční nasazení, migrace databází ani změna Netlify bez výslovného schválení.
- Funkce se označí za migrovanou až po testu chování a oprávnění, ne pouze po vytvoření tlačítka.
