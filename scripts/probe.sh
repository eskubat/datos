#!/bin/bash
# Sondeo 2 (tarea fuente-udal-egoitza-gipuzkoa): lista de entidades de PortalV (Munigex) y catálogo
# de trámites de una entidad (entidad=53) y de la sede USC (ayto=71, Tolosa).
export LC_ALL=C.UTF-8
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
B="https://udal.egoitza.gipuzkoa.eus"
C=/tmp/ck
curl -sL -A "$UA" -c $C -b $C --max-time 40 "$B/PortalV/7.00/Seleccion.aspx?entidad=0" -o /tmp/sel.html
echo "=== Entidades"
grep -oE '<div class="ElementoAyto[^"]*"[^>]*>.{0,400}' /tmp/sel.html | sed -e 's/<[^>]*>/ /g; s/  */ /g' | head -5
grep -oE 'class="ElementoAyto[^"]*"' /tmp/sel.html | sort | uniq -c
grep -oE '<div class="ElementoAyto[^"]*".{0,600}' /tmp/sel.html | grep -v SinMunigex | grep -oE 'entidad=[0-9]+|>[^<>]{3,60}<' | tr '\n' ' ' | sed 's/entidad=/\n&/g' | head -80
echo
for u in "$B/PortalV/7.00/Default.aspx?entidad=53" "$B/PortalV/7.00/SolicitudesCategorias.aspx?IDCategoria=1" "$B/PortalV/7.00/Solicitudes.aspx" "$B/WAS/AYTO/USCServicioCiudadanoVer15WEB/home.do?ayto=71"; do
  echo "=== $u"
  curl -sL -A "$UA" -c $C -b $C --max-time 40 -w '\nHTTP %{http_code} %{url_effective}\n' "$u" -o /tmp/s.html | tail -1
  echo "bytes $(wc -c </tmp/s.html)"
  grep -oE '(href|action|onclick)="[^"]*"' /tmp/s.html | grep -viE '\.(css|png|gif|jpg|svg|ico|woff|js)"|www9|pegaso|^href="http://www\.' | sort -u | head -80
  sed -e 's/<script[^>]*>.*<\/script>//g; s/<[^>]*>/ /g' /tmp/s.html | tr -s ' \t\r\n' ' ' | grep -oiE '.{0,200}(subvenci|dirulaguntz|ayuda|beca|tr[aá]mite).{0,200}' | head -15
  echo
done
