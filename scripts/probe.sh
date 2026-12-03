#!/bin/bash
# Sondeo 2 (tarea fuente-centros-arte): bases 2027 de Tabakalera, convocatorias de Azkuna Zentroa, BilbaoArte y Artium
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
for u in https://cms.tabakalera.eus/sites/default/files/2026-11/audiogile_berriak_2027_eitb-tbk_elebidun_oinarriak__0.pdf https://cms.tabakalera.eus/sites/default/files/2026-11/2deo_serieak_2027_bases_de_la_convocatoria_0.pdf; do
  echo "=== [fuente-centros-arte] $u"
  curl -sL -A "$UA" -o /tmp/f -w "HTTP %{http_code} %{content_type}\n" "$u"
  pdftotext -layout /tmp/f - | grep -v '^\s*$' | cut -c1-110 | head -150
done
echo "=== [fuente-centros-arte] azkuna"
curl -sL -A "$UA" -o /tmp/p "https://www.azkunazentroa.eus/es/convocatorias/"
grep -o -E '"(title|titulo|slug|uri|url|link|fecha[A-Za-z_]*|date[A-Za-z_]*|deadline[A-Za-z_]*)":"[^"]{1,200}"' /tmp/p | sort -u | head -80
grep -o -E 'azkunazentroa\.eus/(es|wp-content)/[^"\\ ]{5,160}' /tmp/p | grep -i -E 'convoca|bases|residen|babestu|lanean|2027' | sort -u | head -30
echo "=== [fuente-centros-arte] bilbaoarte convocatorias"
curl -sL -A "$UA" -o /tmp/p "https://bilbaoarte.eus/convocatorias/"
sed -e 's/<[^>]*>/ /g' /tmp/p | tr -s ' \t' ' ' | grep -v '^\s*$' | grep -i -E -A1 'convocatoria|plazo|beca|ayuda|2027|bases' | cut -c1-300 | head -50
grep -o -E 'href="[^"]+"' /tmp/p | grep -i -E 'convoca|bases|beca|ayuda|\.pdf' | sort -u | head -20
echo "=== [fuente-centros-arte] artium"
curl -sL -A "$UA" -o /tmp/p -w "HTTP %{http_code} %{size_download}\n" "https://artium.eus/es/contratacion/becas-y-bolsas-de-trabajo"
sed -e 's/<[^>]*>/ /g' /tmp/p | tr -s ' \t' ' ' | grep -v '^\s*$' | grep -i -E 'beca|convoca|plazo|2026|2027' | cut -c1-300 | head -30
grep -o -E 'href="[^"]+"' /tmp/p | grep -i -E 'beca|convoca|bases|\.pdf' | sort -u | head -20
