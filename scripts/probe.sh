#!/bin/bash
# Sondeo (tarea fuente-udal-egoitza-gipuzkoa): ¿qué ayuntamientos usan la sede compartida
# udal.egoitza.gipuzkoa.eus (parámetro De=<código INE>10) y tiene una lista de trámites/ayudas legible?
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
B="https://udal.egoitza.gipuzkoa.eus"
for u in "$B/?De=07110" "$B/WAS/AYTO/USCServicioCiudadanoVer15WEB/home.do?De=CA071126993" "$B/WAS/AYTO/USCServicioCiudadanoVer15WEB/segundaPag.do" "$B/PortalV/7.00/Default.aspx" "$B/PortalV/7.00/SolicitudesCategorias.aspx?IDCategoria=1"; do
  echo "=== $u"
  curl -sL -A "$UA" -c /tmp/ck -b /tmp/ck --max-time 40 -w '\nHTTP %{http_code} %{url_effective}\n' "$u" -o /tmp/s.html | tail -1
  echo "bytes $(wc -c </tmp/s.html)"
  grep -oE '<title>[^<]*' /tmp/s.html | head -2
  grep -oE '(href|action|src)="[^"]*"' /tmp/s.html | grep -viE '\.(css|png|gif|jpg|svg|ico|woff)' | sort -u | head -60
  sed -e 's/<[^>]*>/ /g' /tmp/s.html | tr -s ' \t\r\n' ' ' | cut -c1-1500
  echo
done
echo "=== Municipios (De=NNN10)"
for n in $(seq -w 1 95); do
  n3=$(printf '%03d' $((10#$n)))
  r=$(curl -sL -A "$UA" --max-time 20 -w ' HTTP %{http_code} %{url_effective}' "$B/?De=${n3}10" -o /tmp/m.html)
  t=$(grep -oE '<title>[^<]*' /tmp/m.html | head -1 | cut -c8-100)
  h=$(sed -e 's/<[^>]*>/ /g' /tmp/m.html | tr -s ' \t\r\n' ' ' | grep -oiE '[A-Za-zÀ-ÿ-]+(ko|go) udala|ayuntamiento de [A-Za-zÀ-ÿ-]+' | head -1)
  echo "$n3 | $(wc -c </tmp/m.html) | $t | $h |$r"
  sleep 1
done
