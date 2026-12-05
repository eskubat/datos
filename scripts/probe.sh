#!/bin/bash
# Sondeo 11b (repetición: el 11 no pudo descargar Open Data, HTTP 000 a los 120 s) (tarea historico-alimentacion-2026-faltan): ¿están en Open Data Euskadi 2023-2026 y en la BDNS las órdenes
# de Alimentación «relevo generacional» e «Ikerbat» (sucesora de Berriker), y con qué título, slug y órgano gestor?
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
for y in 2026 2025; do
  u="https://opendata.euskadi.eus/contenidos/ds_ayudas_subvenciones/ayudas_subvencion_becas_${y}/opendata/ayudas.json"
  echo "=== [od $y] $u"
  curl -sL -A "$UA" --retry 2 --max-time 400 -w 'HTTP %{http_code}\n' "$u" -o /tmp/od$y.json
  node -e '
const raw=require("fs").readFileSync(process.argv[1],"utf8");let d;try{d=JSON.parse(raw)}catch(e){console.log("no JSON",raw.slice(0,300));process.exit(0)}
const arr=Array.isArray(d)?d:Object.values(d).find(Array.isArray)||[];console.log("registros",arr.length);
const re=/relevo generacional|ikerbat|berriker|gaztenek|incorporaci[oó]n de (personas )?j[oó]venes|instalaci[oó]n de j[oó]venes/i;
for(const x of arr){const t=(x.documentName||"")+" || "+(x.procedureDenomination||"");if(re.test(t))console.log(JSON.stringify({t:x.documentName,den:(x.procedureDenomination||"").slice(0,120),manager:x.manager,start:x.procedureStartDate,end:x.procedureEndDate,url:x.friendlyUrl||x.physicalUrl}))}
' /tmp/od$y.json
done
API="https://www.infosubvenciones.es/bdnstrans/api/convocatorias/busqueda?vpd=GE&pageSize=50&order=fechaRecepcion&direccion=desc"
for q in "relevo%20generacional" "berriker"; do
  echo "=== [bdns] $q"
  curl -sL -A "$UA" --max-time 60 "$API&descripcion=$q" | node -e '
let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{try{const r=JSON.parse(s);for(const it of r.content||[])console.log(it.numeroConvocatoria,it.fechaRecepcion,it.nivel2,"|",it.nivel3,"|",(it.descripcion||"").slice(0,140))}catch(e){console.log("no JSON",s.slice(0,200))}})'
done
