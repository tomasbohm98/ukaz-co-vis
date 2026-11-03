# Jednotné vydání — kompletní přesun Ukaž co víš

## Produktový cíl

Výsledkem bude jedna aplikace a jedna nasazovací jednotka. Hráč nebude přepínat mezi několika samostatnými testovacími weby. Všechny režimy poběží pod jedním rozhraním a společným room/player modelem.

### Co bude součástí jednoho vydání

1. **Nová aplikace:** postavit nové jednotné rozhraní pro mobil, PC a TV. Z původní hry převzít a znovu implementovat všechny požadované funkce a pravidla; nepřebírat starou aplikaci jako základ.
2. **Jeden backend:** Cloudflare Worker jako API a Durable Object jako autorita jedné herní místnosti.
3. **Všechny režimy:** hlavní kvíz, Bomba, Slepá mapa, Kreslení a Přesmyčky.
4. **Úplná pravidla:** kategorie a tajná kategorie, vlastní otázky, risk, schopnosti, sabotáž, finále/duel, rematch, moderace, výsledky.
5. **Společné profily:** statistiky, rekordy, rivality, achievementy a žebříčky.
6. **Jedno nasazení:** statický frontend a Worker vydané jako jeden verzovaný release, s rollbackem na předchozí stabilní verzi.

## Architektura cílového balíku

- `frontend/`: nové jednotné UI a Cloudflare API adaptér; žádné přímé Firebase mutace ani závislost na starém frontendu.
- `worker/`: autentizace, room lifecycle, pravidla, skórování, časovače, bezpečná projekce stavu.
- Durable Objects: autoritativní živý stav místností a serializace souběžných akcí.
- D1: trvalé profily, dokončené zápasy, statistiky, vlastní otázky a žebříčky.
- R2 pouze pro assety, pokud budou skutečně potřeba.
- Testy: unit, integrační, browser E2E a více klientů.

D1/R2 a produkční zdroje zatím nejsou ověřené ani provisionované. Jejich nasazení musí navazovat na kontrolu skutečného Cloudflare účtu a existujících migrací.

## Jak se vyhneme „postupnému vydávání“

Vývoj a testování musí probíhat po modulech, protože jinak nelze bezpečně ověřit pravidla a souběžné chování. **Uživatelům ale nevydáme neúplné moduly.** Všechny moduly se spojí do jedné release větve a do jedné akceptační sady. Produkční přepnutí nastane až tehdy, když projde celý produkt jako celek.

## Povinné podmínky před přepnutím

- Původní zdroj byl analyzován a slouží pouze jako specifikace funkcí; nová aplikace na něm není runtime závislá.
- Všechny původní obrazovky a herní funkce mají Cloudflare ekvivalent.
- Frontend neobsahuje autoritativní skóre, tajné odpovědi ani cíle.
- TV token je read-only; role, fáze, čas, cíle a skóre kontroluje server.
- Otestováno 2–8 hráčů, host, TV, reconnect, výpadek, timeout, rematch a souběžné příkazy.
- D1 zápisy jsou idempotentní; Durable Object a databázové migrace jsou ověřené.
- Je připraven rollback a smoke test po nasazení.

## Release pravidla

- Vývoj probíhá na `backend/repair-v1`; PR #1 zůstává draft.
- Žádné produkční přepnutí, deploy ani nevratná databázová migrace bez výslovného schválení.
- Nová platforma se připravuje jako cílová aplikace. Produkční doména se přepne na novou verzi až po dokončení akceptačních testů; starý frontend se nebude používat jako součást nového produktu.
- Procento migrace se počítá podle skutečně hotových a ověřených funkcí včetně UI, ne podle počtu vytvořených endpointů.
