# RETIRED — DO NOT RUN
# This deployment script provisions the temporary generic Realtime-DB
# compatibility Worker. The finished game must use the domain API backed by
# GameRoom Durable Objects and D1. Deploying this bridge would prolong the
# migration and create infrastructure that must later be removed.
#
# The historical script is preserved at:
# backups/legacy/Deploy-Staging.ps1
#
# A replacement staging deployment script will be enabled after the frontend
# no longer uses db.ref() and the D1 schema/API integration is complete.

$ErrorActionPreference = 'Stop'
throw @'
Tento staging deploy je zamerne deaktivovany.
Nasazoval docasny kompatibilni databazovy Worker.
Nejdřív dokonči přímé napojení frontendu na herní Cloudflare API a D1.
Tento skript nespouštěj a nic nenasazuje.
'@
