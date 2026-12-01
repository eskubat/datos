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
for U in https://www.donostia.eus/es/catalogo-tramites https://www.donostia.eus/es/servicios/subvenciones/convocatoria-2026/euskara https://www.donostia.eus/es/servicios/ayudas-municipales; do
  echo "=== [capitales-donostia] $U"
  curl -sS -L --max-time 30 -A "$BOT" -o /tmp/p.html -w "code=%{http_code} size=%{size_download}\n" "$U"
  echo "-- enlaces:"; grep -o -i '<a [^>]*href="[^"]*"[^>]*>[^<]\{0,120\}' /tmp/p.html | sed 's/<a [^>]*href="\([^"]*\)"[^>]*>\s*/\1 | /' | grep -v 'update_language\|^#' | sort -u | grep -i "$KW\|tramit\|subven\|plazo" | head -50
  echo "-- texto:"; sed 's/<script[^>]*>.*<\/script>//g; s/<[^>]*>/ /g' /tmp/p.html | tr -s ' \t\n' ' ' | grep -o -i '.\{0,200\}\(plazo\|solicitud\|abierto\|cerrado\)[^|]\{0,200\}' | head -15 | cut -c1-400
  echo "-- clases:"; grep -o 'class="[^"]*\(tramit\|card\|estado\|plazo\|item\)[^"]*"' /tmp/p.html | sort | uniq -c | sort -rn | head -15
done
