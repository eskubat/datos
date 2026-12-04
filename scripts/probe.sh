#!/bin/bash
# Sondeo 7 (tarea fuente-eurorregion-naen): bases y plazo del Premio del Documental Eurorregional 2027 y de Innovación eurorregional / premio audiovisual
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
txt(){ sed -e 's/<script[^>]*>.*<\/script>//g' -e 's/<[^>]*>/ /g' | tr -s ' \t' ' ' | grep -v '^\s*$'; }
for u in "https://www.euroregion-naen.eu/es/articulos/punto-de-vista-acoge-el-premio-del-documental-eurorregional-2027-candidaturas-abiertas/" "https://www.euroregion-naen.eu/es/premio-audiovisual-eurorregional/" "https://www.euroregion-naen.eu/es/proyectos/convocatoria-de-proyectos-innovacion/"; do
  echo "=== [naen3] $u"
  curl -sL -A "$UA" --max-time 60 -w '\nHTTP %{http_code} %{url_effective}\n' "$u" -o /tmp/p.html | tail -1
  grep -oE 'href="[^"]*\.(pdf|docx?)"|href="[^"]*(bases|reglamento|inscrip|formulario|punto|festival)[^"]*"' /tmp/p.html | sort -u | head -30
  awk '/<main|<article/{f=1} f' /tmp/p.html | txt | grep -vE '^\s*(\{|var |function)' | cut -c1-400 | head -70
done
