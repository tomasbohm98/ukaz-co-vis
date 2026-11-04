# Firebase → finální Cloudflare databáze

> **Tento dokument nahrazuje původní postup přes Legacy DB.** Nepoužívej starý postup s endpointem `/db/` a nepouštěj původní importer do Legacy Durable Object. Cílovým úložištěm je D1 podle `docs/FINAL-DATABASE-ARCHITECTURE.md`.

## Cíl

- Trvalá data: Cloudflare D1, schéma `worker/migrations/0001_initial.sql`.
- Aktivní herní místnosti: GameRoom Durable Objects.
- Pravidla a skóre: Cloudflare Game Worker.
- Firebase zůstává pouze zdrojem historických dat do dokončení přímého importu.

## Aktuální stav

- [x] Finální relační schéma D1 připraveno.
- [x] Staging Worker má deklarovanou vazbu `DB`.
- [ ] V Cloudflare vytvořit D1 databázi `ukaz-co-vis-staging` a vložit skutečné database ID do `worker/wrangler.staging.toml`.
- [ ] Aplikovat migraci SQL na staging D1.
- [ ] Převést Worker na D1 repository operace pro profily, statistiky, výsledky, rivality a vlastní otázky.
- [ ] Zavést idempotentní uložení výsledku a připsání statistik po dokončení hry.
- [ ] Připravit přímý Firebase → D1 importér včetně mapování skutečné struktury zdrojových dat.
- [ ] Exportovat vlastní otázky z každého prohlížeče, kde jsou uloženy v localStorage, a importovat je do D1.
- [ ] Přepojit frontend na herní API a odstranit závislost na Firebase bridge.
- [ ] Ověřit všechny herní režimy, více zařízení, restart Workeru a opakované požadavky.
- [ ] Provést poslední synchronizaci a teprve poté samostatně schválit odpojení Firebase.

## Bezpečnost

Žádný import ani změna produkce se tímto dokumentem nespouští. Zdrojová Firebase se nemaže a její pravidla se nemění. Produkční přepnutí se provede až po ověřeném staging testu a výslovném schválení.
