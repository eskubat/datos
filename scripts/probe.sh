#!/bin/bash
# Sondeo 11c (tarea historico-alimentacion-2026-faltan): ¿tuvo el «Relevo generacional» de Alimentación (cesión de
# explotaciones y espacios test agrarios, Open Data 2026) ediciones en Open Data 2023-2024 con otro nombre?
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
for y in 2024 2023; do
  u="https://opendata.euskadi.eus/contenidos/ds_ayudas_subvenciones/ayudas_subvencion_becas_${y}/opendata/ayudas.json"
  echo "=== [od $y] $u"
  curl -sL -A "$UA" --retry 2 --max-time 400 -w 'HTTP %{http_code}\n' "$u" -o /tmp/od$y.json
  node -e '
const raw=require("fs").readFileSync(process.argv[1],"utf8");let d;try{d=JSON.parse(raw)}catch(e){console.log("no JSON",raw.slice(0,300));process.exit(0)}
const arr=Array.isArray(d)?d:Object.values(d).find(Array.isArray)||[];console.log("registros",arr.length);
const re=/relevo generacional|cesi[oó]n de explotaci|test agrari|incorporaci[oó]n de (personas )?j[oó]venes|gaztenek/i;
for(const x of arr){const t=(x.documentName||"")+" || "+(x.procedureDenomination||"");if(re.test(t))console.log(JSON.stringify({t:x.documentName,manager:x.manager,start:x.procedureStartDate,end:x.procedureEndDate,url:x.friendlyUrl||x.physicalUrl}))}
' /tmp/od$y.json
done
