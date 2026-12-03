#!/bin/bash
# Sondeo (tarea fuente-centros-arte): convocatorias 2027 de Tabakalera y páginas de convocatorias de Azkuna Zentroa, Artium y BilbaoArte
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
txt() { sed -e 's/<script[^>]*>.*<\/script>//g' -e 's/<[^>]*>/ /g' | tr -s ' \t' ' ' | grep -v '^\s*$'; }
for u in https://www.tabakalera.eus/es/convocatoria-audiogile-berriak-2027 https://www.tabakalera.eus/es/convocatoria-2deo-serieak-2027; do
  echo "=== [fuente-centros-arte] $u"
  curl -sL -A "$UA" -o /tmp/p -w "HTTP %{http_code}\n" "$u"
  txt < /tmp/p | grep -i -E -A1 'plazo|fecha|hasta|euros|€|dotaci|destinatari|bases|inscrip|solicitud|requisit|abierta|cerrada|2026|2027' | head -70
  grep -o -E 'href="[^"]+\.pdf"' /tmp/p | sort -u | head -5
done
for u in https://www.tabakalera.eus/es/profesionales-de-la-cultura/ https://www.azkunazentroa.eus/es/convocatorias/ https://artium.eus/es/contratacion/becas-y-bolsas-de-trabajo https://bilbaoarte.eus/; do
  echo "=== [fuente-centros-arte] $u"
  curl -sL -A "$UA" -o /tmp/p -w "HTTP %{http_code} %{url_effective}\n" "$u"
  grep -o -i -E 'href="[^"]+"' /tmp/p | grep -i -E 'convoca|deialdi|beca|beka|residen|ayuda|bases|2027' | sort -u | head -30
  txt < /tmp/p | grep -i -E 'convocatoria|plazo|2027' | head -20
done
