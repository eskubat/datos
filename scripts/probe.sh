#!/bin/bash
# Sondeo 4 (tarea historico-ciencia-lineas): ¿están Basque Visiting Fellow (Clare Hall / Ikercambridge), la difusión social
# del conocimiento científico y el Premio Euskadi de Investigación en Open Data Euskadi y en la BDNS?
NAV="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
UA="EskubatBot/1.0 (+https://github.com/eskubat/datos)"
PAT='cambrid|clare hall|visiting|difusi[oó]n social|conocimiento cient|premio euskadi de investig|ikerketa sari|ikerketako euskadi saria'
for y in 2023 2024 2025 2026; do
  echo "=== [historico-ciencia-lineas] Open Data Euskadi $y"
  curl -sL -A "$NAV" --max-time 120 -o /tmp/od$y.json "https://opendata.euskadi.eus/contenidos/ds_ayudas_subvenciones/ayudas_subvencion_becas_$y/opendata/ayudas.json"
  node -e '
const fs=require("fs");let d;try{d=JSON.parse(fs.readFileSync(process.argv[1],"utf8"))}catch(e){console.log("no JSON",e.message);process.exit(0)}
const arr=Array.isArray(d)?d:Object.values(d).find(Array.isArray)||[];console.log("registros",arr.length);
const re=new RegExp(process.argv[2],"i");
const serv=arr.filter(x=>/\/servicios\//.test((x.friendlyUrl||"")+(x.physicalUrl||""))).length;console.log("con url /servicios/:",serv);
for(const x of arr){const s=JSON.stringify(x);if(re.test(s))console.log(JSON.stringify({t:x.documentName,p:x.procedureDenomination,ini:x.procedureStartDate,fin:x.procedureEndDate,m:x.manager||x.department,u:x.friendlyUrl||x.physicalUrl}))}' /tmp/od$y.json "$PAT"
done
for q in "Clare Hall" "Ikercambridge" "difusion social del conocimiento" "Premio Euskadi de Investigacion"; do
  echo "=== [historico-ciencia-lineas] BDNS «$q»"
  curl -sG -A "$UA" --max-time 60 "https://www.infosubvenciones.es/bdnstrans/api/convocatorias/busqueda" --data-urlencode "vpd=GE" --data-urlencode "page=0" --data-urlencode "pageSize=30" --data-urlencode "descripcion=$q" --data-urlencode "order=fechaRecepcion" --data-urlencode "direccion=desc" \
    | node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{try{const r=JSON.parse(s);for(const x of r.content||[])console.log(x.numeroConvocatoria,x.fechaRecepcion,x.nivel1,"|",x.nivel2,"|",x.nivel3,"|",String(x.descripcion).slice(0,150))}catch(e){console.log("error",s.slice(0,200))}})'
done
