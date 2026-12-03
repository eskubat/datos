#!/bin/bash
# Sondeo (tarea fuente-bizkaialde): plazo de la convocatoria 2026/2027 de entregas dinerarias de Bizkaialde (BOB 05/08/2026)
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
for u in "https://www.bizkaia.eus/lehendakaritza/Bao_bob/2026/08/05/I-903_cas.pdf" "https://bizkaialde.eus/es/info/entregas-dinerarias"; do
  echo "=== [fuente-bizkaialde] $u"
  curl -sL -A "$UA" -o /tmp/f -w "HTTP %{http_code} %{content_type} %{size_download}\n" "$u"
  if file /tmp/f | grep -q PDF; then pdftotext -layout /tmp/f - | grep -v '^\s*$' | head -150
  else grep -o -i 'href="[^"]*\(pdf\|convocatoria\)[^"]*"' /tmp/f | sort -u | head -40; sed 's/<[^>]*>/ /g' /tmp/f | grep -i -E 'plazo|2026|solicitud' | head -30; fi
done
