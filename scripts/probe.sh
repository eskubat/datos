#!/bin/bash
# Sondeo (tarea capitales-donostia): buscar el listado de trámites y subvenciones de donostia.eus (Tramites.nsf y portal ataria)
# y qué enlaces de ayudas/convocatorias tienen sus páginas de catálogo?
BOT='Mozilla/5.0 (compatible; EskubatBot/0.1; +https://github.com/eskubat/datos)'
KW='subvenc\|ayuda\|diru\|laguntz\|beca\|bek\|convocator\|deialdi\|premio\|sari\|call\|appel\|grant'
sondea() {
  local TAREA="$1" U="$2"
  echo "=== [$TAREA] $U"
  curl -sS -L --max-time 30 -A "$BOT" -o /tmp/p.html -w "code=%{http_code} size=%{size_download} final=%{url_effective}\n" "$U" 2>&1 | tail -1
  if grep -q -i 'captcha\|cf-mitigated\|challenge-platform\|TSPD\|Just a moment' /tmp/p.html 2>/dev/null; then echo "AVISO: página de desafío anti-robots"; fi
  echo "-- título: $(grep -o -i '<title>[^<]*' /tmp/p.html | head -1 | cut -c8-120)"
  echo "-- enlaces con palabras de ayudas:"
  grep -o -i '<a [^>]*href="[^"]*"[^>]*>[^<]\{0,120\}' /tmp/p.html | sed 's/<a [^>]*href="\([^"]*\)"[^>]*>\s*/\1 | /' | grep -i "$KW" | sort -u | head -25
  echo "-- fechas en el texto:"
  sed 's/<[^>]*>/ /g' /tmp/p.html | tr -s ' \t\n' ' ' | grep -o -i '.\{0,80\}\(plazo\|epea\|hasta el\|deadline\|[0-9]\{1,2\}/[0-9]\{1,2\}/202[67]\)[^.]\{0,80\}' | head -6
}
sondea capitales-donostia "https://www.donostia.eus/info/udalinfo/Tramites.nsf/vTramites?OpenView&Count=200"
sondea capitales-donostia "https://www.donostia.eus/info/udalinfo/Tramites.nsf/vTramites?ReadViewEntries&Count=200"
sondea capitales-donostia "https://www.donostia.eus/info/udalinfo/Tramites.nsf/vTramites/A43A39D383760902C1258BFC002CE123?OpenDocument"
sondea capitales-donostia "https://www.donostia.eus/info/udalinfo/tramites.nsf/vTramites/A43A39D383760902C1258BFC002CE123"
sondea capitales-donostia "https://www.donostia.eus/ataria/es/web/udala/tramiteak"
sondea capitales-donostia "https://www.donostia.eus/ataria/es/tramites"
sondea capitales-donostia "https://www.donostia.eus/ataria/es/search?q=subvenciones"
sondea capitales-donostia "https://www.donostia.eus/info/udalinfo/Tramites.nsf/vwTramitesSubvenciones?OpenView"
