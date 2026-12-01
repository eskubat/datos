#!/bin/bash
# Sondeo: portada nueva del BOB (tarea bob-portada-rota): ¿dónde está ahora el enlace al último sumario?
BOT='Mozilla/5.0 (compatible; EskubatBot/0.1; +https://github.com/eskubat/datos)'
echo "== portada https://www.bizkaia.eus/es/bob"
curl -sS -L --max-time 30 -A "$BOT" -o /tmp/p.html -w "code=%{http_code} size=%{size_download} final=%{url_effective}\n" https://www.bizkaia.eus/es/bob
grep -o -i '[^"'"'"' ]*\(bao_bob\|sumario\|BOB-20\|\.pdf\)[^"'"'"' <]*' /tmp/p.html | sort -u | head -60
echo "== enlaces de la portada"
grep -o 'href="[^"]*"' /tmp/p.html | sort -u | grep -i 'bob\|bolet\|sumar\|aldizkari' | head -60
echo "== fragmento con 2026"
grep -o -i '.\{0,200\}BOB.\{0,200\}' /tmp/p.html | head -20
echo "== sumarios 220-235 (meses 11 y 12, http y https)"
for N in $(seq 220 235); do
  for MM in 11 12; do
    for P in http https; do
      U="$P://www.bizkaia.eus/lehendakaritza/Bao_bob/Sumario/2026/$MM/BOB-2026a${N}s.pdf"
      C=$(curl -sS -L -o /tmp/s.pdf --max-time 20 -A "$BOT" -w '%{http_code} %{size_download} %{url_effective}' "$U")
      echo "$N $MM $P $C $(head -c 5 /tmp/s.pdf | tr -dc 'A-Za-z%-')"
    done
  done
done
echo "== otras portadas"
for U in https://www.bizkaia.eus/eu/bao https://www.bizkaia.eus/es/web/bob https://www.bizkaia.eus/es/boletin-oficial-de-bizkaia https://www.bizkaia.eus/lehendakaritza/Bao_bob/ https://www.bizkaia.eus/es/bob/ultimo; do
  curl -sS -L --max-time 30 -A "$BOT" -o /tmp/o.html -w "$U code=%{http_code} size=%{size_download} final=%{url_effective}\n" "$U"
  grep -o -i '[^"'"'"' ]*\(bao_bob\|Sumario\|BOB-2026\)[^"'"'"' <]*' /tmp/o.html | sort -u | head -10
done
