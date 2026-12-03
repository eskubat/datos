#!/bin/bash
# Sondeo (tarea fuente-bizkaialde): convocatoria 2026/2027 de entregas dinerarias de Bizkaialde y su anuncio 3/2026
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
curl -sL -A "$UA" -o /tmp/p "https://bizkaialde.eus/es/info/entregas-dinerarias"
echo "=== [fuente-bizkaialde] enlaces 2026/2027"
grep -o -i -E 'href="[^"]+"[^<]{0,40}' /tmp/p | grep -v -E '\.(css|js|png|jpg|svg)' | grep -i -E 'images/info|2026|2027|convocatoria|anuncio' | sort -u | head -40
tr '\n' ' ' < /tmp/p | grep -o -E '.{0,300}2026/2027.{0,900}' | head -3
for u in $(grep -o -E 'href="[^"]+\.pdf"' /tmp/p | sed 's/href="//;s/"$//' | grep -i -E 'BOB/anuncio_2|2026|202627|_3|ANUNCIO_3|anuncio3' | sort -u | head -4); do
  case "$u" in http*) ;; *) u="https://bizkaialde.eus$u";; esac
  echo "=== [fuente-bizkaialde] $u"
  curl -sL -A "$UA" -o /tmp/f -w "HTTP %{http_code} %{content_type}\n" "$u"
  file /tmp/f | grep -q PDF && pdftotext -layout /tmp/f - | grep -v '^\s*$' | grep -i -E -B1 -A2 'plazo|euros|BOB|temporada|anuncio|solicitud' | head -60
done
