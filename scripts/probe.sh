#!/bin/bash
# Sondeo (tarea oarsoaldea-catalogo): filas de la tabla de ayudas de dirulaguntzak.oarsoaldea.eus (título, convocante, plazo, enlace)
BOT='Mozilla/5.0 (compatible; EskubatBot/0.1; +https://github.com/eskubat/datos)'
for U in "https://dirulaguntzak.oarsoaldea.eus/es/laguntzak/taula/aurten" "https://dirulaguntzak.oarsoaldea.eus/eu/laguntzak/taula"; do
  echo "=== [oarsoaldea-catalogo] $U"
  curl -sS -L --max-time 40 -A "$BOT" -o /tmp/t.html -w "code=%{http_code} size=%{size_download}\n" "$U"
  echo "-- paginación:"; grep -o 'href="[^"]*page=[0-9]*[^"]*"' /tmp/t.html | sort -u | head -10
  echo "-- filas:"
  tr '\n' ' ' < /tmp/t.html | sed 's/<tr/\n<tr/g' | grep '^<tr' | while read -r R; do
    L=$(echo "$R" | grep -o 'href="[^"]*"' | head -2 | tr '\n' ' ')
    T=$(echo "$R" | sed 's/<[^>]*>/ | /g' | tr -s ' |' | sed 's/^[ |]*//' | cut -c1-260)
    echo "$T :: $L"
  done | head -250
done
