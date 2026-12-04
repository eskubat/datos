#!/bin/bash
# Sondeo 5 (tarea fuente-eurorregion-naen): ¿qué convocatorias tiene abiertas la Eurorregión Nueva Aquitania-Euskadi-Navarra?
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
txt(){ sed -e 's/<script[^>]*>.*<\/script>//g' -e 's/<[^>]*>/ /g' | tr -s ' \t' ' ' | grep -v '^\s*$'; }
for u in "https://euroregio.eu/es/convocatorias-euroregionales/ayudas-y-subvenciones/" \
         "https://euroregio.eu/convocatories-euroregionals/ajuts-i-subvencions" \
         "https://euroregio.eu/en/" ; do
  echo "=== [naen] $u"
  curl -sL -A "$UA" --max-time 60 -w '\nHTTP %{http_code} %{url_effective}\n' "$u" -o /tmp/p.html | tail -1
  grep -oE 'href="[^"]*(appel|call|convoc|ajut|ayuda|deialdi|aap|apc|projet|proyect)[^"]*"' /tmp/p.html | sort -u | head -60
  txt < /tmp/p.html | grep -iE 'abiert|obert|ouvert|open|plazo|termini|date limite|deadline|hasta|jusqu|202[67]' | head -60
done
for t in pages posts; do
  echo "=== [naen] wp-json $t"
  curl -sL -A "$UA" --max-time 60 "https://euroregio.eu/wp-json/wp/v2/$t?per_page=40&orderby=modified&_fields=id,date,modified,link,title" \
   | node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{try{for(const x of JSON.parse(s))console.log(x.modified,x.link,"|",x.title&&x.title.rendered)}catch(e){console.log("error",s.slice(0,300))}})'
done
for q in appel convocatoria deialdia call; do
  echo "=== [naen] wp-json search $q"
  curl -sL -A "$UA" --max-time 60 "https://euroregio.eu/wp-json/wp/v2/search?search=$q&per_page=30" \
   | node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{try{for(const x of JSON.parse(s))console.log(x.subtype,x.url,"|",x.title)}catch(e){console.log("error",s.slice(0,300))}})'
done
