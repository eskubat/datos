// CDTI: ayudas parcialmente reembolsables a la I+D (tarea cdti-reembolsables; criterio del responsable, 28/11/2026,
// cuestión manual-fuente-cdti). Los préstamos puros no se publican, pero sí los que tienen un tramo no reembolsable
// («préstamo con parte a fondo perdido», ver docs/CATEGORIZACION.md). Los instrumentos del CDTI que están abiertos
// todo el año (Proyectos de I+D, Línea Directa de Innovación…) no llegan por la BDNS porque no tienen convocatoria
// anual; sus convocatorias de subvención (Neotec, Misiones, Cervera) sí llegan por la BDNS y no se repiten aquí.
// La lista de fichas oficiales está en cache/cdti.json (la amplía la tarea del plan de mejora); el recolector
// comprueba cada ficha (identificándose como EskubatBot) y las publica como ayudas permanentes (fin vacío).
// Si una ficha no se puede leer, la ayuda se publica igual con los datos de la lista: el fallo no afecta a las demás fuentes.
import fs from 'node:fs';
import path from 'node:path';
import { pedir, enParalelo, temasDe } from './comun.js';

const LISTA = path.join('cache', 'cdti.json');

export async function recoger(log = console.log) {
  let lista = [];
  try { lista = JSON.parse(fs.readFileSync(LISTA, 'utf8')); } catch (e) { throw new Error(`No se puede leer ${LISTA}: ${e.message}`); }
  const items = [];
  let leidas = 0;
  await enParalelo(lista.filter((x) => x && x.titulo && /^https?:\/\//.test(x.url || '')), 2, async (x) => {
    // Las fichas son PDF: aquí solo se comprueba que siguen publicadas (el CDTI cambia el nombre del archivo
    // cuando las revisa: si da error, hay que poner la nueva en cache/cdti.json). Su texto lo saca después
    // documentacion() (enlaces.js, con pdftotext) como «Ficha oficial», igual que en las demás fuentes.
    try { await pedir(x.url, { tries: 2 }); leidas++; } catch (e) { log(`CDTI: no se pudo leer ${x.url} (${e.message}); se publica con los datos de la lista`); }
    items.push({
      id: x.id,
      titulo: x.titulo,
      // «CDTI»: index.js lo asigna al organismo estado-cdti de recolector/organismos.js
      organismo: x.organismo || 'CDTI',
      ministerio: x.ministerio || 'Ministerio de Ciencia, Innovación y Universidades',
      ambito: { nivel: 'estado', nombre: 'España', terr: null },
      inicio: null, fin: null, permanente: true,
      resumen: x.resumen || '', dirigido: x.dirigido || '', cuantia: '', presupuesto: null,
      para: x.para && x.para.length ? x.para : ['empresa'],
      temas: temasDe([x.titulo, x.resumen || ''].join(' ')),
      url: x.url,
      fuentes: [{ nombre: x.fuente || 'cdti.es', url: x.url }],
      _urls: x.docs || [],
      _texto: [x.titulo, x.resumen || '', x.dirigido || ''].join('\n'),
    });
  });
  log(`CDTI: ${items.length} instrumentos en la lista, ${leidas} fichas leídas`);
  return items;
}
