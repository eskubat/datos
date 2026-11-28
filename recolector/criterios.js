// Criterios de filtro de cada ayuda (docs/CRITERIOS.md): los datos que la app cruza con las preguntas
// de la bienvenida (hijos, familia numerosa o monoparental, para qué es la vivienda, sector, ingresos).
// La tarea programada los saca de la documentación (cache/fuentes/…) y los deja en cache/criterios_nuevos.json.
// Caché: cache/criterios.json {id: {h, r, fecha}} · pendientes: cache/criterios_pendientes.json
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const VERSION = 'c4'; // c4: temas asignados por la tarea (en lugar de palabras clave del título) // c2: pasos previos (todas se revisan; mientras tanto se mantienen los criterios anteriores)
export const huellaC = (t) => crypto.createHash('sha1').update(VERSION + ':' + String(t || '')).digest('hex').slice(0, 16);
export const USOS_VIVIENDA = ['alquiler', 'comprar', 'reformar', 'arrendar', 'invertir'];
export const SECTORES = ['cultura', 'tecnologia', 'agrario', 'comercio', 'industria', 'educacion', 'salud', 'construccion', 'transporte', 'hosteleria', 'pesca', 'alimentacion', 'otros'];
const NIVEL = ['exige', 'mas', 'no'];
// Pasos previos que la persona tiene que dar antes de pedir la ayuda (lista cerrada; la app explica cada uno)
export const TEMAS = ['vivienda', 'empleo', 'cultura', 'estudios', 'digitalizacion', 'familia', 'energia', 'comercio', 'emprendimiento', 'educacion', 'deporte', 'social', 'rural'];
export const SITUACION = ['trabajo', 'paro', 'estudio', 'jubilado'];
export const ESTUDIOS = ['eso', 'fp', 'universidad', 'master', 'idiomas', 'extranjero'];
export const ENERGIA = ['placas', 'aerotermia', 'aislamiento', 'coche', 'recarga'];
export const ENTIDADES = ['asociacion', 'fundacion', 'club', 'comunidad', 'cooperativa', 'sindicato', 'otra'];
export const PASOS = ['contrato_alquiler', 'empadronamiento', 'etxebide', 'lanbide', 'titulo_familia_numerosa', 'certificado_discapacidad', 'alta_autonomo', 'declaracion_renta', 'certificado_digital'];
const PARA = ['particular', 'autonomo', 'empresa'];
const leer = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const num = (v) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : NaN);

export function comprobarCriterios(r) {
  const e = [];
  const hj = r.hijos || {};
  if (typeof hj.exige !== 'boolean') e.push('hijos.exige: true o false');
  for (const k of ['edad_max', 'minimo']) if (Number.isNaN(num(hj[k]))) e.push(`hijos.${k}: número o null`);
  if (!hj.exige && (num(hj.edad_max) || num(hj.minimo))) e.push('hijos.edad_max y hijos.minimo solo si hijos.exige es true');
  for (const k of ['familia_numerosa', 'monoparental']) if (!NIVEL.includes(r[k])) e.push(`${k}: exige, mas o no`);
  if (!Array.isArray(r.vivienda) || r.vivienda.some((u) => !USOS_VIVIENDA.includes(u))) e.push(`vivienda: lista con ${USOS_VIVIENDA.join(', ')} (vacía si no es de vivienda)`);
  if (!Array.isArray(r.sectores) || r.sectores.some((x) => !SECTORES.includes(x))) e.push(`sectores: lista con ${SECTORES.join(', ')} (vacía si vale para cualquier sector)`);
  if (!Array.isArray(r.pasos) || r.pasos.some((p) => !p || !PASOS.includes(p.k))) e.push(`pasos: lista de {k} con k en ${PASOS.join(', ')} (vacía si no pide ninguno)`);
  else {
    if (new Set(r.pasos.map((p) => p.k)).size !== r.pasos.length) e.push('pasos: cada paso una sola vez');
    for (const p of r.pasos) if (p.anos !== undefined && p.anos !== null && (p.k !== 'empadronamiento' || !(Number(p.anos) > 0 && Number(p.anos) <= 20))) e.push('pasos: anos solo en empadronamiento, entre 1 y 20');
  }
  if (!Array.isArray(r.temas) || !r.temas.length || r.temas.length > 3 || r.temas.some((t) => !TEMAS.includes(t))) e.push(`temas: de 1 a 3, de ${TEMAS.join(', ')}`);
  if (!NIVEL.includes(r.discapacidad)) e.push('discapacidad: exige, mas o no');
  for (const k of ['edad_min', 'edad_max']) { const v = num(r[k]); if (Number.isNaN(v) || (v !== null && (v < 0 || v > 120))) e.push(`${k}: edad en años (0 a 120) o null`); }
  for (const [k, ok] of [['situacion', SITUACION], ['estudios', ESTUDIOS], ['energia', ENERGIA], ['entidad', ENTIDADES]]) if (!Array.isArray(r[k]) || r[k].some((x) => !ok.includes(x))) e.push(`${k}: lista con ${ok.join(', ')} (vacía si no limita)`);
  for (const k of ['antiguedad_max', 'plantilla_max', 'habitantes_max']) if (Number.isNaN(num(r[k]))) e.push(`${k}: número o null`);
  if (!['exige', 'no'].includes(r.idi)) e.push('idi: exige o no');
  const im = num(r.ingresos_max);
  if (Number.isNaN(im) || (im !== null && (im < 3000 || im > 500000))) e.push('ingresos_max: euros al año (número entre 3.000 y 500.000) o null');
  return e;
}

export function validarCriterios(r) {
  const hj = r.hijos || {};
  return {
    hijos: { exige: !!hj.exige, edad_max: hj.exige ? num(hj.edad_max) || null : null, minimo: hj.exige ? num(hj.minimo) || null : null },
    familia_numerosa: NIVEL.includes(r.familia_numerosa) ? r.familia_numerosa : 'no',
    monoparental: NIVEL.includes(r.monoparental) ? r.monoparental : 'no',
    vivienda: (r.vivienda || []).filter((u) => USOS_VIVIENDA.includes(u)),
    sectores: (r.sectores || []).filter((x) => SECTORES.includes(x)),
    ingresos_max: Number.isFinite(num(r.ingresos_max)) ? num(r.ingresos_max) : null,
    temas: [...new Set((r.temas || []).filter((t) => TEMAS.includes(t)))].slice(0, 3),
    discapacidad: NIVEL.includes(r.discapacidad) ? r.discapacidad : 'no',
    edad_min: Number.isFinite(num(r.edad_min)) ? num(r.edad_min) : null,
    edad_max: Number.isFinite(num(r.edad_max)) ? num(r.edad_max) : null,
    situacion: (r.situacion || []).filter((x) => SITUACION.includes(x)),
    estudios: (r.estudios || []).filter((x) => ESTUDIOS.includes(x)),
    energia: (r.energia || []).filter((x) => ENERGIA.includes(x)),
    entidad: (r.entidad || []).filter((x) => ENTIDADES.includes(x)),
    antiguedad_max: Number.isFinite(num(r.antiguedad_max)) ? num(r.antiguedad_max) : null,
    plantilla_max: Number.isFinite(num(r.plantilla_max)) ? num(r.plantilla_max) : null,
    habitantes_max: Number.isFinite(num(r.habitantes_max)) ? num(r.habitantes_max) : null,
    idi: r.idi === 'exige' ? 'exige' : 'no',
    pasos: (r.pasos || []).filter((p) => p && PASOS.includes(p.k)).map((p) => (p.k === 'empadronamiento' && Number(p.anos) > 0 ? { k: p.k, anos: Number(p.anos) } : { k: p.k })),
  };
}

// Pone a.criterios. Si la documentación cambió, se mantienen los últimos criterios hasta que la tarea los revise.
export function aplicarCriterios(ayudas, cache) {
  let n = 0;
  for (const a of ayudas) {
    const c = cache[a.id]; if (!c || !c.r) continue;
    // Los temas de la tarea sustituyen a los sacados por palabras clave; no se publican dentro de criterios
    const { temas, ...resto } = c.r;
    if ((temas || []).length) { a.temas = temas; a.temasIA = true; }
    a.criterios = resto; n++;
  }
  return n;
}

// Lista de pendientes: ayudas para particulares, autónomos o empresas con documentación y sin criterios al día
export function pendientesCriterios(ayudas, fuentes, archivo) {
  const cache = leer(path.join('cache', 'criterios.json'), {});
  const pend = ayudas
    .filter((a) => fuentes[a.id])
    .filter((a) => !cache[a.id] || cache[a.id].h !== huellaC(fuentes[a.id]))
    .sort((x, y) => (x.fin ? 0 : 1) - (y.fin ? 0 : 1) || String(x.fin || '').localeCompare(String(y.fin || '')))
    .map((a) => ({ id: a.id, h: huellaC(fuentes[a.id]), titulo: a.titulo, para: a.para, temas: a.temas || [], archivo: archivo(a.id), revisar: !!cache[a.id] }));
  fs.writeFileSync(path.join('cache', 'criterios_pendientes.json'), JSON.stringify(pend, null, 1));
  return { pend, cache };
}
