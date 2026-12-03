#!/bin/bash
# Sondeo 3 (tarea fuente-centros-arte): texto de las bases 2027 de Audiogile Berriak y 2deo serieak (Tabakalera)
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
which pdftotext >/dev/null || (sudo apt-get update -qq >/dev/null 2>&1; sudo apt-get install -y -qq poppler-utils >/dev/null 2>&1)
for u in https://cms.tabakalera.eus/sites/default/files/2026-11/audiogile_berriak_2027_eitb-tbk_elebidun_oinarriak__0.pdf https://cms.tabakalera.eus/sites/default/files/2026-11/2deo_serieak_2027_bases_de_la_convocatoria_0.pdf; do
  echo "=== [fuente-centros-arte] $u"
  curl -sL -A "$UA" -o /tmp/f "$u"
  pdftotext -layout /tmp/f - | grep -v '^\s*$' | tr -s ' ' | cut -c1-140 | head -170
done
