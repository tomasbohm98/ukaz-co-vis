# Stav migrace Ukaž co víš — Cloudflare

> **Aktuální stav: migrace není dokončená.** Tento dokument nahrazuje starý postup s obecným kompatibilním databázovým Workerem. Firebase SDK už není načítán aktivním frontendem, ale aktivní UI stále obsahuje 55 výrazů `db.ref()`, které jsou dočasně obsluhovány kompatibilní vrstvou. To není cílová architektura.

## Cílová architektura

- Cloudflare Worker: veřejné API, validace, oprávnění a autoritativní herní pravidla.
- Durable Objects: stav místností, hráči, živé herní režimy a synchronizace.
- D1: profily, výsledky, statistiky, rivality, achievementy a vlastní otázky.
- Frontend: pouze explicitní API příkazy; žádné `db.ref()`, Firebase SDK ani obecná key-value databázová vrstva.

## Co je aktuálně hotové

- Původní kompletní UI je zachováno v `frontend/legacy/index.html`.
- Firebase SDK a konfigurace jsou z aktivního HTML odstraněny.
- Cloudflare Worker, identita hráče a základní API existují.
- Historický původní HTML soubor zůstává pouze v `backups/original-game/` a není určen k nasazení.
- Starý importer statistik a starý staging deploy byly deaktivovány, protože mířily do dočasné kompatibilní databáze. Jejich původní podoba je archivována v `backups/legacy/`.

## Co zbývá

1. Přepsat všech 55 výrazů `db.ref()` v aktivním UI na doménové Cloudflare API a poté odstranit kompatibilního klienta i starý DB Worker.
2. Dokončit serverové akce a synchronizaci pro kvíz, slepou mapu, kreslení, přesmyčky, bombu, hlasování, reakce a moderátorské funkce.
3. Dokončit D1 schéma a API pro profily, výsledky, statistiky, rivality a vlastní otázky.
4. Připravit nový přímý import historických statistik do D1 s dry-run reportem, zálohou, validací a idempotencí.
5. Ověřit kompletní hru na stagingu včetně více zařízení a obnovy spojení.
6. Teprve po ověření a samostatném schválení provést produkční přepnutí a odpojit původní databázi.

## Bezpečnostní hranice

Žádný produkční deploy, import dat, změna pravidel zdrojové databáze ani mazání zdrojových dat se tímto postupem neprovádí. Staré skripty pro kompatibilní databázi jsou záměrně deaktivované. Testy se spustí až v závěrečné integrační fázi podle zadání projektu.