#!/bin/bash
# Sondeo 9 (tarea historico-educacion-2026-faltan): ¿están en Open Data Euskadi 2025/2026 las órdenes de Educación de 2026
# (ámbitos estratégicos 6º Plan Vasco de FP, EUSKARARTEA, Proyecto de Gestión Lingüística, maquinaria FP)?
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
for y in 2026 2025; do
  u="https://opendata.euskadi.eus/contenidos/ds_ayudas_subvenciones/ayudas_subvencion_becas_${y}/opendata/ayudas.json"
  echo "=== [od $y] $u"
  curl -sL -A "$UA" --max-time 120 -w 'HTTP %{http_code}\n' "$u" -o /tmp/od$y.json
  node -e '
const raw=require("fs").readFileSync(process.argv[1],"utf8");let d;try{d=JSON.parse(raw)}catch(e){console.log("no JSON",raw.slice(0,300));process.exit(0)}
const arr=Array.isArray(d)?d:Object.values(d).find(Array.isArray)||[];console.log("registros",arr.length,"claves",Object.keys(arr[0]||{}).join(","));
const re=/euskarartea|gesti[oó]n ling|ling[uü][ií]stic|[aá]mbitos estrat|maquinaria|plan vasco de formaci/i;
for(const x of arr){const t=(x.documentName||"")+" || "+(x.procedureDenomination||"");if(re.test(t))console.log(JSON.stringify({documentName:x.documentName,procedureDenomination:x.procedureDenomination,manager:x.manager,department:x.department,start:x.procedureStartDate,end:x.procedureEndDate,url:x.friendlyUrl||x.physicalUrl}))}
' /tmp/od$y.json
done
