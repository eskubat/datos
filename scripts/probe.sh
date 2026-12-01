#!/bin/bash
# Sondeo (tarea sondeo-tareas-bloqueadas): ¿llega GitHub Actions a las webs de las tareas bloqueadas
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
sondea capitales-bilbao https://www.bilbao.eus/
sondea capitales-bilbao "https://www.bilbao.eus/cs/Satellite?c=Page&cid=3000075248&language=es&pageid=3000075248&pagename=Bilbaonet%2FPage%2FBIO_Listado"
sondea capitales-bilbao https://www.bilbao.eus/es/ayudas-y-subvenciones
sondea capitales-bilbao https://www.bilbaoekintza.eus/es/ayudas
sondea capitales-donostia https://www.donostia.eus/
sondea capitales-donostia https://www.donostia.eus/home.nsf/0/subvenciones
sondea capitales-donostia https://www.donostia.eus/ataria/es/web/ciudadania/subvenciones
sondea oarsoaldea-catalogo https://dirulaguntzak.oarsoaldea.eus/
sondea bizkaia-repara https://www.bizkaia.eus/es/bizkaiarepara
sondea fuente-bizkaialde https://bizkaialde.eus/es/info/entregas-dinerarias
sondea fuente-museos-bilbao https://bilbaomuseoa.eus/museo/transparencia/empleo
sondea fuente-museos-bilbao https://www.guggenheim-bilbao.eus/en/employment-and-internships/basque-artist-program
sondea fuente-centros-arte https://www.tabakalera.eus/es/profesionales-de-la-cultura/
sondea fuente-centros-arte https://www.azkunazentroa.eus/
sondea fuente-centros-arte https://bilbaoarte.eus/web/
sondea fuente-centros-arte https://artium.eus/en/contratacion/scholarships-and-job-exchanges
sondea fuente-fundacion-once https://becas.fundaciononce.es
sondea fuente-fundacion-mutua https://www.fundacionmutua.es
sondea fuente-fundacion-endesa https://www.fundacionendesa.org
sondea fuente-fundacion-banco-sabadell https://www.fundacionbancosabadell.com
sondea fuente-fundacion-sepi https://www.fundacionsepi.es/indice.asp
sondea fuente-fundacion-carasso https://www.fondationcarasso.org/es/convocatorias/convocatorias/
sondea fuente-eit-food https://www.eitfood.eu/open-calls
sondea fuente-eurorregion-naen https://euroregio.eu/
