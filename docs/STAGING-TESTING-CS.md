# Nejrychlejší příprava Windows PC — Ukaž co víš

## Co je potřeba
- Windows 10/11
- Git for Windows
- Node.js 20 nebo novější (doporučeno aktuální LTS)
- účet Cloudflare s přístupem k projektu
- přístup do soukromého GitHub repozitáře přes Git Credential Manager

Docker není pro tuto fázi potřeba. Wrangler používá Cloudflare přímo.

## Jediný přípravný skript

Otevři PowerShell a spusť:

```powershell
git clone --branch migration/server-authoritative-engine-2026-11-07 --depth 1 https://github.com/tomasbohm98/ukaz-co-vis.git "$HOME\UkazCoVis"
cd "$HOME\UkazCoVis"
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\Pripravit-PC-a-D1.ps1
```

Skript:
1. ověří Git a Node.js,
2. stáhne nebo bezpečně aktualizuje aktuální server-authoritative větev,
3. ověří přihlášení do Cloudflare a případně otevře autorizaci v prohlížeči,
4. vytvoří staging D1 databázi, pokud ještě neexistuje,
5. doplní její skutečné ID do konfigurace,
6. aplikuje SQL migrace a ověří vytvořené tabulky.

Pokud už projekt máš v jiné složce, spusť skript s parametrem:
```powershell
.\scripts\Pripravit-PC-a-D1.ps1 -ProjectPath "D:\Tvoje\UkazCoVis"
```

Skript nic nenasazuje do produkce a nemaže Firebase.

## Nastavení Netlify

Produkční deploy musí používat větev `migration/server-authoritative-engine-2026-11-07` (po sloučení oprav se do ní dostanou všechny změny). V Netlify nastav proměnnou prostředí `CLOUDFLARE_API_URL` na HTTPS základní URL nasazeného Workeru, například `https://ukaz-co-vis-game.<tvuj-subdomain>.workers.dev`. `netlify.toml` při buildu URL bezpečně vloží do statického klienta. Bez této proměnné build záměrně skončí chybou místo nasazení nefunkčního klienta.

## Co se zatím nespouští
Nespouštěj starý `Deploy-Staging.ps1`. Ten patří k původní přechodné databázové vrstvě a není součástí finální architektury. Herní Worker zatím potřebuje dokončit D1 repository/API napojení; samotné vytvoření D1 databáze ještě nepřepíná frontend ani herní data.

## Když se něco zastaví
Zkopíruj celý červený výpis PowerShellu. Nikam neposílej Cloudflare API tokeny, hesla ani privátní klíče. Přihlašování probíhá přes oficiální Wrangler okno.
