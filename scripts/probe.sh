#!/bin/bash
# Sondeo (tarea fuente-camaras-comercio): ¿se puede leer el listado de trámites de sede.camara.es
# (Bilbao, Gipuzkoa, Álava) y hay algún programa 2027 abierto (InnoCámaras, Xpande, TICCámaras, MOB, ciberseguridad)?
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
for s in bilbao gipuzkoa alava araba; do
  for p in "sede/$s" "sede/$s/tramites"; do
    u="https://sede.camara.es/$p"
    echo "=== $u"
    curl -sL -A "$UA" --retry 1 --max-time 60 -w '\nHTTP %{http_code} %{url_effective}\n' "$u" -o /tmp/s.html | tail -1
    echo "bytes $(wc -c </tmp/s.html)"
    grep -oE 'href="[^"]*tramites/TR[0-9]+[^"]*"' /tmp/s.html | sort -u | head -40
    sed -e 's/<[^>]*>/ /g' /tmp/s.html | tr -s ' \t' ' ' | grep -iE 'plazo|convocatoria|2027|abiert|innoc|xpande|tic|ciberseg|comercio' | head -40
  done
done
