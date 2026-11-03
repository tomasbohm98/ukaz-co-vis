# Rychlé spuštění nové platformy pro testování

Tento postup nasadí oddělené testovací prostředí s kompletním původním herním rozhraním:
- Cloudflare Worker: ukaz-co-vis-game-staging
- Cloudflare Pages: ukaz-co-vis-game-staging
- Samostatný Durable Object namespace pro staging Worker.
- Původní kompletní frontend, jehož Firebase SDK je nahrazeno Cloudflare kompatibilní databázovou vrstvou.
- Produkční web, produkční Worker a Firebase zůstanou beze změny.

## Požadavky

Windows PowerShell, Git, Node.js 20+ a přihlášení do Cloudflare přes Wrangler. Git musí mít přístup k soukromému repozitáři.

## Spuštění

V PowerShellu jednou stáhni pracovní větev (soukromý GitHub repozitář musí být přístupný přes Git Credential Manager):

    git clone --depth 1 --branch backend/repair-v1 https://github.com/tomasbohm98/ukaz-co-vis.git
    cd ukaz-co-vis

Ověř/přihlas Wrangler:

    npx wrangler login

Potom spusť:

    Set-ExecutionPolicy -Scope Process Bypass
    .\scripts\Deploy-Staging.ps1

Skript použije checkout větve backend/repair-v1, nasadí staging Worker, ověří /api/health, připraví frontend s automaticky nastavenou adresou API a publikuje testovací web na Cloudflare Pages.

## Aktuální rozsah testovací verze

Staging zpřístupní původní UI a jeho původní obrazovky/režimy, ale databázové operace už směřují do Cloudflare Durable Objects. Kompatibilní most podporuje čtení, zápis, aktualizace, mazání, push, value/child_added listenery a compare-and-set transakce. Některá původní pravidla a bodování stále běží v klientovi; tento most je určen jen k izolovanému testování, nikoli jako veřejná produkční bezpečnostní hranice.

## Důležité

- Používá se samostatný název Workeru i Pages projektu.
- Produkční Worker ani doména se tímto skriptem nemění.
- Skript nemigruje produkční data ani neprovádí změny Firebase/Netlify.
- Po spuštění lze testovat na uvedené URL; výpis a případné chyby poslouží k navázání dalších testů.

## Migrace trvalých statistik

Po nasazení legacy DB Workeru lze přenést hráčské profily a statistiky:

    .\scripts\Migrate-Firebase-Stats-To-Cloudflare.ps1 -CloudflareDbUrl "https://URL-LEGACY-DB.workers.dev"

Skript vytvoří lokální JSON zálohu, přenese každý profil samostatně a ověří počet. Firebase nemaže. Aktivní místnosti se záměrně nepřenášejí.

Podrobný stav a zbývající práce: [CLOUDFLARE-MIGRATION-CS.md](CLOUDFLARE-MIGRATION-CS.md).
