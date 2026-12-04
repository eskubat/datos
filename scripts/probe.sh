#!/bin/bash
# Sondeo 8 (tarea centros-arte-seguimiento): plazo de Audiogile Berriak 2027 (Tabakalera/EITB), residencias de Azkuna Zentroa y becas de Artium
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
txt(){ sed -e 's/<script[^>]*>.*<\/script>//g' -e 's/<[^>]*>/ /g' | tr -s ' \t' ' ' | grep -v '^\s*$'; }
which pdftotext >/dev/null || (sudo apt-get -qq update && sudo apt-get -qq install -y poppler-utils >/dev/null)
u="https://cms.tabakalera.eus/sites/default/files/2026-11/audiogile_berriak_2027_eitb-tbk_elebidun_oinarriak__0.pdf"
echo "=== [audiogile] $u"
curl -sL -A "$UA" --max-time 60 -w 'HTTP %{http_code}\n' "$u" -o /tmp/a.pdf
pdftotext -layout /tmp/a.pdf - 2>/dev/null | tr -s ' ' | grep -inE 'plazo|epe|inscrip|izen|hasta|arte|diciembre|abendua|enero|urtarrila|2027|€|euro|dirulaguntza|premio|sari|requisit|baldintz' | cut -c1-300 | head -80
echo "=== [azkuna] wp-json residencia"
curl -sL -A "$UA" --max-time 60 'https://www.azkunazentroa.eus/es/wp-json/wp/v2/residencia?per_page=20&_fields=id,date,link,title' | head -c 4000; echo
for u in "https://www.artium.eus/es/wp-json/wp/v2/pages?search=beca&_fields=id,link,title,modified" "https://www.artium.eus/eu/wp-json/wp/v2/pages?search=beka&_fields=id,link,title,modified" "https://www.artium.eus/es/wp-json/wp/v2/posts?search=convocatoria&per_page=10&_fields=id,date,link,title"; do
  echo "=== [artium] $u"
  curl -sL -A "$UA" --max-time 60 -w '\nHTTP %{http_code}\n' "$u" | head -c 3000; echo
done
