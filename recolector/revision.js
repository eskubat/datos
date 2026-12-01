// Vista para la revisión de fichas (tarea recortar-textos-revision, 1/12/2026).
// Cuando una ficha vuelve a la cola, la tarea de Claude no necesita releer los documentos que ya leyó: aquí se
// escribe, junto al texto completo (cache/fuentes/, que sigue siendo el que valen las huellas y las comprobaciones),
// una copia en cache/revision/ con los documentos nuevos o cambiados primero y los que no han cambiado resumidos en
// una línea, y con las leyes consolidadas del BOE recortadas (enlace y comienzo).
// Registro: cache/docs_revisados.json {id: {fecha, d: {cabecera: huella del documento}}}, lo apunta incorporar.js
// al guardar cada ficha (y el recolector para las fichas que siguen valiendo y aún no tienen registro).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ARCHIVO_REVISADOS = path.join('cache', 'docs_revisados.json');
export const DIR_REVISION = path.join('cache', 'revision');
const LEY_MAX = 4000; // caracteres que se dejan de una ley consolidada del BOE

const h = (t) => crypto.createHash('sha1').update(String(t || '').replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12);

// Documentos del texto: [{cabecera, cuerpo}] (lo anterior a la primera cabecera va con cabecera '(inicio)')
export function partir(t) {
  return String(t || '').split(/\n\n(?=### )/).map((p) => {
    const m = /^(### [^\n]*)\n?([\s\S]*)$/.exec(p);
    return m ? { cabecera: m[1].trim(), cuerpo: m[2] } : { cabecera: '(inicio)', cuerpo: p };
  });
}

// Huellas por documento para el registro (cabeceras repetidas: se numeran)
export function huellasDocs(t) {
  const d = {};
  for (const { cabecera, cuerpo } of partir(t)) {
    let k = cabecera, n = 2;
    while (d[k]) k = `${cabecera} #${n++}`;
    d[k] = h(cuerpo);
  }
  return d;
}

const esLeyConsolidada = (cab, cuerpo) => /boe\.es\/(?:buscar\/act\.php|buscar\/pdf\/\d{4}\/BOE-[A-Z]-\d{4}-\d+-consolidado\.pdf|eli\/es\/)/i.test(cab) && cuerpo.length > LEY_MAX * 2;

// Texto para la revisión. previo = entrada de docs_revisados (o undefined). Devuelve {texto, cambiados, sinCambios, leyes}.
export function vistaRevision(t, previo) {
  const docs = partir(t);
  const vistos = {};
  const nuevos = [], iguales = [];
  let leyes = 0;
  for (const doc of docs) {
    let k = doc.cabecera, n = 2;
    while (vistos[k]) k = `${doc.cabecera} #${n++}`;
    vistos[k] = 1;
    const igual = previo && previo.d && previo.d[k] === h(doc.cuerpo);
    if (igual) { iguales.push(doc); continue; }
    if (esLeyConsolidada(doc.cabecera, doc.cuerpo)) {
      leyes++;
      nuevos.push({ cabecera: doc.cabecera, cuerpo: doc.cuerpo.slice(0, LEY_MAX) + `\n[… texto consolidado de la norma recortado para la revisión: ${doc.cuerpo.length} caracteres en total. Si hace falta un artículo concreto, está entero en el «archivo» de la ayuda.]` });
    } else nuevos.push(doc);
  }
  const bloques = nuevos.map((d) => (d.cabecera === '(inicio)' ? d.cuerpo : `${d.cabecera}\n${d.cuerpo}`));
  if (iguales.length) {
    bloques.push(`### Documentos sin cambios desde la revisión del ${previo.fecha || '?'} (están enteros en el «archivo» de la ayuda)\n` +
      iguales.map((d) => `- ${d.cabecera === '(inicio)' ? 'texto inicial' : d.cabecera.replace(/^### /, '')} (${d.cuerpo.length} caracteres)`).join('\n'));
  }
  return { texto: bloques.join('\n\n'), cambiados: nuevos.length, sinCambios: iguales.length, leyes };
}

export function leerRevisados() {
  try { return JSON.parse(fs.readFileSync(ARCHIVO_REVISADOS, 'utf8')); } catch { return {}; }
}
export function guardarRevisados(r) {
  fs.writeFileSync(ARCHIVO_REVISADOS, JSON.stringify(r));
}
