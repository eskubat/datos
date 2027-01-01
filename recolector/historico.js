// Histórico: convocatorias de años anteriores para detectar ayudas que se repiten cada año.
// Se ejecuta una vez por semana (es un barrido grande) y guarda publico/historico.json.
// El recolector diario lo lee para anotar las ayudas actuales y anunciar las previstas.
import fs from 'node:fs';
import path from 'node:path';
import { pedir, norm, iso, enParalelo, frase } from './comun.js';
import { clasifica, RUIDO, limpiaTitulo, tituloDeEntidad } from './bdns.js';

const API = 'https://www.infosubvenciones.es/bdnstrans/api';
const OD = 'https://opendata.euskadi.eus/contenidos/ds_ayudas_subvenciones';
const AÑOS_ATRAS = 3;
// Convocatorias de Euskadi del último año que se guardan en cache/bdns_anio.json para que el lector diario
// de la BDNS (que solo busca los últimos 120 días) recoja las antiguas que siguen abiertas
const DIAS_ABIERTAS = 365;
const BDNS_AÑO = [];
// Ids de /regiones de la BDNS: 1 = toda España, 13 = País Vasco, 14-16 = sus territorios (ver recolector/bdns.js).
// Las convocatorias del Estado (y de otras comunidades u otros convocantes) con esas regiones también se guardan en
// cache/bdns_anio.json, marcadas con abiertaEuskadi, para que el lector diario recoja las que siguen abiertas pasados
// 120 días (tarea auto-plus-particulares, 30/11: la Línea 1 de Auto+, bdns-922783, abierta hasta el 31/12, se perdió así).
const REGIONES_ABIERTAS = [1, 13, 14, 15, 16];
const MAX_PAGINAS_REGION = 60;
const log = (m) => console.log(new Date().toISOString().slice(11, 19), m);

// Clave estable de una línea de ayuda: título sin años, ediciones ni números
const VACIAS = new Set('de del la las el los y e o u a en para por con al sus su que se ano anos ejercicio convocatoria convocatorias curso edicion bases reguladoras extracto'.split(' '));
const ROMANOS = /^(?=[ivxlc]+$)c{0,3}(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/;
// Programas que cambian de nombre propio y conservan el resto del título (clavesParecidas no une una sola palabra
// cambiada): «Ayudas de NOLEGA para la euskaldunización del ámbito escolar» (Open Data 2023-2025, nolega) pasa a
// «Ayudas de EUSKARARTEA …» en 2026 (Orden de 24/08/2026, sin NOLEGA en Open Data 2026; tarea historico-educacion-2026-faltan)
// «BERRIKER - Ayudas a la investigación, desarrollo e innovación de los sectores agrícola, forestal y de los productos de
// la pesca y la acuicultura» (Open Data 2023-2024) pasa a llamarse IKERBAT en 2026 (Orden de 27/08/2026, BOPV 22/09/2026,
// BDNS 931855; tarea historico-alimentacion-2026-faltan)
const RENOMBRES = { euskarartea: 'nolega', ikerbat: 'berriker' };
// El nombre propio no basta si el resto del título también cambia: IKERBAT 2026 («… en la cadena de valor
// agroalimentaria y de la madera …») y BERRIKER 2023-2024 («… de los sectores agrícola, forestal y de los productos de
// la pesca …») solo comparten 9 de 14-15 palabras y ni clavesParecidas ni clavesParecidasLargas los unían. Dos claves del
// mismo organismo que llevan el mismo nombre de programa renombrado son la misma línea (solo para agrupar ediciones de
// años distintos y mes ±1, como las demás reglas de agrupar).
const PROGRAMAS = new Set(Object.values(RENOMBRES));
function mismoPrograma(k1, k2) {
  const [o1, t1] = k1.split('|'); const [o2, t2] = k2.split('|');
  if (o1 !== o2 || !t1 || !t2) return false;
  const b = new Set(t2.split(' '));
  return t1.split(' ').some((w) => PROGRAMAS.has(w) && b.has(w));
}
export function claveLinea(titulo, organismo) {
  const pal = norm(titulo).replace(/[^a-z0-9 ]+/g, ' ').split(' ').map((w) => RENOMBRES[w] || w)
    .filter((w) => w.length > 2 && !VACIAS.has(w) && !/\d/.test(w) && !ROMANOS.test(w) && !/^(primera|segunda|tercera|cuarta|quinta|sexta|septima|octava|novena|decima)$/.test(w));
  return norm(organismo).replace(/[^a-z0-9]+/g, '-') + '|' + [...new Set(pal)].sort().join(' ');
}

// Dos claves de línea son la misma ayuda con otro título (tarea historico-enlazar-renombradas): mismo organismo y
// palabras casi iguales (las de una contienen las de la otra, con 3 o más palabras y al menos la mitad del total,
// o comparten el 75 %).
// Sirve para no anunciar como «prevista» una línea que ya se convocó con el nombre cambiado.
// No se unen si se diferencian en una sola palabra cambiada por otra que no es variante suya (tarea
// historico-parecidas-falsos): «oficina de farmacia en Berango» y «… en Derio», «actividades culturales» y
// «… deportivas», convocatoria «general» y «específica» son líneas distintas. Los nombres de mes no cuentan.
const MESES = new Set('enero febrero marzo abril mayo junio julio agosto septiembre setiembre octubre noviembre diciembre'.split(' '));
function variante(x, y) {
  if (x.includes(y) || y.includes(x)) return true;
  let p = 0; while (p < x.length && x[p] === y[p]) p++;
  if (p >= 5) return true;
  // Erratas: distancia de edición 1 en palabras largas («nversiones» / «inversiones» ya entra por includes)
  if (Math.min(x.length, y.length) < 6 || Math.abs(x.length - y.length) > 1) return false;
  let i = 0; let j = 0; let d = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (x.length > y.length) i++; else if (y.length > x.length) j++; else { i++; j++; }
  }
  return d + (x.length - i) + (y.length - j) <= 1;
}
function sustituyeUnaPalabra(a, b) {
  let sa = [...a].filter((w) => !b.has(w) && !MESES.has(w));
  let sb = [...b].filter((w) => !a.has(w) && !MESES.has(w));
  // Se quitan los pares que son la misma palabra con otra forma (dirigidas/dirigida, suscrito/suscribe)
  for (const w of [...sa]) {
    const v = sb.find((z) => variante(w, z));
    if (v) { sa = sa.filter((z) => z !== w); sb = sb.filter((z) => z !== v); }
  }
  return sa.length === 1 && sb.length === 1;
}
export function clavesParecidas(k1, k2) {
  const [o1, t1] = k1.split('|'); const [o2, t2] = k2.split('|');
  if (o1 !== o2 || !t1 || !t2) return false;
  const a = new Set(t1.split(' ')); const b = new Set(t2.split(' '));
  if (sustituyeUnaPalabra(a, b)) return false;
  const comunes = [...a].filter((w) => b.has(w)).length;
  const menor = Math.min(a.size, b.size);
  const parecido = comunes / (a.size + b.size - comunes);
  if (menor >= 3 && comunes === menor && parecido >= 0.5) return true;
  return comunes >= 3 && parecido >= 0.75;
}
// Solo para agrupar ediciones (años distintos y mismo mes ±1), no para enlazar las ayudas actuales: títulos largos que
// solo cambian el nombre del plan (tarea historico-educacion-2026-faltan: «ámbitos estratégicos en el despliegue del
// 6º Plan Vasco de la FP y el Plan de Transformación Digital…» en 2025 y «…de la Estrategia FP Euskadi 2030…» en 2026,
// 15 palabras comunes de 17 y 21). Casi todas las palabras del más corto están en el otro. En clavesParecidas uniría
// líneas hermanas del mismo año («dotación» y «renovación de fondos de bibliotecas…»), que aquí separa el año.
function clavesParecidasLargas(k1, k2) {
  const [o1, t1] = k1.split('|'); const [o2, t2] = k2.split('|');
  if (o1 !== o2 || !t1 || !t2) return false;
  const a = new Set(t1.split(' ')); const b = new Set(t2.split(' '));
  const comunes = [...a].filter((w) => b.has(w)).length;
  return comunes >= 8 && comunes / Math.min(a.size, b.size) >= 0.85;
}
export const mesCerca = (m1, m2) => { const d = Math.abs(m1 - m2); return Math.min(d, 12 - d) <= 1; };

function ddmmyyyy(d) { return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear(); }

async function numerosRegionAño(desde) {
  const nums = new Set();
  for (const reg of REGIONES_ABIERTAS) {
    try {
      for (let p = 0; p < MAX_PAGINAS_REGION; p++) {
        const r = await pedir(`${API}/convocatorias/busqueda?vpd=GE&page=${p}&pageSize=200&fechaDesde=${encodeURIComponent(ddmmyyyy(desde))}&regiones=${reg}&order=fechaRecepcion&direccion=desc`, { json: true });
        const c = r.content || [];
        for (const it of c) if (it.numeroConvocatoria) nums.add(String(it.numeroConvocatoria));
        if (!c.length || r.last === true || c.length < 200) break;
      }
    } catch (e) { log(`BDNS histórico: no se ha podido buscar por la región ${reg} (${e.message || e})`); }
  }
  log(`BDNS histórico: ${nums.size} convocatorias del último año con ámbito toda España o País Vasco`);
  return nums;
}

async function bdnsHistorico() {
  const hoy = new Date();
  const regionAño = await numerosRegionAño(new Date(Date.now() - DIAS_ABIERTAS * 864e5));
  let estatales = 0;
  const meses = [];
  // Desde el mes en curso (k = 0): si no, lo convocado este mes no cuenta hasta el mes siguiente y la revisión
  // mensual da por «esperadas y no aparecidas» líneas que ya salieron
  for (let k = 0; k <= AÑOS_ATRAS * 12 + 1; k++) {
    const ini = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - k, 1));
    const fin = new Date(Date.UTC(ini.getUTCFullYear(), ini.getUTCMonth() + 1, 0));
    meses.push([ini, fin]);
  }
  const out = [];
  let revisadas = 0;
  const desdeAbiertas = new Date(Date.now() - DIAS_ABIERTAS * 864e5).toISOString().slice(0, 10);
  await enParalelo(meses, 2, async ([ini, fin]) => {
    for (let p = 0; p < 200; p++) {
      const r = await pedir(`${API}/convocatorias/busqueda?vpd=GE&page=${p}&pageSize=200&fechaDesde=${encodeURIComponent(ddmmyyyy(ini))}&fechaHasta=${encodeURIComponent(ddmmyyyy(fin))}&order=fechaRecepcion&direccion=desc`, { json: true });
      const c = r.content || [];
      revisadas += c.length;
      for (const it of c) {
        const amb = clasifica(it.nivel1, it.nivel2, it.nivel3);
        if ((!amb || amb.nivel === 'estado') && regionAño.has(String(it.numeroConvocatoria)) && !RUIDO.test(it.descripcion || '')
          && (iso(it.fechaRecepcion) || '') >= desdeAbiertas) {
          BDNS_AÑO.push({ numeroConvocatoria: it.numeroConvocatoria, descripcion: it.descripcion, descripcionLeng: it.descripcionLeng || '', nivel1: it.nivel1, nivel2: it.nivel2, nivel3: it.nivel3, fechaRecepcion: it.fechaRecepcion, abiertaEuskadi: true });
          estatales++;
        }
        if (!amb || amb.nivel === 'estado' || RUIDO.test(it.descripcion || '')) continue;
        // Convocatorias del último año: el lector diario de la BDNS mira si alguna sigue abierta (tarea bdns-abiertas-antiguas)
        if ((iso(it.fechaRecepcion) || '') >= desdeAbiertas) {
          BDNS_AÑO.push({ numeroConvocatoria: it.numeroConvocatoria, descripcion: it.descripcion, descripcionLeng: it.descripcionLeng || '', nivel1: it.nivel1, nivel2: it.nivel2, nivel3: it.nivel3, fechaRecepcion: it.fechaRecepcion });
        }
        // Subvenciones a una entidad concreta («Fundación museo de la minería…», «Cuota anual adhesión…»): no se
        // publican, así que tampoco cuentan como línea que se espera cada año (tarea historico-diciembre-sin-salir)
        if (tituloDeEntidad(it.descripcion || '')) continue;
        out.push({ titulo: limpiaTitulo(it.descripcion), organismo: frase(it.nivel3 || it.nivel2 || ''), ambito: amb, fecha: iso(it.fechaRecepcion), bdns: String(it.numeroConvocatoria) });
      }
      if (!c.length || r.last === true || c.length < 200) break;
    }
  });
  log(`BDNS histórico: ${revisadas} convocatorias revisadas, ${out.length} de Euskadi; ${estatales} del Estado u otros con ámbito toda España o País Vasco guardadas para el lector diario`);
  return out;
}

// Open Data Euskadi: el órgano gestor (manager) es una lista separada por «#» de viceconsejerías y consejeros que
// cambia de orden y de nombre de un año a otro (reorganización de departamentos), y partía la misma ayuda en grupos de
// un solo año (tarea historico-organismo-opendata: «investigadores visitantes en Clare Hall», 2023-2026). Para agrupar
// se usa una clave fija: el organismo autónomo si lo hay (Lanbide, HABE, Emakunde, eLankidetza, OSALAN, IVAP…, cuyo
// nombre es estable) y si no «Gobierno Vasco». El organismo legible (x.manager) se sigue guardando para mostrarlo.
export function organismoClaveOD(manager) {
  const partes = String(manager || '').split('#').map((p) => p.trim()).filter(Boolean);
  return partes.find((p) => /^(direcci[oó]n|director\/a)\b/i.test(p)) || 'Gobierno Vasco';
}

// Las ayudas actuales del Gobierno Vasco llegan con el organismo ya normalizado («Gobierno Vasco», «Lanbide»…), pero
// las líneas de Open Data llevan en la clave el órgano gestor (viceconsejería#consejero), así que claveLinea(título,
// organismo) casi nunca coincidía y ninguna ayuda del Gobierno Vasco salía como «recurrente» (tarea
// historico-gv-enlazar-actuales). Para esas ayudas se buscan además las líneas de Open Data por las palabras del
// título: el organismo vale si es «Gobierno Vasco» o si su nombre aparece en el órgano gestor de la línea (Lanbide,
// OSALAN, HABE, Emakunde…). Primero palabras iguales y, si no, parecidas (clavesParecidas) en el mismo mes ±1.
export function esLineaOD(l) {
  return !!(l.od || /\/ayuda_subvencion\/\d{4}\//.test(l.url || ''));
}
export function lineaODDeAyuda(organismo, claves, mesA, lineasOD) {
  const org = norm(organismo || '');
  if (!org) return null;
  const valen = lineasOD.filter((l) => org === 'gobierno vasco' || norm(l.organismo).includes(org));
  if (!valen.length) return null;
  const pal = claves.map((k) => k.split('|')[1]).filter((t) => t && t.split(' ').length >= 2);
  for (const t of pal) { const l = valen.find((x) => x.clave.split('|')[1] === t); if (l) return l; }
  for (const t of pal) {
    const l = valen.find((x) => clavesParecidas('od|' + t, 'od|' + x.clave.split('|')[1]) && (!mesA || mesCerca(mesA, x.mes)));
    if (l) return l;
  }
  return null;
}

async function openDataHistorico() {
  const año = new Date().getFullYear();
  const out = [];
  for (let y = año - AÑOS_ATRAS; y <= año; y++) {
    try {
      const d = await pedir(`${OD}/ayudas_subvencion_becas_${y}/opendata/ayudas.json`, { json: true, navegador: true, timeout: 90000 });
      const arr = Array.isArray(d) ? d : Object.values(d).find(Array.isArray) || [];
      for (const x of arr) {
        const t = x.documentName || x.procedureDenomination;
        if (!t || RUIDO.test(t)) continue;
        const organismo = x.manager || x.department || 'Gobierno Vasco';
        const slug = ((x.friendlyUrl || x.physicalUrl || '').match(/\/ayuda_subvencion\/\d{4}\/([^/]+)\//) || [])[1] || '';
        out.push({ titulo: frase(t), organismo, claveOrganismo: organismoClaveOD(organismo), slugOD: slug, ambito: { nivel: 'euskadi', nombre: 'Toda Euskadi' }, fecha: iso(x.procedureStartDate), fin: iso(x.procedureEndDate), url: x.friendlyUrl || x.physicalUrl || '' });
      }
      log(`Open Data Euskadi ${y}: ${arr.length}`);
    } catch (e) { log(`Open Data Euskadi ${y}: ${e.message}`); }
  }
  return out;
}

// Open Data Euskadi publica cada edición en /ayuda_subvencion/<año>/<nombre corto>/ y el nombre corto se mantiene
// aunque cambie el título (tarea historico-educacion-2026-faltan: «Programa Ulibarri 2025-2026. Renovaciones» y
// «Proyectos de Gestión Lingüística 2026-2027» son los dos ulibarri_jarrai). Dos grupos con el mismo nombre corto
// (de 5 letras o más, para no unir genéricos) y el mismo organismo son la misma línea.
function mismoSlug(ri, rj) {
  const sl = (rs) => new Set(rs.map((r) => r.slugOD).filter((x) => x && x.length >= 5));
  const a = sl(ri); if (!a.size) return false;
  const org = (rs) => new Set(rs.map((r) => norm(r.claveOrganismo || r.organismo)));
  const oa = org(ri);
  return [...sl(rj)].some((x) => a.has(x)) && [...org(rj)].some((o) => oa.has(o));
}

// Agrupa por línea de ayuda y se queda con las que aparecen en 2 o más años distintos
export function agrupar(registros) {
  const g = new Map();
  for (const r of registros) {
    if (!r.fecha) continue;
    const k = claveLinea(r.titulo, r.claveOrganismo || r.organismo);
    if (k.split('|')[1].split(' ').length < 2) continue;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(r);
  }
  // Ediciones con el título cambiado: un grupo cuyas palabras se parecen a las de otro del mismo organismo, con
  // ediciones en otros años y en el mismo mes ±1, se une a él (al de más años, que da la clave)
  const grupos = [...g.entries()].sort((x, y) => new Set(y[1].map((r) => r.fecha.slice(0, 4))).size - new Set(x[1].map((r) => r.fecha.slice(0, 4))).size);
  const unido = new Set();
  for (let i = 0; i < grupos.length; i++) {
    const [ki, ri] = grupos[i];
    if (unido.has(ki)) continue;
    for (let j = i + 1; j < grupos.length; j++) {
      const [kj, rj] = grupos[j];
      if (unido.has(kj) || !(clavesParecidas(ki, kj) || clavesParecidasLargas(ki, kj) || mismoPrograma(ki, kj) || mismoSlug(ri, rj))) continue;
      const añosI = new Set(ri.map((r) => r.fecha.slice(0, 4)));
      if (rj.some((r) => añosI.has(r.fecha.slice(0, 4)))) continue;
      if (!rj.some((r) => ri.some((q) => mesCerca(+r.fecha.slice(5, 7), +q.fecha.slice(5, 7))))) continue;
      ri.push(...rj); unido.add(kj); g.delete(kj);
    }
  }
  const lineas = [];
  for (const [clave, rs] of g) {
    rs.sort((a, b) => a.fecha.localeCompare(b.fecha));
    const años = [...new Set(rs.map((r) => +r.fecha.slice(0, 4)))];
    if (años.length < 2) continue;
    // Mes habitual: el más repetido entre las ediciones (una por año: la primera de cada año)
    const primeras = años.map((y) => rs.find((r) => +r.fecha.slice(0, 4) === y));
    const cuenta = {};
    primeras.forEach((r) => { const m = +r.fecha.slice(5, 7); cuenta[m] = (cuenta[m] || 0) + 1; });
    const mes = +Object.entries(cuenta).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    const ultima = rs[rs.length - 1];
    const duraciones = rs.filter((r) => r.fin && r.fecha).map((r) => Math.round((new Date(r.fin) - new Date(r.fecha)) / 864e5)).filter((d) => d > 0 && d < 400);
    // La clave publicada lleva el organismo de la última edición, como antes (los ids «prev-…» de las previstas, que
    // usan cache/proximas.json y cache/previstas_ocultas.json, no cambian para las líneas que ya existían)
    const claveOrg = ultima.claveOrganismo ? norm(ultima.organismo).replace(/[^a-z0-9]+/g, '-') + '|' + clave.split('|')[1] : clave;
    lineas.push({
      clave: claveOrg,
      ...(ultima.claveOrganismo ? { od: true } : {}),
      titulo: ultima.titulo,
      organismo: ultima.organismo,
      ambito: ultima.ambito,
      años,
      mes,
      fechas: primeras.map((r) => r.fecha),
      duracionDias: duraciones.length ? Math.round(duraciones.reduce((a, b) => a + b, 0) / duraciones.length) : null,
      ultimaFecha: ultima.fecha,
      url: ultima.url || (ultima.bdns ? `https://www.infosubvenciones.es/bdnstrans/GE/es/convocatorias/${ultima.bdns}` : ''),
    });
  }
  return lineas;
}

async function main() {
  const regs = [...(await openDataHistorico()), ...(await bdnsHistorico())];
  const lineas = agrupar(regs);
  const porAmbito = lineas.reduce((m, l) => { m[l.ambito.nivel] = (m[l.ambito.nivel] || 0) + 1; return m; }, {});
  fs.mkdirSync('publico', { recursive: true });
  fs.writeFileSync(path.join('publico', 'historico.json'), JSON.stringify({ generado: new Date().toISOString(), registros: regs.length, lineas }));
  if (BDNS_AÑO.length) {
    fs.mkdirSync('cache', { recursive: true });
    BDNS_AÑO.sort((a, b) => String(b.fechaRecepcion).localeCompare(String(a.fechaRecepcion)));
    fs.writeFileSync(path.join('cache', 'bdns_anio.json'), JSON.stringify({ generado: new Date().toISOString(), convocatorias: BDNS_AÑO }));
    log(`BDNS del último año guardadas para el lector diario: ${BDNS_AÑO.length}`);
  }
  log(`Líneas que se repiten: ${lineas.length} · ${JSON.stringify(porAmbito)}`);
}

if (process.argv[1] && process.argv[1].endsWith('historico.js')) main().catch((e) => { console.error(e); process.exit(1); });
