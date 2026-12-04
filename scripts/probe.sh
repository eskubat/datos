#!/bin/bash
# Sondeo 6 (tarea fuente-eurorregion-naen): euroregio.eu es la Eurorregión Pirineos-Mediterráneo; la de Nueva Aquitania-Euskadi-Navarra está en euroregion-naen.eu
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
txt(){ sed -e 's/<[^>]*>/ /g' | tr -s ' \t' ' ' | grep -v '^\s*$'; }
for u in "https://www.euroregion-naen.eu/es/" "https://www.euroregion-naen.eu/es/convocatorias/" "https://www.euroregion-naen.eu/fr/appels-a-projets/"; do
  echo "=== [naen2] $u"
  curl -sL -A "$UA" --max-time 60 -w '\nHTTP %{http_code} %{url_effective}\n' "$u" -o /tmp/p.html | tail -1
  grep -oE 'href="[^"]*(appel|call|convoc|deialdi|aap|apc|subvenc|ayuda|beca|premio|prix)[^"]*"' /tmp/p.html | sort -u | head -50
  txt < /tmp/p.html | grep -iE 'abiert|ouvert|plazo|date limite|hasta el|jusqu|2026|2027' | cut -c1-250 | head -40
done
for t in pages posts; do
  echo "=== [naen2] wp-json $t"
  curl -sL -A "$UA" --max-time 60 "https://www.euroregion-naen.eu/wp-json/wp/v2/$t?per_page=30&orderby=modified&_fields=modified,link,title" \
   | node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{try{for(const x of JSON.parse(s))console.log(x.modified,x.link,"|",x.title&&x.title.rendered)}catch(e){console.log("error",s.slice(0,200))}})'
done
