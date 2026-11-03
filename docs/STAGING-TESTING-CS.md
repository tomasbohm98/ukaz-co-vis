# Rychlé spuštění nové platformy pro testování

Tento postup nasadí oddělené testovací prostředí:
- Cloudflare Worker: ukaz-co-vis-game-staging
- Cloudflare Pages: ukaz-co-vis-game-staging
- Samostatný Durable Object namespace pro staging Worker.
- Testovací frontend s automaticky nastavenou adresou staging API.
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

Staging zpřístupní současný Cloudflare backend a testovací UI. Obsahuje základní online flow a pět režimů v různé míře rozpracovanosti. Není to ještě plnohodnotná migrace všech původních schopností, finále, statistik a všech obrazovek. Samotné nasazení stagingu tyto funkce nedoplní.

## Důležité

- Používá se samostatný název Workeru i Pages projektu.
- Produkční Worker ani doména se tímto skriptem nemění.
- Skript nemigruje produkční data ani neprovádí změny Firebase/Netlify.
- Po spuštění lze testovat na uvedené URL; výpis a případné chyby poslouží k navázání dalších testů.
