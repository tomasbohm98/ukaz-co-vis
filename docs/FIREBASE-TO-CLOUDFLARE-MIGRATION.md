# Historická data: Firebase → Cloudflare D1

Tento dokument se týká pouze jednorázového převodu historických dat. Firebase není součástí cílového běhu hry.

## Cílová architektura

- Trvalá data: Cloudflare D1.
- Aktivní místnosti: GameRoom Durable Objects.
- Pravidla a skóre: Cloudflare Game Worker.
- Frontend: explicitní doménové API, bez Firebase SDK a bez kompatibilního `db.ref()` klienta.

## Stav

- [x] Firebase SDK a konfigurace odstraněny z aktivního HTML.
- [x] Starý importer do dočasné kompatibilní databáze deaktivován; originál archivován v `backups/legacy/`.
- [ ] Frontend kompletně převeden z 55 výrazů `db.ref()` na herní API; poté odstranit kompatibilního klienta a starý DB Worker.
- [ ] D1 schéma a moduly pro profily, výsledky, statistiky a vlastní otázky sjednoceny a ověřeny.
- [ ] Připraven přímý Firebase → D1 importer s přesným mapováním zdrojových dat.
- [ ] Proveden dry-run a kontrola počtů, typů, duplicit a chybových záznamů.
- [ ] Historická data importována do staging D1 a ověřena.
- [ ] Dokončena integrační zkouška celé hry.
- [ ] Po samostatném schválení provedena poslední synchronizace a produkční cutover.

## Bezpečnost

Zdrojová Firebase se během vývoje nemaže ani neupravuje. Žádný import ani produkční změna se nespouští automaticky. Starý importer, který zapisoval do dočasné kompatibilní databáze, je deaktivovaný a nesmí se používat.