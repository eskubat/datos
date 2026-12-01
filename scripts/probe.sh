#!/bin/bash
# Sondeo (tarea oarsoaldea-catalogo): prueba real del lector recolector/oarsoaldea.js (tabla y fichas de dirulaguntzak.oarsoaldea.eus)
echo "=== [oarsoaldea-catalogo] lector"
node --input-type=module -e "
import { recoger } from './recolector/oarsoaldea.js';
const items = await recoger((m) => console.log(m));
for (const a of items) console.log(JSON.stringify({ id: a.id, titulo: a.titulo, organismo: a.organismo, ambito: a.ambito, fin: a.fin, url: a.url, para: a.para, texto: a._texto.length, inicio: a._texto.slice(0, 300).replace(/\s+/g, ' ') }));
"
