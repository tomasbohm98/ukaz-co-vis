# RETIRED — DO NOT RUN
# This script uploaded Firebase playerStats into the temporary generic
# Cloudflare Realtime-DB compatibility Worker. That is not the target schema.
# The final migration must import validated records directly into D1 using
# explicit schema mapping, dry-run reporting, backups and idempotent writes.
# The original script is preserved at:
# backups/legacy/Migrate-Firebase-Stats-To-Cloudflare.ps1

$ErrorActionPreference = 'Stop'
throw @'
Tento importer je zastaraly a zamerne deaktivovany.
Nahraval statistiky do docasne kompatibilni databaze, nikoli do cilove D1.
Nepouzivej jej. Nejprve musi vzniknout a byt otestovan primy Firebase -> D1 importer.
Zdrojova data nebyla timto souborem zmenena.
'@
