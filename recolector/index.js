// Recolector de Eskubat: lee todas las fuentes, une duplicados y publica publico/ayudas.json
import fs from 'node:fs';
import path from 'node:path';
import { norm, pedir, enParalelo, paraDeTexto, temasDe, tituloCorto, organismoCorto, ortografia, NO_ES_REQUISITO, ajustaListas, sinSecretos } from './comun.js';
import * as euskadi from './euskadi.js';
import * as bdns from './bdns.js';
import * as forales from './forales.js';
import * as boletines from './boletines.js';
import * as prestaciones from './prestaciones.js';
import * as cdti from './cdti.js';
import * as ehu from './ehu.js';
import * as mondragon from './mondragon.js';
import * as vitoria from './vitoria.js';
import * as donostia from './donostia.js';
import * as boefundaciones from './boefundaciones.js';
import * as sgae from './sgae.js';
import * as mapfre from './mapfre.js';
import * as aecc from './aecc.js';
import * as oarsoaldea from './oarsoaldea.js';
import { claveLinea, clavesParecidas, mesCerca, esLineaOD, lineaODDeAyuda } from './historico.js';
import { aplicar, huella, huellaEstable, huellaOrden, huellaContenido, fichaVigente } from './resumen.js';
import { vistaRevision, huellasDocs, leerRevisados, guardarRevisados, DIR_REVISION } from './revision.js';
import { documentacion, quitaRepetidas, esPantallaAntibot } from './enlaces.js';
import { docsCopiados } from './textos.js';
import { resolver, estatal, fundacion, POR_ID, CATALOGO } from './organismos.js';
import { aplicarTitulos } from './titulos.js';
import { convocatoriasUE, ayudasDirectasUE, textoTopicsExtra, topicDeUrl } from './europa.js';
import { esPosibleNoticia, cotejar, extras, separar } from './noticias.js';
import { prepararProximas, aplicarProximas } from './proximas.js';
import { aplicarCriterios, pendientesCriterios, huellaC } from './criterios.js';
import { detectarParecidas } from './parecidas.js';
import { resolverPedidos } from './docspedidos.js';

const SALIDA = path.resolve('publico');
const FUENTES = [
  { clave: 'euskadi', nombre: 'Gobierno Vasco (Open Data Euskadi y euskadi.eus)', mod: euskadi },
  { clave: 'gipuzkoa', nombre: 'Diputación Foral de Gipuzkoa (sede electrónica)', mod: { recoger: forales.gipuzkoa } },
  { clave: 'araba', nombre: 'Diputación Foral de Álava (ayudas en vigor)', mod: { recoger: forales.araba } },
  { clave: 'bdns', nombre: 'Base de Datos Nacional de Subvenciones (incluye Diputación de Bizkaia y ayuntamientos)', mod: bdns },
  { clave: 'boletines', nombre: 'Boletines oficiales (BOPV, BOB, BOG, BOTHA)', mod: boletines },
  { clave: 'prestaciones', nombre: 'Prestaciones permanentes (lista de páginas oficiales)', mod: prestaciones },
  { clave: 'cdti', nombre: 'CDTI: ayudas parcialmente reembolsables a la I+D (instrumentos abiertos todo el año)', mod: cdti },
  { clave: 'ehu', nombre: 'UPV/EHU: becas y ayudas propias para su alumnado (solo con plazo abierto)', mod: ehu },
  { clave: 'mondragon', nombre: 'Mondragon Unibertsitatea: becas y ayudas propias para su alumnado (solo con plazo abierto)', mod: mondragon },
  { clave: 'vitoria', nombre: 'Ayuntamiento de Vitoria-Gasteiz (sede electrónica, solo con plazo abierto)', mod: vitoria },
  { clave: 'donostia', nombre: 'Ayuntamiento de Donostia / San Sebastián (catálogo de trámites y convocatorias, solo con plazo abierto)', mod: donostia },
  { clave: 'boefundaciones', nombre: 'Fundaciones privadas en el BOE (sección V, solo con plazo abierto)', mod: boefundaciones },
  { clave: 'sgae', nombre: 'Fundación SGAE: ayudas y premios para autores (solo con plazo abierto)', mod: sgae },
  { clave: 'mapfre', nombre: 'Fundación MAPFRE: ayudas a la investigación y premios (solo con plazo abierto)', mod: mapfre },
  { clave: 'oarsoaldea', nombre: 'Oarsoaldea: ayudas de la agencia comarcal y de los ayuntamientos de Errenteria, Lezo, Oiartzun y Pasaia (solo con plazo abierto)', mod: oarsoaldea },
  { clave: 'aecc', nombre: 'AECC: ayudas a la investigación en cáncer (solo con plazo abierto)', mod: aecc },
];

// Completa con la ficha de euskadi.eus las ayudas que enlazan a ella (las fichas sí son accesibles)
async function enriquecer(ayudas) {
  const objetivo = ayudas.filter((a) => /euskadi\.eus\/(?:.*web01-tramite|servicios\/)/.test(a.url || ''));
  let ok = 0;
  await enParalelo(objetivo, 3, async (a) => {
    const f = euskadi.parseFicha(await pedir(a.url));
    if (!f.objeto && !f.dirigido) return;
    ok++;
    a.resumen = f.objeto || a.resumen;
    a.cuantia = f.cuantia || a.cuantia;
    a.dirigido = f.dirigido || a.dirigido;
    if (f.requisitos && f.requisitos.length) a.requisitos = f.requisitos;
    a.organismo = f.organismo || a.organismo;
    a.presupuesto = a.presupuesto || f.presupuesto;
    const todo = [a.titulo, f.objeto, f.dirigido].join(' ');
    a.para = [...new Set([...(a.para || []), ...paraDeTexto(todo)])];
    a.temas = [...new Set([...(a.temas || []), ...temasDe([a.titulo, (f.objeto || '').slice(0, 300)].join(' '))])];
    a.fuentes.push({ nombre: 'euskadi.eus', url: a.url });
    if (f.texto) a._texto = [a._texto || '', f.texto].join('\n');
  });
  log(`Fichas de euskadi.eus: ${ok} de ${objetivo.length} completadas`);
}

const log = (m) => console.log(new Date().toISOString().slice(11, 19), m);
const hoy = new Date().toISOString().slice(0, 10);

// Descargas y bytes por fuente (tarea registro-por-fuente, 1/12/2026): todas las peticiones con fetch se apuntan a
// la fuente que se está leyendo en ese momento (las fuentes se leen una detrás de otra). Lo que se descarga después
// (fichas, documentos, enlaces) va a «_fichas». Los bytes se cuentan al leer el cuerpo con text, arrayBuffer o json
// (no cuentan las lecturas parciales con body.getReader de la comprobación de enlaces).
const trafico = {};
let fuenteActual = '_otras';
{
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (...args) => {
    const t = (trafico[fuenteActual] = trafico[fuenteActual] || { descargas: 0, bytes: 0 });
    t.descargas++;
    const r = await fetchOriginal(...args);
    // Respuestas 304 de las peticiones condicionales (tarea peticiones-condicionales): cuántas por fuente y pasada
    // y cuántas respuestas traen ETag o Last-Modified (para saber en qué fuentes merece la pena pedir con validadores)
    if (r.status === 304) t.sinCambios = (t.sinCambios || 0) + 1;
    else if (r.headers && (r.headers.get('etag') || r.headers.get('last-modified'))) t.conValidador = (t.conValidador || 0) + 1;
    try {
      const text = r.text.bind(r), buf = r.arrayBuffer.bind(r);
      r.text = async () => { const v = await text(); t.bytes += Buffer.byteLength(v); return v; };
      r.arrayBuffer = async () => { const v = await buf(); t.bytes += v.byteLength; return v; };
      r.json = async () => JSON.parse(await r.text());
    } catch {}
    return r;
  };
}
const hoyMadrid = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

// Secciones «### Título: url» del texto anterior de una ayuda, salvo la ficha y los extractos (se rehacen solos)
function seccionesPrevias(a) {
  let t = '';
  try { t = fs.readFileSync(path.join('cache', 'fuentes', nombreFuente(a.id)), 'utf8'); } catch { return []; }
  const out = [];
  for (const m of t.matchAll(/^### (.+?): (\S+)$/gm)) {
    const [, titulo, url] = m;
    if (url === a.url || /^Ficha oficial$|^Extracto/i.test(titulo) || out.some((x) => x.url === url)) continue;
    out.push({ url, texto: titulo });
  }
  return out;
}

// Extracto de la fuente que abría el texto anterior de una ayuda (cache/fuentes/<id>.txt), para volver a montarlo igual
// cuando se conservan sus fichas de la publicación anterior (la publicación no guarda _texto).
function extractoPrevio(a) {
  let t = '';
  try { t = fs.readFileSync(path.join('cache', 'fuentes', nombreFuente(a.id)), 'utf8'); } catch { return ''; }
  const cab = '### Extracto de la fuente\n';
  if (!t.startsWith(cab)) return '';
  const resto = t.slice(cab.length);
  const m = resto.match(/\n+^### .+?: \S+$/m);
  return (m ? resto.slice(0, m.index) : resto).trim();
}

// Fichas de una fuente conservadas de la publicación anterior, con sus documentos y su extracto
function conservarAnteriores(previo, clave, filtro = () => true) {
  const anteriores = previo ? previo.ayudas.filter((a) => a.origen === clave && filtro(a)) : [];
  for (const a of anteriores) {
    a._secciones = seccionesPrevias(a);
    const ex = extractoPrevio(a);
    if (ex && !a._texto) a._texto = ex;
  }
  return anteriores;
}

// Caída brusca (tarea fuente-caida-brusca, 1/1/2027): una fuente que responde «ok» pero se ha descargado 0 bytes
// (con alguna descarga) o trae menos de la mitad de registros que su media de los últimos 7 días (solo días en que
// leyó bien, de cache/historial_fuentes.json, con al menos 3 días) se trata como fallida. Medido: el 19 y el 24/12
// euskadi leyó 0 registros con 0 bytes y la app perdió sus fichas durante horas; el 25/12 Gipuzkoa (5 de 22) y el
// 25 y 26/12 la UE (4 de 28) igual. Con el historial de diciembre no salta ningún otro día.
// Si todas las fichas que la fuente tenía en la publicación anterior ya han cerrado (p. ej. el 1/1, cuando cierran
// las convocatorias anuales hasta el 31/12), traer pocos registros es lo esperado y no se cuenta como caída por
// número de registros (comprobación del 1/1/2027: Oarsoaldea publicaba 6 fichas, todas hasta el 31/12/2026, y desde
// ese día salía «caída brusca» cada pasada). El aviso por 0 bytes se mantiene.
function abiertasPrevias(previo, clave) {
  if (!previo || !Array.isArray(previo.ayudas)) return null;
  const hoy = hoyMadrid();
  const suyas = previo.ayudas.filter((a) => a.origen === clave);
  return { total: suyas.length, abiertas: suyas.filter((a) => !a.fin || a.fin >= hoy).length };
}

function caidaBrusca(clave, leidos, previo) {
  let hist = [];
  try { hist = JSON.parse(fs.readFileSync(path.join('cache', 'historial_fuentes.json'), 'utf8')); } catch { return ''; }
  if (!Array.isArray(hist)) return '';
  const hoy = hoyMadrid();
  const desde = new Date(Date.now() - 7 * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
  const previas = hist.filter((l) => l.fuente === clave && l.ok && typeof l.leidos === 'number' && l.fecha >= desde && l.fecha < hoy);
  if (previas.length < 3) return '';
  const media = previas.reduce((s, l) => s + l.leidos, 0) / previas.length;
  const t = trafico[clave] || { descargas: 0, bytes: 0 };
  if (media >= 1 && t.descargas > 0 && t.bytes === 0) return `${leidos} registros con 0 bytes descargados en ${t.descargas} descargas (media de ${Math.round(media)} registros en los últimos 7 días)`;
  const prev = abiertasPrevias(previo, clave);
  if (prev && prev.abiertas === 0) return '';
  if (media >= 4 && leidos < media / 2) return `${leidos} registros, menos de la mitad de la media de ${Math.round(media)} de los últimos 7 días`;
  return '';
}

function leerPrevio() {
  try { return JSON.parse(fs.readFileSync(path.join(SALIDA, 'ayudas.json'), 'utf8')); } catch { return null; }
}

const VACIAS = new Set('de del la las el los y e o u a en para por con al sus su que se convocatoria convocatorias ayuda ayudas subvencion subvenciones ejercicio ano programa bases reguladoras aprueban aprueba resolucion orden extracto'.split(' '));
function claves(t) {
  return new Set(norm(t).replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w.length > 2 && !VACIAS.has(w) && !/^20\d\d$/.test(w)));
}
function parecido(a, b) {
  let comun = 0;
  for (const w of a) if (b.has(w)) comun++;
  return comun / Math.max(1, Math.min(a.size, b.size));
}

// Página oficial sin protocolo, idioma ni barra final: lanbide.euskadi.eus/ayuda_subvencion/2026/partz/weblan00-content
const paginaOficial = (u) => {
  const s = String(u || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/\/(?:es|eu)\/?$/, '').replace(/\/+$/, '');
  // Solo páginas concretas (no la portada de un organismo ni el visor de la BDNS)
  return s.split('/').length >= 3 && !/infosubvenciones\.es|pap\.hacienda\.gob\.es/.test(s) ? s : '';
};
// Código del BOPV (AAAANNNNNN) en un enlace al boletín: VerParalelo.do?cd2026004056, /bopv2/datos/2026/09/2604056a.pdf
const codigoBopv = (u) => {
  const s = String(u || '');
  let m = s.match(/[?&]cd(20\d{2})(\d{6})\b/i);
  if (m) return m[1] + m[2];
  m = s.match(/bopv2\/datos\/(20\d{2})\/\d{2}\/(\d{2})(\d{5})a\./i);
  return m ? m[1] + '0' + m[3] : '';
};

let unidasUnir = 0;
function unir(eus, bd) {
  const usados = new Set();
  const kE = eus.map((x) => claves(x.titulo));
  // Misma convocatoria por dos fuentes: la de la BDNS enlaza a la misma página oficial o al mismo BOPV que una de
  // euskadi.eus o de las sedes forales. Solo se unen si el enlace es de una única ayuda en cada lado (si un programa
  // tiene varias líneas con la misma página, p. ej. pymes y grandes empresas, se dejan aparte).
  const llaves = (x) => [paginaOficial(x.url) && 'p:' + paginaOficial(x.url), ...[x.boletin, x.bases, x.url].map(codigoBopv).filter(Boolean).map((c) => 'b:' + c)].filter(Boolean);
  const cuenta = (lista) => { const m = new Map(); lista.forEach((x, i) => new Set(llaves(x)).forEach((k) => m.set(k, m.has(k) ? -1 : i))); return m; };
  const porLlaveE = cuenta(eus), porLlaveB = cuenta(bd);
  let porEnlace = 0;
  for (const b of bd) {
    let mejor = -1, score = 0;
    for (const k of llaves(b)) { const i = porLlaveE.get(k); if (i >= 0 && porLlaveB.get(k) >= 0) { mejor = i; score = 1; break; } }
    if (mejor >= 0) porEnlace++;
    else {
      if (b.ambito.nivel !== 'euskadi') continue;
      const kb = claves(b.titulo);
      kE.forEach((k, i) => { const s = parecido(kb, k); if (s > score) { score = s; mejor = i; } });
      if (!(mejor >= 0 && score >= 0.7 && kb.size >= 3)) continue;
    }
    {
      const e = eus[mejor];
      e.bdns = e.bdns || b.bdns;
      e.bases = e.bases || b.bases;
      e.inicio = e.inicio || b.inicio;
      e.fin = e.fin || b.fin;
      e.presupuesto = e.presupuesto || b.presupuesto;
      e.para = [...new Set([...(e.para || []), ...(b.para || [])])];
      e.fuentes.push(...b.fuentes);
      usados.add(b.id);
      unidasUnir++;
    }
  }
  if (porEnlace) log(`BDNS: ${porEnlace} convocatorias unidas a la de euskadi.eus o la sede foral por la misma página oficial o el mismo BOPV`);
  return [...eus, ...bd.filter((b) => !usados.has(b.id))];
}

// Cierre leído del texto de la convocatoria (cache/fuentes/<id>.txt de la pasada anterior) para las de la BDNS
// y los boletines que llegan sin fecha de fin: «hasta el 30 de septiembre» o «un (1) mes / 25 días naturales /
// 10 días hábiles desde el día siguiente a la publicación». Así no quedan como abiertas ni en la cola de fichas
// convocatorias que ya cerraron. Si no se puede leer el plazo, se deja como estaba.
const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const nombreFuente = (id) => String(id).replace(/[^\w.-]/g, '_').slice(0, 60) + '-' + huella(id).slice(0, 8) + '.txt';
function finDelTexto(a) {
  if (a.fin || a.permanente) return;
  if (!(a.origen === 'bdns' || a.origen === 'boletines' || String(a.id).startsWith('bdns-'))) return;
  let texto = '';
  try { texto = fs.readFileSync(path.join('cache', 'fuentes', nombreFuente(a.id)), 'utf8'); } catch {}
  texto = texto.replace(/\s+/g, ' ');
  // Trozos que hablan del plazo de solicitud (no del de justificación)
  const trozos = [String(a.textoPlazo || '')];
  for (const m of texto.matchAll(/plazo (?:de presentaci[oó]n de (?:las )?solicitudes|para (?:presentar|solicitar)|de solicitud)[^]{0,350}/gi)) trozos.push(m[0]);
  // «Las solicitudes podrán presentarse en el plazo de diez días hábiles, contados a partir del día siguiente al de
  // la publicación…» (decretos forales del BOTHA): el plazo va detrás de «solicitudes … presentarse»
  // También «Las solicitudes se deberán realizar a través de la sede electrónica, en el plazo de 20 días contados a
  // partir del día siguiente a la fecha de la publicación…» (convocatorias municipales de Gipuzkoa cuya ficha de la BDNS
  // solo dice «según las bases»; tarea bdns-plazo-segun-bases, 22/11)
  for (const m of texto.matchAll(/solicitud(?:es)?\b[^.]{0,60}?\b(?:presentar(?:se|án)?|realizar(?:se|án)?|formular(?:se|án)?|cursar(?:se|án)?)\b[^.]{0,40}?\ben el plazo de[^]{0,300}/gi)) trozos.push(m[0]);
  const desde = a.publicacion || a.registrada || '';
  const vale = (f) => f && f >= desde && f.slice(0, 4) - desde.slice(0, 4) <= 1;
  const MES = '(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)';
  const fecha = (t, pre) => {
    let m = t.match(new RegExp(pre + '(\\d{1,2}) de ' + MES + ' de(?:l)? (20\\d\\d)'));
    if (m) return `${m[3]}-${String(MESES[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    m = t.match(new RegExp(pre + '(\\d{1,2})/(\\d{1,2})/(20\\d\\d)'));
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
  };
  // Fin según la BDNS: «31 de diciembre de 2026» o «15/10/2026» en el texto de fin de plazo
  const finBdns = fecha(norm(String(a.textoPlazo || '').split(' · ').pop()), '');
  if (vale(finBdns)) { a.fin = finBdns; a.finCalculado = true; return; }
  const c = finDeTrozos(trozos, a.publicacion, vale);
  if (c) { a.fin = c.fin; a.inicio = a.inicio || c.inicio; a.finCalculado = true; }
}
const MES_RE = '(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)';
function fechaEn(t, pre) {
  let m = t.match(new RegExp(pre + '(\\d{1,2}) de ' + MES_RE + ' de(?:l)? (20\\d\\d)'));
  if (m) return `${m[3]}-${String(MESES[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(new RegExp(pre + '(\\d{1,2})/(\\d{1,2})/(20\\d\\d)'));
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}
// Cierre del plazo de solicitud a partir de los trozos de texto que hablan de él: fecha expresa
// («hasta el 30 de septiembre de 2026») o plazo relativo a la publicación. Devuelve {inicio, fin} o null.
// Con finaliza, también vale «el plazo se iniciará el … y finalizará el …», y se toma la fecha que aparezca antes.
function finDeTrozos(trozos, publicacion, vale, finaliza = false) {
  for (const t0 of trozos) {
    const t = norm(t0).replace(/\(\s*\d+\s*\)/g, ' ');
    if (/justificaci|alegaci|obras/.test(t.slice(0, 40))) continue;
    let f = fechaEn(t, 'hasta el (?:dia )?');
    if (finaliza) {
      const g = fechaEn(t, 'finalizara el (?:dia )?');
      if (g && (!f || t.search(/finalizara el/) < t.search(/hasta el/))) f = g;
    }
    if (vale(f)) return { inicio: null, fin: f };
    const c = bdns.calculaFin(t, publicacion);
    if (c && vale(c.fin)) return c;
  }
  return null;
}

// Palabras significativas del título de una ayuda de Álava (para reconocer su anuncio en el BOTHA)
const palabrasTitulo = (a) => [...new Set(norm(a.tituloOficial || a.titulo).split(/[^a-z0-9]+/).filter((w) => w.length > 5 && !/^(ayudas?|subvenc\w*|convocatoria|alaves\w*|entidades|desarrollo|realizacion|solicitar|territorio|historico|fomento|personas|diputacion|consejo|gobierno)$/.test(w)))];
// Destinatarios que nombra un título (para no confundir líneas paralelas de una misma convocatoria)
// qué se paga (inversiones frente a gastos de actividad o funcionamiento) y de qué sector
const GRUPOS_DESTINATARIOS = { pymes: /\bpymes?\b|autonom/, esal: /sin animo de lucro|\besal\b/, locales: /cuadrilla|ayuntamiento|entidades locales|juntas administrativas|concejos?\b/ };
const CONCEPTOS_GASTO = { inversiones: /inversion/, gastos: /gastos? (de|del) (la )?(actividad|funcionamiento)/ };
const SECTORES = { turismo: /turistic|turismo/, comercio: /comerci/, industria: /industri/, agrario: /agrari|agricol|ganader|forestal/, cultura: /cultur/, deporte: /deport/ };
const marcas = (tabla, titulo) => Object.keys(tabla).filter((g) => tabla[g].test(norm(titulo || '')));
export const gruposDestinatarios = (titulo) => marcas(GRUPOS_DESTINATARIOS, titulo);
const distintos = (x, y) => x.length && y.length && !x.some((g) => y.includes(g));
// Años que nombra un título («2026», «curso 2025-2026», «años 2026-2027»), sin contar los del número de la norma
// («Decreto Foral 42/2026», «Acuerdo 352/2026, de 9 de junio»)
const anyosTitulo = (titulo) => [...new Set([...String(titulo || '').replace(/\b\d+\/(?:19|20)\d\d\b/g, ' ').matchAll(/\b(20\d\d)(?:\s*[-/]\s*(20\d\d|\d\d))?\b/g)].flatMap((m) => [m[1], m[2] && (m[2].length === 2 ? '20' + m[2] : m[2])].filter(Boolean)))];
// Anuncio del BOTHA de las ayudas de la sede de Álava que no lo traen enlazado: se busca en los sumarios del año
// (boletines.sumariosBotha) la convocatoria de la Diputación cuyo título comparte más palabras con el de la ayuda
// (al menos 2 y el 60 % de las del título), del año del título o posterior; si empatan, la más reciente. La
// comprobación fina (palabras en el texto del anuncio, fecha y plazo) la hace después finBothaAraba.
export function anuncioBothaAraba(a, sumarios) {
  const palabras = palabrasTitulo(a);
  if (palabras.length < 2) return null;
  const necesarias = Math.max(2, Math.ceil(palabras.length * 0.6));
  const anyoHoy = new Date().getUTCFullYear();
  const anyoTitulo = +((norm(a.tituloOficial || a.titulo).match(/\b(20\d\d)\b/) || [])[1] || 0);
  const tituloAyuda = a.tituloOficial || a.titulo;
  let mejor = null;
  for (const e of sumarios) {
    const anyo = +String(e.publicacion || '').slice(0, 4);
    if (!anyo || anyo < anyoHoy - 1 || (anyoTitulo && anyo < anyoTitulo - 1)) continue;
    // Otra línea de la misma familia (p. ej. inversiones turísticas de pymes y autónomos frente a las de entidades
    // sin ánimo de lucro, sus gastos de actividad o las inversiones del comercio): si los dos títulos dicen a quién
    // se dirigen, qué pagan o de qué sector son y no coinciden, no es su convocatoria
    if (distintos(gruposDestinatarios(tituloAyuda), gruposDestinatarios(e.titulo))) continue;
    if (distintos(marcas(CONCEPTOS_GASTO, tituloAyuda), marcas(CONCEPTOS_GASTO, e.titulo))) continue;
    if (distintos(marcas(SECTORES, tituloAyuda), marcas(SECTORES, e.titulo))) continue;
    // Otra edición: si los dos títulos dicen de qué año o curso son y no comparten ninguno (p. ej. las obras
    // menores de 2026 frente a la convocatoria del ejercicio 2027, publicada en 2026), no es su convocatoria
    if (distintos(anyosTitulo(tituloAyuda), anyosTitulo(e.titulo))) continue;
    const t = norm(e.titulo);
    const n = palabras.filter((w) => t.includes(w)).length;
    if (n < necesarias) continue;
    if (!mejor || n > mejor.n || (n === mejor.n && e.publicacion > mejor.e.publicacion)) mejor = { n, e };
  }
  return mejor ? mejor.e.url : null;
}
// Sede de Álava: el plazo que da la sede («ABIERTO (09/06/2026 - 31/01/2027)», «Del 16 de marzo de 2026 a
// 24 de marzo de 2027») suele llegar hasta el fin de la justificación o del pago, no de la solicitud. Si la
// documentación de la pasada anterior (cache/fuentes/<id>.txt) trae el anuncio de la convocatoria en el BOTHA,
// se lee su fecha de publicación (cabecera «lunes, 8 de junio de 2026 • Núm. 65») y su plazo de presentación
// de solicitudes, y se calcula el cierre como con la BDNS y los boletines. Solo se usa si el anuncio es de esta
// convocatoria (comparte palabras del título y no es anterior al inicio que da la sede) y si la sede no habla
// de un plazo excepcional o ampliado.
export function finBothaAraba(a, textoFuente) {
  if (!String(a.id).startsWith('ara-')) return null;
  const ef = norm(a.estadoFuente || '');
  if (/excepcional|ampliaci|amplia|prorroga/.test(ef)) return null;
  const secciones = String(textoFuente || '').split(/^### /m).slice(1);
  const palabras = palabrasTitulo(a);
  // Inicio según la sede: primera fecha completa del texto de plazo
  const iniSede = fechaEn(ef, '');
  const anyoHoy = new Date().getUTCFullYear();
  const anyoTitulo = +((norm(a.tituloOficial || a.titulo).match(/\b(20\d\d)\b/) || [])[1] || 0);
  for (const sec of secciones) {
    const cab = sec.slice(0, sec.indexOf('\n'));
    const etiqueta = cab.split(': ')[0];
    const u = (cab.match(/(https?:\/\/\S+)$/) || [])[1];
    if (!u) continue;
    const esBotha = /botha\/Boletines\/20\d\d\//i.test(u);
    // Anuncio del BOTHA (no la normativa general) o ficha resumen de la convocatoria en PDF de la sede
    if (esBotha ? /decreto|normativa|norma foral/i.test(etiqueta) : !/convocatoria|bases|extracto/i.test(etiqueta)) continue;
    const cuerpo = sec.slice(cab.length + 1);
    const inicio = norm(cuerpo.slice(0, 2500));
    const comunes = palabras.filter((w) => inicio.includes(w)).length;
    if (comunes < Math.min(2, palabras.length) || !/subvenc|ayuda|convocatoria|beca|premio/.test(inicio)) continue;
    const pub = esBotha ? fechaEn(norm(cuerpo.slice(0, 300)), '') : null;
    if (esBotha && !pub) continue;
    // Anuncio de otra convocatoria (antigua o anterior al inicio que da la sede): no vale
    if (pub && (+pub.slice(0, 4) < anyoHoy - 1 || (anyoTitulo && +pub.slice(0, 4) < anyoTitulo - 1))) continue;
    if (pub && iniSede && new Date(pub) < new Date(new Date(iniSede).getTime() - 120 * 864e5)) continue;
    const plano = cuerpo.replace(/\s+/g, ' ');
    const trozos = [];
    for (const m of plano.matchAll(/plazo (?:de presentaci[oó]n de (?:las )?(?:solicitudes|instancias)|para (?:presentar|solicitar|realizar|la presentaci[oó]n de)(?: las)? solicitudes|para (?:presentar|solicitar)|de solicitud)[^]{0,350}/gi)) trozos.push(m[0]);
    const vale = pub
      ? (f) => f && f >= pub && (new Date(f) - new Date(pub)) / 864e5 <= 400
      : (f) => f && +f.slice(0, 4) >= Math.max(anyoHoy - 1, anyoTitulo) && +f.slice(0, 4) <= anyoHoy + 1;
    const c = finDeTrozos(trozos, pub, vale, true);
    if (c) return { ...c, publicacion: pub, url: u };
  }
  return null;
}
// Sin texto, lee el de la pasada anterior (cache/fuentes/<id>.txt); después de bajar la documentación se vuelve a
// llamar con el texto de esta pasada (ver «Cierre leído de la documentación nueva»).
function finAraba(a, textoNuevo) {
  if (!String(a.id).startsWith('ara-') || a.permanente) return;
  let texto = textoNuevo || '';
  if (!texto) { try { texto = fs.readFileSync(path.join('cache', 'fuentes', nombreFuente(a.id)), 'utf8'); } catch { return; } }
  const c = finBothaAraba(a, texto);
  if (!c) return;
  const generico = /^\s*abierto\s*\(/i.test(a.estadoFuente || '');
  const anyoConv = (c.publicacion || c.fin).slice(0, 4);
  if (!a.fin || (c.fin < a.fin && (a.fin.slice(0, 4) > anyoConv || generico))) {
    a.fin = c.fin; a.finCalculado = true;
    if (c.publicacion) a.publicacion = a.publicacion || c.publicacion;
  }
}

function estado(a) {
  // Procedimiento de euskadi.eus marcado «Histórico»: convocatoria pasada, aunque traiga fechas nuevas
  if (/^\s*hist[oó]rico\s*$/i.test(a.estadoFuente || '')) return 'cerrada';
  if (a.inicio && a.inicio > hoy) return 'proxima';
  if (a.fin && a.fin < hoy) return 'cerrada';
  if (a.fin || a.permanente) return 'abierta';
  if (a.abiertoSegunFuente || /abierto/i.test(a.estadoFuente || '')) return 'abierta';
  return 'sinfecha';
}

// "Convocatoria general de subvenciones 2026. Anexo nº 26: Euskaraz Baietz! ... 2026" -> "Euskaraz Baietz! ..."
function tituloSinEdicion(t) {
  let s = String(t || '')
    .replace(/^convocatoria general de subvenciones\s*(?:\d{4})?\s*[.,-]?\s*anexo\s*n?[º°o.]*\s*\d+\s*[:.\-]\s*/i, '')
    .replace(/\b(?:para|en|de|del)\s+(?:el\s+)?(?:a[nñ]o|ejercicio|curso)\s+(?:19|20)\d\d(?:\s*[-/]\s*(?:19|20)?\d\d)?,?\s*/gi, '')
    .replace(/\(?\b(?:a[nñ]o|ejercicio|curso|convocatoria)?\s*(?:19|20)\d\d(?:\s*[-/]\s*(?:19|20)?\d\d)?\b\)?/gi, '')
    .replace(/\s+(?:en|de|del|para|el|la|los|las)\s*$/i, '')
    .replace(/\s+([,.;:])/g, '$1').replace(/\s{2,}/g, ' ').replace(/[\s,.;:-]+$/, '').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : t;
}

const cuentaPorOrigen = (lista) => lista.reduce((m, a) => { m[a.origen] = (m[a.origen] || 0) + 1; return m; }, {});
// Primera vez que se ve cada ficha (tarea registro-primera-vez, 1/1/2027). cache/primera_vez.json guarda por id
// {primera, ultima, origen, fuentes: {<nombre de fuentes[]>: fecha en que esa fuente la trajo por primera vez}}; las
// fichas que ya estaban publicadas cuando empezó el registro llevan antes: true y no cuentan como nuevas. Con esto,
// por fuente y día: fichasNuevas (ids que no estaban, de esa fuente como origen; se recalcula igual en cada pasada del
// día) y fichasCambiadas (mismo id con otras fechas, enlaces o fuentes que en la publicación anterior; se suman las
// pasadas del día). Así se ve qué fuente trae cada convocatoria antes (p. ej. boletines frente a BDNS) sin tener que
// reconstruirlo comparando instantáneas de publico/ayudas.json en git. Las entradas sin ver en 400 días se borran.
const nombreFuenteReg = (n) => String(n || '').replace(/^Página de la convocatoria \(proyecto .*\)$/, 'Página de la convocatoria').trim() || 'sin nombre';
const huellaReg = (a) => JSON.stringify([a.inicio || '', a.fin || '', a.estadoFuente || '', a.url || '', a.bases || '', a.boletin || '', (a.fuentes || []).map((f) => f.url || f.nombre).sort()]);
function registroPrimeraVez(ayudas, previo) {
  const fecha = hoyMadrid();
  const archivo = path.join('cache', 'primera_vez.json');
  let pv = {};
  try { pv = JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch {}
  if (!pv || typeof pv !== 'object' || Array.isArray(pv)) pv = {};
  const antes = new Map(((previo && previo.ayudas) || []).map((a) => [a.id, a]));
  const nuevasPor = {}, cambiadasPor = {};
  let multi = 0;
  for (const a of ayudas) {
    let r = pv[a.id];
    if (!r) r = pv[a.id] = { primera: fecha, origen: a.origen, fuentes: {}, ...(antes.has(a.id) ? { antes: true } : {}) };
    r.ultima = fecha;
    for (const f of a.fuentes || []) { const n = nombreFuenteReg(f.nombre); if (!r.fuentes[n]) r.fuentes[n] = fecha; }
    if (Object.keys(r.fuentes).length > 1) multi++;
    if (r.primera === fecha && !r.antes) nuevasPor[a.origen] = (nuevasPor[a.origen] || 0) + 1;
    const b = antes.get(a.id);
    if (b && huellaReg(b) !== huellaReg(a)) cambiadasPor[a.origen] = (cambiadasPor[a.origen] || 0) + 1;
  }
  const limite = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
  for (const id of Object.keys(pv)) if (!pv[id] || (pv[id].ultima || '') < limite) delete pv[id];
  const ids = Object.keys(pv).sort();
  fs.writeFileSync(archivo, '{\n' + ids.map((id) => ' ' + JSON.stringify(id) + ': ' + JSON.stringify(pv[id])).join(',\n') + '\n}\n');
  log(`Primera vez: ${Object.values(nuevasPor).reduce((x, y) => x + y, 0)} fichas nuevas hoy ${JSON.stringify(nuevasPor)} · cambiadas en esta pasada ${JSON.stringify(cambiadasPor)} · ${multi} con más de una fuente`);
  return { nuevasPor, cambiadasPor };
}

// Lo que aporta cada fuente en esta pasada (tarea registro-por-fuente): leidos (registros que trae), nuevas (fichas
// publicadas con esa fuente como origen), duplicadas (registros que no entran porque ya estaban por otra fuente),
// unidas (registros que se suman como fuente a una ficha de otra), descargas, bytes y segundos. Se guarda en
// estado.json y en cache/historial_fuentes.json (una línea por fuente y día: la última pasada del día manda).
function registroPorFuente(estadoFuentes, { leidosPor, entraronPor, unidasPor, publicadasPor, nuevasPor = {}, cambiadasPor = {} }) {
  const fecha = hoyMadrid();
  const lineas = [];
  const archivo = path.join('cache', 'historial_fuentes.json');
  let hist = [];
  try { hist = JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch {}
  if (!Array.isArray(hist)) hist = [];
  const delDia = new Map(hist.filter((l) => l.fecha === fecha).map((l) => [l.fuente, l]));
  for (const [k, e] of Object.entries(estadoFuentes)) {
    const leidos = leidosPor[k] != null ? leidosPor[k] : e.registros || 0;
    const t = trafico[k] || { descargas: 0, bytes: 0 };
    Object.assign(e, { leidos, nuevas: publicadasPor[k] || 0, duplicadas: Math.max(0, leidos - (entraronPor[k] || 0)), unidas: unidasPor[k] || 0, descargas: t.descargas, bytes: t.bytes });
    if (t.sinCambios) e.sinCambios = t.sinCambios; else delete e.sinCambios;
    const d = delDia.get(k) || {};
    e.fichasNuevas = nuevasPor[k] || 0;
    e.fichasCambiadas = cambiadasPor[k] || 0;
    const fichasCambiadasDia = (d.fichasCambiadas || 0) + e.fichasCambiadas, pasadas = (d.pasadas || 0) + 1;
    lineas.push({ fecha, fuente: k, ok: !!e.ok, leidos: e.leidos, nuevas: e.nuevas, fichasNuevas: e.fichasNuevas, fichasCambiadas: fichasCambiadasDia, pasadas, duplicadas: e.duplicadas, unidas: e.unidas, descargas: e.descargas, bytes: e.bytes, segundos: e.segundos || 0, ...(t.sinCambios ? { sinCambios: t.sinCambios } : {}), ...(t.conValidador ? { conValidador: t.conValidador } : {}) });
  }
  for (const k of ['_fichas', '_otras']) if (trafico[k]) lineas.push({ fecha, fuente: k, descargas: trafico[k].descargas, bytes: trafico[k].bytes, ...(trafico[k].sinCambios ? { sinCambios: trafico[k].sinCambios } : {}), ...(trafico[k].conValidador ? { conValidador: trafico[k].conValidador } : {}) });
  const limite = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
  const nuevasClaves = new Set(lineas.map((l) => l.fecha + '|' + l.fuente));
  hist = hist.filter((l) => l.fecha >= limite && !nuevasClaves.has(l.fecha + '|' + l.fuente)).concat(lineas);
  fs.writeFileSync(archivo, '[\n' + hist.map((l) => ' ' + JSON.stringify(l)).join(',\n') + '\n]\n');
  log(`Registro por fuente: ${lineas.filter((l) => l.leidos != null).map((l) => `${l.fuente} ${l.leidos}→${l.nuevas} (dup ${l.duplicadas}, unidas ${l.unidas}, ${l.descargas} descargas, ${Math.round(l.bytes / 1024)} KB)`).join(' · ')}`);
}

async function main() {
  const previo = leerPrevio();
  const resultados = {};
  const estadoFuentes = {};
  for (const f of FUENTES) {
    const t0 = Date.now();
    fuenteActual = f.clave;
    try {
      const items = await f.mod.recoger(log);
      const caida = caidaBrusca(f.clave, items.length, previo);
      if (caida) throw Object.assign(new Error(`caída brusca: ${caida}`), { caida: true });
      resultados[f.clave] = items;
      estadoFuentes[f.clave] = { nombre: f.nombre, ok: true, registros: items.length, segundos: Math.round((Date.now() - t0) / 1000), erroresFicha: items.filter((x) => x.errorFicha).length };
      log(`${f.nombre}: ${items.length} registros`);
    } catch (e) {
      // Si una fuente falla, conservamos lo que había de ella en la publicación anterior
      // La publicación anterior no guarda los documentos que traía la fuente (p. ej. los «Documento de la
      // convocatoria» de la API de la BDNS van en _docs, que no se publica): sin ellos, el 22/11 la BDNS no respondió
      // y 138 fichas hechas perdieron esas secciones y volvieron a la cola (tarea bdns-documentos-perdidos-22nov).
      // Se toman del texto anterior (cache/fuentes/<id>.txt), en su orden y con su título, para volver a montarlo igual.
      const anteriores = conservarAnteriores(previo, f.clave);
      resultados[f.clave] = anteriores;
      estadoFuentes[f.clave] = { nombre: f.nombre, ok: false, error: String(e.message || e), registros: anteriores.length, conservados: true, ...(e.caida ? { caidaBrusca: true } : {}) };
      log(`ERROR en ${f.nombre}: ${e.message || e}`);
    }
  }

  fuenteActual = '_fichas';
  const leidosPor = Object.fromEntries(Object.entries(resultados).map(([k, v]) => [k, v.length]));
  const unidasPor = {};
  for (const k in resultados) for (const a of resultados[k]) a.origen = a.origen || k;
  let ayudas = unir([...(resultados.euskadi || []), ...(resultados.gipuzkoa || []), ...(resultados.araba || [])], resultados.bdns || []);
  // Boletines: solo lo que no tenemos ya (mismo código BDNS o mismo título en el mismo ámbito)
  {
    const ids = new Set(ayudas.map((a) => a.id));
    const kAy = ayudas.map((a) => ({ k: claves(a.titulo), amb: a.ambito.nombre }));
    let dup = 0, conFecha = 0;
    // Convocatorias de la BDNS sin fecha de publicación (muchas municipales de Bizkaia) cuyo plazo cuenta desde
    // ella: se toma la fecha del anuncio en el boletín (mismo código BDNS o, si es de la BDNS, mismo título en el
    // mismo ámbito) para que finDelTexto pueda calcular el cierre. Si la BDNS no trae el cierre, vale el del boletín.
    const fechaDelBoletin = (a, b) => {
      if (!a || a.publicacion || !b.publicacion || !String(a.id).startsWith('bdns-')) return;
      a.publicacion = b.publicacion; a.publicacionFuente = (b.fuentes && b.fuentes[0] && b.fuentes[0].nombre) || 'Boletín oficial'; conFecha++;
      if (!a.fin && b.fin && !a.permanente) { a.fin = b.fin; a.inicio = a.inicio || b.inicio; a.finCalculado = true; }
    };
    // Extractos con el número de la BDNS (BOB, BOG y BOTHA; tarea unir-extractos-boletin-bdns): se unen con la
    // convocatoria de la BDNS de ese número (o con la ayuda en la que ya se unió) y, si no está, con otro anuncio de
    // los boletines del mismo número. El anuncio queda como fuente de esa ayuda y su texto como documento al final
    // («### Extracto del boletín…», que no cambia la huella de la ficha: ver sinExtractosUnidos en textos.js).
    const porBdns = new Map();
    for (const a of ayudas) for (const r of [String(a.id).startsWith('bdns-') ? String(a.id).slice(5) : '', a.bdns ? String(a.bdns) : '']) if (r && !porBdns.has(r)) porBdns.set(r, a);
    let unidos = 0;
    const adjunta = (a, b) => {
      unidos++;
      const f = b.fuentes && b.fuentes[0];
      a.fuentes = a.fuentes || [];
      if (f && !a.fuentes.some((x) => x.url === f.url)) a.fuentes.push({ nombre: f.nombre, url: f.url });
      const t = b._ficha || b._texto;
      if (t) (a._extractos = a._extractos || []).push({ nombre: (f && f.nombre) || 'Boletín oficial', url: b.url, texto: t });
    };
    // Por título solo si es casi igual y único en ese ámbito, y después de los cruces por código (que mandan)
    const porTitulo = [];
    for (const b of resultados.boletines || []) {
      const ya = b.bdnsRef && porBdns.get(String(b.bdnsRef));
      if (ya) { dup++; fechaDelBoletin(ya, b); adjunta(ya, b); continue; }
      if (b.bdnsRef) porBdns.set(String(b.bdnsRef), b);
      const kb = claves(b.titulo);
      const i = kAy.findIndex((x) => x.amb === b.ambito.nombre && parecido(kb, x.k) >= 0.6);
      if (i >= 0) {
        dup++;
        const casi = kAy.map((x, j) => (x.amb === b.ambito.nombre && parecido(kb, x.k) >= 0.8 ? j : -1)).filter((j) => j >= 0);
        if (!b.bdnsRef && casi.length === 1) porTitulo.push([ayudas[casi[0]], b]);
        continue;
      }
      ayudas.push(b);
    }
    // El anuncio unido por título queda también como fuente de esa ficha (no cambia su texto ni su huella)
    for (const [a, b] of porTitulo) {
      fechaDelBoletin(a, b);
      const f = b.fuentes && b.fuentes[0];
      a.fuentes = a.fuentes || [];
      if (f && !a.fuentes.some((x) => x.url === f.url)) a.fuentes.push({ nombre: f.nombre, url: f.url });
    }
    unidasPor.boletines = unidos + porTitulo.length;
    log(`Boletines: ${(resultados.boletines || []).length - dup} ayudas nuevas (${dup} ya estaban por otras fuentes, ${unidos} unidas por el número de la BDNS; ${conFecha} de la BDNS toman la fecha de publicación del boletín)`);
  }
  // Convocatorias de la BDNS que siguen sin fecha de publicación (su anuncio en el BOB es anterior a los 45 días de
  // los boletines): se busca su código BDNS en los sumarios del BOB del año (boletines.sumariosBob, con caché) y se
  // toma la fecha del anuncio para que finDelTexto calcule el cierre (tarea bdns-fecha-bob-antiguas, 18/11).
  try {
    const sin = ayudas.filter((a) => String(a.id).startsWith('bdns-') && !a.publicacion && a.bdns);
    if (sin.length) {
      const porCodigo = await boletines.sumariosBob(log);
      const halladas = [];
      for (const a of sin) {
        const b = porCodigo[String(a.bdns)];
        if (!b) continue;
        a.publicacion = b.publicacion; a.publicacionFuente = 'Boletín Oficial de Bizkaia';
        halladas.push(a.id);
      }
      log(`BDNS sin fecha de publicación: ${sin.length}; encontrada en los sumarios del BOB del año: ${halladas.length}${halladas.length ? ' · ' + halladas.slice(0, 40).join(', ') : ''}`);
    }
  } catch (e) { log(`BDNS sin fecha de publicación (sumarios del BOB): ${e.message}`); }
  // Prestaciones permanentes: solo las que no llegan ya por otra fuente (misma página o mismo título en el mismo ámbito)
  {
    const urls = new Set(ayudas.map((a) => a.url));
    const kAy = ayudas.map((a) => ({ k: claves(a.titulo), amb: a.ambito.nombre }));
    const nuevas = (resultados.prestaciones || []).filter((p) => !urls.has(p.url) && !kAy.some((x) => x.amb === p.ambito.nombre && parecido(claves(p.titulo), x.k) >= 0.8));
    ayudas.push(...nuevas);
    log(`Prestaciones permanentes: ${nuevas.length} nuevas`);
    // CDTI (tarea cdti-reembolsables): mismos criterios, para no repetir un instrumento que ya llegue por otra fuente
    const nuevasCdti = (resultados.cdti || []).filter((p) => !urls.has(p.url) && !kAy.some((x) => x.amb === p.ambito.nombre && parecido(claves(p.titulo), x.k) >= 0.8));
    ayudas.push(...nuevasCdti);
    log(`CDTI: ${nuevasCdti.length} nuevas`);
    // UPV/EHU (tarea upv-ehu-becas): mismos criterios
    const nuevasEhu = (resultados.ehu || []).filter((p) => !urls.has(p.url) && !kAy.some((x) => x.amb === p.ambito.nombre && parecido(claves(p.titulo), x.k) >= 0.8));
    ayudas.push(...nuevasEhu);
    log(`UPV/EHU: ${nuevasEhu.length} nuevas`);
    // Mondragon Unibertsitatea (tarea fuente-mondragon): mismos criterios que la UPV/EHU
    const nuevasMu = (resultados.mondragon || []).filter((p) => !urls.has(p.url) && !kAy.some((x) => x.amb === p.ambito.nombre && parecido(claves(p.titulo), x.k) >= 0.8));
    ayudas.push(...nuevasMu);
    log(`Mondragon: ${nuevasMu.length} nuevas`);
    // Sede de Vitoria-Gasteiz (tarea capitales): mismos criterios, para no repetir lo que ya llega por la BDNS o el BOTHA
    const nuevasVg = (resultados.vitoria || []).filter((p) => !urls.has(p.url) && !kAy.some((x) => x.amb === p.ambito.nombre && parecido(claves(p.titulo), x.k) >= 0.6));
    ayudas.push(...nuevasVg);
    log(`Vitoria-Gasteiz (sede): ${nuevasVg.length} nuevas de ${(resultados.vitoria || []).length}`);
    // Web de Donostia (tarea capitales-donostia): mismos criterios que Vitoria-Gasteiz, para no repetir lo que ya llega por la BDNS o el BOG
    const nuevasDss = (resultados.donostia || []).filter((p) => !urls.has(p.url) && !kAy.some((x) => x.amb === p.ambito.nombre && parecido(claves(p.titulo), x.k) >= 0.6));
    ayudas.push(...nuevasDss);
    log(`Donostia (web): ${nuevasDss.length} nuevas de ${(resultados.donostia || []).length}`);
    // Catálogo de Oarsoaldea (tarea oarsoaldea-catalogo): mismos criterios que las capitales, para no repetir lo que ya llega por la BDNS o el BOG
    const nuevasOarso = (resultados.oarsoaldea || []).filter((p) => !urls.has(p.url) && !kAy.some((x) => (x.amb === p.ambito.nombre || p.ambito.municipios?.includes(x.amb)) && parecido(claves(p.titulo), x.k) >= 0.6));
    ayudas.push(...nuevasOarso);
    log(`Oarsoaldea: ${nuevasOarso.length} nuevas de ${(resultados.oarsoaldea || []).length}`);
    // Fundaciones privadas en el BOE (tarea fuente-boe-fundaciones): mismos criterios, para no repetir una beca que ya llegue por la BDNS o por cache/ayudas_extra.json
    const nuevasBoeF = (resultados.boefundaciones || []).filter((p) => !urls.has(p.url) && !kAy.some((x) => parecido(claves(p.titulo), x.k) >= 0.8));
    ayudas.push(...nuevasBoeF);
    log(`BOE fundaciones: ${nuevasBoeF.length} nuevas de ${(resultados.boefundaciones || []).length}`);
    // Fundación SGAE (tarea fuente-fundacion-sgae): mismos criterios, para no repetir una convocatoria que ya llegue por el BOE o la BDNS
    const nuevasSgae = (resultados.sgae || []).filter((p) => !urls.has(p.url) && !kAy.some((x) => parecido(claves(p.titulo), x.k) >= 0.8));
    ayudas.push(...nuevasSgae);
    log(`Fundación SGAE: ${nuevasSgae.length} nuevas de ${(resultados.sgae || []).length}`);
    // Fundación MAPFRE (tarea fuente-fundacion-mapfre): mismos criterios, para no repetir una convocatoria que ya llegue por el BOE o cache/ayudas_extra.json
    const nuevasMapfre = (resultados.mapfre || []).filter((p) => !urls.has(p.url) && !kAy.some((x) => parecido(claves(p.titulo), x.k) >= 0.8));
    ayudas.push(...nuevasMapfre);
    log(`Fundación MAPFRE: ${nuevasMapfre.length} nuevas de ${(resultados.mapfre || []).length}`);
    // AECC (tarea fuente-aecc): mismos criterios, para no repetir una convocatoria que ya llegue por el BOE o cache/ayudas_extra.json
    const nuevasAecc = (resultados.aecc || []).filter((p) => !urls.has(p.url) && !kAy.some((x) => parecido(claves(p.titulo), x.k) >= 0.8));
    ayudas.push(...nuevasAecc);
    log(`AECC: ${nuevasAecc.length} nuevas de ${(resultados.aecc || []).length}`);
  }
  // Ayudas añadidas por la tarea a partir de noticias, y marca de posibles noticias (se cotejan antes de publicar)
  try { ayudas.push(...extras(log)); } catch (e) { log(`Extras: ${e.message}`); }
  for (const a of ayudas) if (esPosibleNoticia(a)) a.posibleNoticia = true;
  let europa = [];
  const t0Ue = Date.now();
  fuenteActual = 'europa';
  const topicsExtra = ayudas.filter((a) => String(a.id || '').startsWith('extra-')).map((a) => topicDeUrl(a.url)).filter(Boolean);
  try { europa = await convocatoriasUE(log, topicsExtra); } catch (e) { log(`UE: ${e.message}`); }
  fuenteActual = '_fichas';
  const segundosUe = Math.round((Date.now() - t0Ue) / 1000);
  let leidosUe = 0;
  if (!europa.length) { try { europa = JSON.parse(fs.readFileSync(path.join('cache', 'europa.json'), 'utf8')); } catch {} }
  try { textoTopicsExtra(ayudas, europa, log); } catch (e) { log(`UE topics de extras: ${e.message}`); }
  // Convocatorias europeas que se piden sin consorcio: solo las que no están ya (por noticias o en cache/ayudas_extra.json)
  try {
    const urls = ayudas.map((a) => a.url || '');
    const directas = ayudasDirectasUE(europa, log);
    leidosUe = directas.length;
    // Caída brusca (tarea fuente-caida-brusca): el 25 y 26/12 la UE leyó 4 de 29 con 0 bytes y pasó de 23 fichas a 1;
    // en ese caso se conservan las fichas de la UE de la publicación anterior, como cuando una fuente falla.
    const caidaUe = previo ? caidaBrusca('europa', directas.length, previo) : '';
    const nuevas = caidaUe
      ? conservarAnteriores(previo, 'europa', (a) => !urls.includes(a.url))
      : directas.filter((u) => { const top = u._texto.match(/Identificador: (\S+)/)[1].toLowerCase(); return !urls.some((x) => x === u.url || x.toLowerCase().includes('/' + top)); });
    for (const u of nuevas) if (esPosibleNoticia(u)) u.posibleNoticia = true;
    ayudas.push(...nuevas);
    log(caidaUe ? `ERROR en UE (caída brusca: ${caidaUe}): se conservan ${nuevas.length} fichas de la publicación anterior` : `UE: ${nuevas.length} convocatorias directas nuevas en la lista`);
    estadoFuentes.europa = caidaUe
      ? { nombre: 'Funding & Tenders Portal (Comisión Europea), convocatorias sin consorcio', ok: false, error: `caída brusca: ${caidaUe}`, caidaBrusca: true, registros: nuevas.length, conservados: true, segundos: segundosUe, erroresFicha: 0 }
      : { nombre: 'Funding & Tenders Portal (Comisión Europea), convocatorias sin consorcio', ok: europa.length > 0, registros: nuevas.length, segundos: segundosUe, erroresFicha: 0 };
  } catch (e) { log(`UE directas: ${e.message}`); estadoFuentes.europa = { nombre: 'Funding & Tenders Portal (Comisión Europea), convocatorias sin consorcio', ok: false, error: String(e.message || e), registros: 0 }; }
  unidasPor.bdns = unidasUnir;
  leidosPor.europa = leidosUe;
  const entraronPor = cuentaPorOrigen(ayudas);
  { // Duplicados exactos (misma ayuda registrada dos veces)
    const vistos = new Set();
    ayudas = ayudas.filter((a) => { const k = norm(a.titulo) + '|' + a.ambito.nombre + '|' + (a.fin || ''); if (vistos.has(k)) return false; vistos.add(k); return true; });
  }
  try { await enriquecer(ayudas.filter((a) => a.origen !== 'euskadi')); } catch (e) { log(`Aviso: no se pudieron completar fichas: ${e.message}`); }
  // Fuera las que no puede solicitar cualquiera (nominativas, directas, a una entidad concreta)
  const antes = ayudas.length;
  ayudas = ayudas.filter((a) => !bdns.RUIDO.test(a.titulo) && !((String(a.id).startsWith('bdns-') || a.origen === 'boletines') && bdns.tituloDeEntidad(a.titulo)) && !/a efectos de mera noticia|se incluye en secci[oó]n de convocatorias para una mayor visibilidad/i.test(a.resumen || '') && !/no es una convocatoria (de subvenciones )?abierta|s[oó]lo pueden (formalizar|presentar)[^.]{0,60}(presupuestos|nominativ)/i.test(a.resumen || '') && !/^(?:[Ss]ubvenci[oó]n|[Aa]yuda|[Aa]portaci[oó]n) (?:a|al|para) (?:la |el )?[A-ZÑ]{2,}\b/.test(a.titulo));
  log(`Descartadas ${antes - ayudas.length} no solicitables`);
  // Líneas que no informan al solicitante: avisos en mayúsculas, códigos internos, enlaces a otras secciones
  const lineaUtil = (l) => {
    const t = l.trim();
    if (!t) return false;
    const letras = t.replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g, '');
    if (letras.length > 25 && letras === letras.toUpperCase()) return false;
    if (/^(información de contacto|código|organismos?|normativa|tramitación|ver más|más información)$/i.test(t)) return false;
    if (!/\s/.test(t) && t.length > 12) return false;
    if (/^revie\b|red vasca de información europea|acceso a otros contenidos/i.test(t)) return false;
    return true;
  };
  const limpiaTexto = (t) => String(t || '').split('\n').filter(lineaUtil).join('\n')
    .replace(/\s*N\.?\s*º\s*\d+\s+\w+\s+\d{1,2} de \w+ de \d{4}\s+BOLET[IÍ]N OFICIAL DEL PA[IÍ]S VASCO\s+\d{4}\/\d+\s*\(\d+\/\d+\)\s*/gi, ' ')
    .replace(/\s*BOLET[IÍ]N OFICIAL (?:DEL PA[IÍ]S VASCO|DE BIZKAIA|DE GIPUZKOA|DEL TERRITORIO HIST[OÓ]RICO DE [AÁ]LAVA)[^\n]{0,60}/gi, ' ')
    .replace(/[ \t]{2,}/g, ' ').trim();
  // Requisitos genéricos que piden todas las ayudas públicas: no aportan y confunden (se resumen en una nota en la app)
  const GENERICO = /condenad|sancionad|para[ií]so fiscal|reintegro|obligaciones tributarias|seguridad social|poder de representaci|legalmente constituid|identidad de|prohibici|lgtbi|plan de igualdad|sobrefinanciaci|cuota.*reserva|actividades econ[oó]micas|resoluci[oó]n firme|orden de recuperaci|deslocalizaci|ley org[aá]nica 1\/2002|declaraci[oó]n responsable|discriminaci|al corriente|procedimiento de reintegro|ayudas? ilegal|empresas? en crisis|inhabilit|minimis|cumplimiento de las obligaciones/i;
  // Destinatarios de la BDNS en lenguaje claro
  const QUIEN_BDNS = [
    [/f[ií]sicas que no desarrollan/i, 'Particulares (personas que no tienen actividad económica)'],
    [/pyme y personas f[ií]sicas que desarrollan|f[ií]sicas que desarrollan/i, 'Autónomos y pymes'],
    [/gran empresa/i, 'Grandes empresas'],
    [/jur[ií]dicas que no desarrollan/i, 'Asociaciones, fundaciones y otras entidades sin actividad económica'],
    [/sin personalidad jur[ií]dica/i, 'Comunidades de propietarios y otras agrupaciones sin personalidad jurídica'],
    [/entidades locales|administraci/i, 'Ayuntamientos y otras administraciones'],
  ];
  const ORG_POR_AMBITO = (a) => a.ambito.nivel === 'municipio' ? `Ayuntamiento de ${a.ambito.nombre.split(' / ')[0]}` : a.ambito.nivel === 'territorio' ? `Diputación Foral de ${a.ambito.nombre === 'Araba/Álava' ? 'Álava' : a.ambito.nombre}` : a.ambito.nivel === 'estado' ? (a.ambito.convocante || 'Gobierno de España') : a.ambito.nivel === 'ue' ? 'Unión Europea' : 'Gobierno Vasco';
  // Tipo de solicitante a partir de "a quién va dirigido" (o del título si la fuente no lo dice)
  const TIPO = {
    particular: /personas f[ií]sicas que no desarrollan|^personas f[ií]sicas$|^personas$|particular|unidad(es)? de convivencia|familias|j[oó]venes|estudiantes|alumnado|personas (desemplead|mayores|con discapacidad|trabajadoras|residentes|empadronad|propietari|inquilin|arrendatari|v[ií]ctimas)|pensionistas|ciudadan[ií]a|comunidades de (personas )?propietari|deportistas|personal investigador|investigador(es|as)|menor(es)? a (su )?cargo|mujeres/i,
    autonomo: /aut[oó]nom|personas f[ií]sicas que desarrollan|pyme y personas f[ií]sicas|profesionales/i,
    empresa: /empresa|pyme|sociedad(es)? (mercantil|limitada|an[oó]nima|laboral)|cooperativa|personas jur[ií]dicas privadas|comercios?\b|establecimientos|explotaciones/i,
    asociacion: /asociaci|fundaci|sin [aá]nimo de lucro|personas jur[ií]dicas que no desarrollan|personas jur[ií]dicas privadas|tercer sector|clubs?\b|clubes|federaci|ongd?\b|cofrad[ií]as|centros vascos|euskal etxeak|entidades (privadas|colaboradoras|sociales)/i,
    ayuntamiento: /ayuntamiento|entidades locales|mancomunidad|cuadrilla|concejo|agencias de desarrollo|administraci[oó]n|universidades|centros tecnol[oó]gicos|centros de investigaci/i,
  };
  const tiposDe = (texto) => Object.keys(TIPO).filter((k) => TIPO[k].test(texto));
  // Nombres de organismos coherentes: entidad corta y reconocible + detalle (departamento) aparte
  const ENTIDADES = [
    [/lanbide/i, 'Lanbide'], [/osakidetza/i, 'Osakidetza'], [/\bspri\b|agencia vasca de desarrollo empresarial/i, 'SPRI'],
    [/\beve\b|ente vasco de la energ/i, 'EVE'], [/emakunde/i, 'Emakunde'], [/osalan/i, 'Osalan'], [/elankidetza/i, 'eLankidetza'],
    [/etxepare/i, 'Instituto Vasco Etxepare'], [/\bhabe\b/i, 'HABE'], [/\bhazi\b/i, 'HAZI'], [/ihobe/i, 'Ihobe'], [/basquetour/i, 'Basquetour'],
    [/gogora/i, 'Gogora'], [/bioef/i, 'BIOEF'], [/kontsumobide/i, 'Kontsumobide'], [/\bivap\b/i, 'IVAP'], [/etxebide/i, 'Etxebide'],
    [/ikerbasque/i, 'Ikerbasque'], [/uni[oó]n europea/i, 'Unión Europea'], [/bilbao ekintza/i, 'Bilbao Ekintza'], [/bilbao kirolak/i, 'Bilbao Kirolak'],
    [/surbisa/i, 'Surbisa'], [/donostia sustapena|fomento de san sebasti/i, 'Fomento de San Sebastián'], [/donostia kultura/i, 'Donostia Kultura'],
    [/inguralde/i, 'Inguralde'], [/behargintza/i, 'Behargintza'],
  ];
  const PEQ = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'a', 'en', 'para', 'con', 'por']);
  const tituloDepto = (t) => {
    let x = ortografia(String(t || '').replace(/\s+/g, ' ').trim()).replace(/ling[uü]istica/gi, 'Lingüística');
    if (!x) return '';
    if (!/^(departamento|viceconsejer|direcci|delegaci|secretar|servicio|lehendakaritza|instituto|agencia)/i.test(x)) x = 'Departamento de ' + x;
    return x.split(' ').map((w, i) => (i > 0 && PEQ.has(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
  };
  // Listas limpias: sin guiones/letras de numeración y sin encabezados que repiten el nombre de la sección
  const REDUNDANTE = /^((sujetos|personas|entidades)\s+)?(beneficiari|destinatari|solicitantes)[\w/]*(\s+(del programa|de (la|las|esta|estas|los) (ayudas?|subvenci\w*|programa|convocatoria))[^.]*)?\s*:?$|^podr[aá]n (ser beneficiari|solicitar|acogerse|optar)[^.]*:$|^requisitos( que deben cumplir[^.]*)?:?$|^(a qui[eé]n va dirigid[oa]|qui[eé]n puede (pedir|solicitar)la)\s*:?$/i;
  const limpiaLista = (txt) => String(txt || '').split('\n')
    .map((l) => l.replace(/^\s*(?:[-–—•·*]|(?:[a-zA-Z]|[ivxIVX]{1,4}|\d{1,2})[.)])\s*/, '').trim())
    .filter((l) => l && !REDUNDANTE.test(l)).join('\n');
  // Organismo: siempre un registro de la tabla maestra (recolector/organismos.js), nunca el texto de la web
  // Sin preguntas en los textos: la pregunta es el título de la sección. El texto que sigue a una pregunta
  // va a la sección que corresponde («¿Qué requisitos…?» → Requisitos; «¿Quién puede…?» → Quién puede pedirla;
  // «¿Cuánto…?» → Cuánto puedes recibir). Fuera también los textos de enlaces («Folleto (PDF, 629 KB)»).
  const ENLACE_TXT = /\((pdf|docx?|xlsx?|odt|ods|zip|rtf|pptx?)\b[^)]*\)|\b\d+([.,]\d+)?\s*(kb|mb)\b/i;
  const destinoDe = (q) => (/requisit|condicion|deben cumplir/i.test(q) ? 'requisitos' : /qui[eé]n|beneficiari|dirigid|destinatari|personas|entidades/i.test(q) ? 'dirigido' : /cu[aá]nt|importe|cuant[ií]a|euros/i.test(q) ? 'cuantia' : 'resumen');
  const REQ_INF = /^(no\s+(tener|estar|ser|haber|disponer|poseer|percibir|recibir|figurar|hallarse|encontrarse|incurrir|superar|ser\s)|tener|estar|ser|haber|disponer|poseer|acreditar|contar con|cumplir|residir|hallarse|encontrarse|figurar|estar empadronad|ostentar|ser titular|carecer)\b/i;
  const PERFIL_RE = /\baños\b|edad|empadronad|residir|residencia|ingresos|renta\b|unidad (familiar|de convivencia)|discapacidad|desemplead|demandante de empleo/i;
  const repartePreguntas = (a) => {
    const destino = { resumen: [], requisitos: [], dirigido: [], cuantia: [] };
    for (const campo of ['resumen', 'cuantia', 'dirigido']) {
      let actual = campo;
      for (const l of String(a[campo] || '').split('\n').map((x) => x.trim()).filter(Boolean)) {
        if (ENLACE_TXT.test(l)) continue;
        if (/^¿[^?]{3,}\?$/.test(l)) { const d = destinoDe(l); actual = d === 'resumen' ? campo : d; continue; }
        // Frases que empiezan en infinitivo de condición («Tener…», «Estar…», «No haber…») son requisitos;
        // si describen el perfil de la persona (edad, residencia, ingresos), van a «Quién puede pedirla»
        const sinMarca = l.replace(/^\s*(?:[-–—•·*]|(?:[a-zA-Z]|\d{1,2})[.)])\s*/, '');
        if (actual !== 'requisitos' && REQ_INF.test(sinMarca)) { destino[PERFIL_RE.test(sinMarca) && actual !== 'dirigido' ? 'dirigido' : PERFIL_RE.test(sinMarca) ? 'dirigido' : 'requisitos'].push(sinMarca); continue; }
        destino[actual].push(l);
      }
    }
    a.resumen = destino.resumen.join('\n');
    a.cuantia = destino.cuantia.join('\n');
    a.dirigido = destino.dirigido.join('\n');
    const req = (a.requisitos || []).filter((l) => !ENLACE_TXT.test(l) && !/^¿[^?]*\?$/.test(l.trim()));
    a.requisitos = [...req, ...destino.requisitos.filter((l) => !req.includes(l))];
  };
  // Convocantes de fuera de Euskadi (BDNS): llegan en minúsculas y con el artículo al final («Ayuntamiento de viso del
  // alcor, el»). Mayúscula inicial en cada palabra salvo partículas (de, del, la, i, d'…), artículo delante del topónimo
  // («Ayuntamiento de El Viso del Alcor», «Ayuntamiento de L'Olleria») y siglas entre paréntesis en mayúsculas. Solo se
  // toca un nombre que no trae mayúsculas propias (después de la primera letra).
  const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'i', 'en', 'para', 'a', 'al', 'o', 'u', 'por', 'con', 'sin', 'sobre', 'da', 'do', 'das', 'dos', 'des', 'les', 'et']);
  const mayIni = (w) => w.charAt(0).toUpperCase() + w.slice(1);
  const capPalabra = (w, primera) => {
    const m = /^([(¿"«]*)(.*?)([)"»,.;:]*)$/.exec(w);
    let [, pre, cuerpo, post] = m;
    if (!cuerpo) return w;
    if (pre.includes('(') && post.includes(')') && /^\p{L}{2,5}$/u.test(cuerpo)) return pre + cuerpo.toUpperCase() + post;
    if (!PARTICULAS.has(cuerpo) && /^(?:i{1,3}|iv|v|vi{0,3}|ix|x{1,3})$/.test(cuerpo)) return pre + cuerpo.toUpperCase() + post;
    const partes = cuerpo.split(/([-/])/).map((t, i) => {
      if (t === '-' || t === '/') return t;
      const ap = /^([dli])['’](.+)$/.exec(t);
      if (ap) return (primera && i === 0 ? ap[1].toUpperCase() : ap[1]) + "'" + mayIni(ap[2]);
      if (!(primera && i === 0) && PARTICULAS.has(t)) return t;
      return mayIni(t);
    });
    return pre + partes.join('') + post;
  };
  const capFrase = (t) => t.split(/\s+/).filter(Boolean).map((w, i) => capPalabra(w, i === 0)).join(' ');
  const nombreConvocante = (s) => {
    s = String(s || '').trim();
    if (!s || /\p{Lu}/u.test(s.slice(1))) return s;
    s = s.toLowerCase();
    let art = '';
    const ma = /^(.*\S),\s*(el|la|los|las|l['’]|lo|o|a|os|as|es|sa|ses|els)\s*$/.exec(s);
    if (ma) { s = ma[1]; art = ma[2].replace('’', "'"); }
    let out = capFrase(s);
    if (art) {
      const A = mayIni(art);
      const sep = /'$/.test(A) ? '' : ' ';
      const md = /^(.*?\sde\s)(.+)$/i.exec(out);
      out = md ? md[1] + A + sep + mayIni(md[2]) : A + sep + mayIni(out);
    }
    return out;
  };
  // El convocante es la misma entidad que el organismo (abreviada o con una errata): no se repite en organismoCompleto
  const mismaEntidad = (conv, nom) => {
    const sa = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const n = sa(nom);
    const toks = sa(conv).split(/[^a-z0-9ñç]+/).filter((t) => t.length >= 4);
    return toks.length > 0 && toks.filter((t) => n.includes(t)).length / toks.length >= 0.8;
  };
  const normalizaOrganismo = (a) => {
    const fuente = organismoCorto(String(a.organismo || '').trim());
    // Administración del Estado: «Gobierno de España - Ministerio de …» (el ministerio sale del nivel 2 de la BDNS)
    // Otras comunidades, entidades locales y otros convocantes abiertos a toda España o al País Vasco (bdns.js,
    // ámbito con «convocante»): el organismo es el propio convocante, no el Gobierno de España
    // Fundaciones y obras sociales privadas de ámbito estatal (lectores mapfre, sgae, aecc, BOE fundaciones…): su propio
    // registro de la tabla, marcado como privada, en vez de «Gobierno de España»
    const fu = a.ambito && a.ambito.nivel === 'estado' ? fundacion(fuente) : null;
    if (fu) {
      Object.assign(a, { organismoFuente: fuente, organismoId: fu.id, organismo: fu.corto, organismoCompleto: fu.completo, organismoEu: fu.eu, organismoCompletoEu: fu.completoEu || fu.eu, privada: true });
      delete a.revisarOrganismo; delete a.organismoDetalle; delete a.ministerio;
      return;
    }
    if (a.ambito && a.ambito.nivel === 'estado' && a.ambito.convocante) {
      const nom = nombreConvocante(fuente || a.ambito.convocante);
      const conv = nombreConvocante(a.ambito.convocante);
      const completo = conv && norm(conv) !== norm(nom) && !norm(nom).includes(norm(conv)) && !mismaEntidad(conv, nom) ? `${conv} - ${nom}` : nom;
      Object.assign(a, { organismoFuente: fuente, organismoId: 'fuera-euskadi', organismo: nom, organismoCompleto: completo, organismoEu: nom, organismoCompletoEu: completo });
      delete a.revisarOrganismo; delete a.organismoDetalle; delete a.ministerio; delete a.privada;
      return;
    }
    if (a.ambito && a.ambito.nivel === 'estado') {
      // Organismo estatal con entrada propia en la tabla (CDTI, ICEX, IDAE…): ese, en vez del ministerio
      const ent = estatal(fuente);
      if (ent) {
        Object.assign(a, { organismoFuente: fuente, organismoId: ent.id, organismo: ent.corto, organismoCompleto: ent.completo, organismoEu: ent.eu, organismoCompletoEu: ent.completoEu });
        delete a.revisarOrganismo; delete a.organismoDetalle; delete a.ministerio;
        return;
      }
      const min = String(a.ministerio || '').toLowerCase().replace(/(^|\s)(\S)/g, (m, e, c) => e + c.toUpperCase()).replace(/\b(De|Del|La|Las|Los|Y|E|Para|El|En|Con|A|Al)\b/g, (w) => w.toLowerCase());
      Object.assign(a, { organismoFuente: fuente, organismoId: 'estado', organismo: 'Gobierno de España', organismoCompleto: min ? `Gobierno de España - ${min}` : 'Gobierno de España', organismoEu: 'Espainiako Gobernua', organismoCompletoEu: min ? `Espainiako Gobernua - ${min}` : 'Espainiako Gobernua' });
      delete a.revisarOrganismo; delete a.organismoDetalle; delete a.ministerio;
      return;
    }
    const { id, revisar } = resolver(fuente, a.ambito);
    const o = POR_ID[id] || POR_ID.gv;
    a.organismoFuente = fuente;
    a.organismoId = o.id;
    a.organismo = o.corto;
    a.organismoCompleto = o.completo;
    a.organismoEu = o.eu;
    a.organismoCompletoEu = o.completoEu || o.eu;
    if (o.privada) a.privada = true; else delete a.privada;
    delete a.organismoDetalle;
    if (revisar || !POR_ID[id]) a.revisarOrganismo = true; else delete a.revisarOrganismo;
  };
  ayudas.forEach(normalizaOrganismo);
  for (const a of ayudas) {
    {
      const lineas = String(a.dirigido || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^(requisitos|obligaciones|los requisitos)/i.test(l));
      let tipos = [...new Set(lineas.flatMap(tiposDe))];
      if (!tipos.length) tipos = tiposDe(a.titulo);
      a.para = tipos;
    }
    if (a.origen === 'bdns' && a.dirigido) {
      const lineas = a.dirigido.split('\n').filter((l) => !/:\s*$/.test(l)).map((l) => { const m = QUIEN_BDNS.find(([re]) => re.test(l)); return m ? m[1] : l; });
      a.dirigido = [...new Set(lineas)].join('\n');
    }
    if (a.origen === 'bdns' && /^Finalidad: /.test(a.resumen || '')) {
      a.area = a.resumen.replace(/^Finalidad: /, '');
      a.resumen = '';
    }
    // Lo que dice cuánto dinero se puede recibir va a la cuantía, esté donde esté en la fuente
    {
      const DINERO = /(\d[\d.]*(?:,\d+)?\s*(?:€|euros?)|\d+\s*(?:%|por ciento))/i;
      const ES_IMPORTE = /m[aá]xim[oa] (de )?\d|hasta (un m[aá]ximo de )?\d|importe|cuant[ií]a|subvenci[oó]n (de|ser[aá])|ayuda (de|ser[aá]|directa)|ascender[aá]|por (persona|vivienda|solicitud|hij|contrat|alumn|plaza|beneficiari)|fondo perdido|\d+\s*(%|por ciento)\s*(del? (gasto|coste|presupuesto subvencionable|inversi[oó]n|importe))|para optar a (pr[eé]stamos|subvenci)/i;
      const NO_ES = /presupuesto total|dotaci[oó]n|partida|consignaci|recursos econ[oó]micos|superficie|cr[eé]dito (total|de pago|de compromiso)/i;
      const quita = (l) => l.replace(/^(?:[a-z]|[ivx]+)[.)]\s+/i, '').trim();
      const mover = [];
      if (a.requisitos) a.requisitos = a.requisitos.filter((r) => { if (DINERO.test(r) && ES_IMPORTE.test(r) && !NO_ES.test(r)) { mover.push(quita(r)); return false; } return true; });
      const lineasResumen = String(a.resumen || '').split('\n');
      const restoResumen = lineasResumen.filter((l) => { if (DINERO.test(l) && ES_IMPORTE.test(l) && !NO_ES.test(l)) { mover.push(quita(l)); return false; } return true; });
      if (restoResumen.join(' ').trim()) a.resumen = restoResumen.join('\n');
      const actuales = String(a.cuantia || '').split('\n').filter(Boolean).filter((l) => !NO_ES.test(l));
      a.cuantia = [...new Set([...actuales, ...mover])].join('\n');
      // Importe máximo orientativo para la tarjeta ("Hasta 39.000 €")
      const cifras = [...a.cuantia.matchAll(/(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?\s*(?:€|euros?)/gi)].map((m) => Number(m[1].replace(/\./g, ''))).filter((n) => n >= 50 && n < 5e6);
      a.importeMax = cifras.length ? Math.max(...cifras) : null;
      delete a.presupuesto;
    }
    if (a.requisitos) {
      const espec = a.requisitos.filter((r) => !GENERICO.test(r));
      a.requisitosGenerales = espec.length < a.requisitos.length;
      a.requisitos = espec;
    }
    a.organismoGeneral = a.ambito.nivel === 'euskadi' ? 'Gobierno Vasco' : ORG_POR_AMBITO(a);
    repartePreguntas(a);
    a.titulo = ortografia(a.titulo);
    a.resumen = ortografia(a.resumen); a.cuantia = limpiaLista(ortografia(a.cuantia)); a.dirigido = limpiaLista(ortografia(a.dirigido));
    if (a.requisitos) a.requisitos = limpiaLista(a.requisitos.map(ortografia).join('\n')).split('\n').filter(Boolean);
    a.resumen = limpiaTexto(a.resumen); a.cuantia = limpiaTexto(a.cuantia); a.dirigido = limpiaTexto(a.dirigido);
    if (a.requisitos) a.requisitos = a.requisitos.map(limpiaTexto).filter(Boolean);
    // Fuera el cómputo de ingresos y la compatibilidad con otras ayudas (no son requisitos), y las listas que han perdido su introducción
    if (a.requisitos) a.requisitos = ajustaListas(a.requisitos.filter((r) => !NO_ES_REQUISITO.test(r)));
    finDelTexto(a);
    finAraba(a);
    a.estado = estado(a); delete a.errorFicha; delete a.abiertoSegunFuente;
    const corto = tituloCorto(a.titulo, a.organismo, a.ambito);
    if (corto !== a.titulo) { a.tituloOficial = a.titulo; a.titulo = corto; }
  }
  // Ajustes decididos a mano por el responsable: cache/ajustes_ayudas.json =
  // {id: {ocultar: true, unidaA: "<id de la ayuda que ya la recoge>"} | {estado: "proxima", inicio: null, fin: null}
  //      | {ocultarHastaFicha: true, huellaFicha: "<h de la ficha que no vale>"}}
  // Las ocultas no se publican ni pasan a pendientes de resumen; en las demás se sustituyen los campos indicados.
  // ocultarHastaFicha: no se publica, pero sigue pasando a pendientes; se publica sola cuando la tarea incorpora
  // una ficha con la huella del texto actual (y distinta de huellaFicha, la de la ficha que se quiso rehacer).
  {
    let ajustes = {};
    try { ajustes = JSON.parse(fs.readFileSync(path.join('cache', 'ajustes_ayudas.json'), 'utf8')); } catch {}
    let ocultadas = 0, cambiadas = 0, hastaFicha = 0;
    ayudas = ayudas.filter((a) => {
      const aj = ajustes[a.id];
      if (!aj || typeof aj !== 'object') return true;
      if (aj.ocultar) { ocultadas++; return false; }
      if (aj.ocultarHastaFicha) { a._hastaFicha = { huellaFicha: aj.huellaFicha || '' }; hastaFicha++; return true; }
      for (const [k, v] of Object.entries(aj)) if (k !== 'unidaA' && k !== 'motivo') a[k] = v;
      a._ajustada = true;
      cambiadas++;
      return true;
    });
    if (ocultadas || cambiadas || hastaFicha) log(`Ajustes a mano: ${ocultadas} ocultas, ${hastaFicha} ocultas hasta tener ficha nueva, ${cambiadas} cambiadas`);
  }
  // Fuera: cerradas y las que no tienen fechas y llevan más de 90 días registradas
  const limite = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  ayudas = ayudas.filter((a) => a.estado !== 'cerrada' && !(a.estado === 'sinfecha' && a.registrada && a.registrada < limite));
  ayudas.sort((x, y) => (x.fin || '9999').localeCompare(y.fin || '9999'));

  // Histórico: ayudas que se repiten cada año (lo genera historico.js cada semana)
  let previstas = [];
  try {
    const hist = JSON.parse(fs.readFileSync(path.join(SALIDA, 'historico.json'), 'utf8'));
    const porClave = new Map(hist.lineas.map((l) => [l.clave, l]));
    const actuales = new Set();
    // Se busca la línea por el título oficial y por el de la ficha; si ninguno coincide, por una clave parecida del
    // mismo organismo (la convocatoria de este año ha cambiado de nombre: tarea historico-enlazar-renombradas)
    const porOrganismo = new Map();
    for (const l of hist.lineas) { const o = l.clave.split('|')[0]; if (!porOrganismo.has(o)) porOrganismo.set(o, []); porOrganismo.get(o).push(l); }
    // La ficha lleva el organismo corto y la línea el de la BDNS u Open Data, más largo («Fomento de San Sebastián» y
    // «Fomento de San Sebastián S.A.- Donostia Sustapena», «Lanbide» y «Lanbide-Servicio Vasco de Empleo», «Emakunde» y
    // «Emakunde-Instituto Vasco de la Mujer»): se comparan también con las líneas cuyo organismo empieza por el de la
    // ficha, poniendo a la línea el organismo de la ficha (tarea historico-diciembre-sin-salir, 1/1/2027)
    const orgsLinea = [...porOrganismo.keys()];
    const lineasDeOrganismo = (o) => [
      ...(porOrganismo.get(o) || []).map((x) => [x, x.clave]),
      ...orgsLinea.filter((ol) => ol.startsWith(o + '-')).flatMap((ol) => porOrganismo.get(ol).map((x) => [x, o + '|' + x.clave.split('|')[1]])),
    ];
    const lineasOD = hist.lineas.filter(esLineaOD);
    for (const a of ayudas) {
      const ks = [...new Set([a.tituloOficial, a.titulo].filter(Boolean).map((t) => claveLinea(t, a.organismo)))];
      ks.forEach((k) => actuales.add(k));
      let l = ks.map((k) => porClave.get(k)).find(Boolean);
      const mesA = +String(a.inicio || a.registrada || '').slice(5, 7);
      if (!l) l = ks.map((k) => (lineasDeOrganismo(k.split('|')[0]).find(([x, kx]) => (kx === k || clavesParecidas(k, kx)) && (!mesA || mesCerca(mesA, x.mes))) || [])[0]).find(Boolean);
      if (!l) l = lineaODDeAyuda(a.organismo, ks, mesA, lineasOD);
      if (l) { actuales.add(l.clave); a.recurrente = { años: l.años, mes: l.mes }; }
    }
    const ahora = new Date();
    for (const l of hist.lineas) {
      if (actuales.has(l.clave)) continue;
      let y = ahora.getUTCFullYear();
      if (l.mes < ahora.getUTCMonth() + 1) y++;
      const prevista = new Date(Date.UTC(y, l.mes - 1, 1));
      const dias = (prevista - ahora) / 864e5;
      const yaConvocada = l.ultimaFecha >= new Date(prevista.getTime() - 200 * 864e5).toISOString().slice(0, 10);
      const viva = l.ultimaFecha >= new Date(ahora.getTime() - 800 * 864e5).toISOString().slice(0, 10);
      if (dias > -20 && dias <= 120 && !yaConvocada && viva) {
        previstas.push({ id: 'prev-' + l.clave.replace(/[^a-z0-9]+/g, '-').slice(0, 80), titulo: ortografia(tituloCorto(l.titulo, l.organismo, l.ambito)), tituloOficial: l.titulo, organismo: ortografia(organismoCorto(l.organismo)), ambito: l.ambito, mesPrevisto: l.mes, añoPrevisto: y, años: l.años, duracionDias: l.duracionDias, url: l.url, estado: 'prevista' });
      }
    }
    // Previstas descartadas a mano (p. ej. una línea que ya se convocó y cerró): cache/previstas_ocultas.json = [id, …]
    let ocultas = [];
    try { ocultas = JSON.parse(fs.readFileSync(path.join('cache', 'previstas_ocultas.json'), 'utf8')); } catch {}
    previstas = previstas.filter((p) => !ocultas.includes(p.id));
    previstas.forEach(normalizaOrganismo);
    // Tipo y temas aproximados por el título hasta que la tarea escriba la ficha (docs/PROXIMAS.md)
    for (const p of previstas) { const tx = [p.titulo, p.tituloOficial].join(' '); if (!(p.para || []).length) p.para = paraDeTexto(tx); if (!(p.temas || []).length) p.temas = temasDe(tx); }
    previstas.sort((a, b) => (a.añoPrevisto - b.añoPrevisto) || (a.mesPrevisto - b.mesPrevisto));
    log(`Histórico: ${ayudas.filter((a) => a.recurrente).length} ayudas actuales se repiten cada año · ${previstas.length} previstas en los próximos meses`);
  } catch (e) { log(`Histórico no disponible: ${e.message}`); }

  let enlacesInfo = null;
  // Enlaces: se normalizan, se comprueban y, si no llevan a la ayuda, se sustituyen por otro de la propia ayuda.
  // No llevan a la ayuda: dominio suelto o página de inicio, error HTTP (≥ 400, salvo 401/403/429, que suelen ser
  // bloqueos a robots), redirección a la portada o página de error con código 200 («página no encontrada»…).
  {
    const norm = (u) => { u = String(u || '').trim(); if (!u) return ''; if (/^www\.|^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(u) && !/^https?:\/\//i.test(u)) u = 'https://' + u; return /^https?:\/\//i.test(u) ? u : ''; };
    const esPortada = (u) => { try { const x = new URL(u); return (x.pathname === '/' || x.pathname === '') && !x.search; } catch { return true; } };
    const ERROR_TXT = /p[aá]gina no (encontrada|existe|disponible)|no se ha encontrado la p[aá]gina|error 404|404 not found|page not found|orria ez da aurkitu|ez da aurkitu|el recurso solicitado no|la p[aá]gina que buscas|no existe la p[aá]gina/i;
    for (const a of ayudas) { a.url = norm(a.url); a.bases = norm(a.bases); a.boletin = norm(a.boletin); }
    const urls = [...new Set(ayudas.flatMap((a) => [a.url, a.bases, a.boletin]).filter((u) => u && !esPortada(u)))];
    const roto = {};
    await enParalelo(urls, 8, async (u) => {
      try {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
        const r = await fetch(u, { method: 'GET', redirect: 'follow', signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EskubatBot/0.1; +https://github.com/eskubat/datos)' } });
        clearTimeout(t);
        if (r.status >= 400 && ![401, 403, 429].includes(r.status)) roto[u] = 'HTTP ' + r.status;
        else if (r.url && r.url !== u && esPortada(r.url)) roto[u] = 'redirige a la portada';
        else if (/html/i.test(r.headers.get('content-type') || '') && r.body) {
          // Solo los primeros 40 KB: título y cabecera bastan para reconocer una página de error
          const rd = r.body.getReader(); let html = ''; const dec = new TextDecoder();
          while (html.length < 40000) { const { done, value } = await rd.read(); if (done) break; html += dec.decode(value, { stream: true }); }
          try { await rd.cancel(); } catch {}
          const tit = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
          const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '';
          if (ERROR_TXT.test(tit + ' ' + h1.replace(/<[^>]+>/g, ' ')) || /^\s*(error|404)\b/i.test(tit)) roto[u] = 'página de error';
        } else { try { r.body && r.body.cancel(); } catch {} }
      } catch { /* sin respuesta: no lo damos por roto */ }
    });
    const util = (u) => u && !roto[u] && !esPortada(u);
    let sust = 0, quit = 0; const muestras = [];
    for (const a of ayudas) {
      if (a.url && !util(a.url)) {
        const alt = [...(a.fuentes || []).map((f) => norm(f.url)), a.bases, a.boletin].find((u) => util(u) && u !== a.url);
        muestras.push(`${a.id}: ${a.url} (${roto[a.url] || 'portada'}) → ${alt || 'sin enlace'}`);
        if (alt) { a.url = alt; sust++; } else if (roto[a.url]) { a.url = ''; quit++; }
      }
      if (a.bases && roto[a.bases]) { a.bases = ''; quit++; }
      if (a.boletin && roto[a.boletin]) { a.boletin = ''; quit++; }
    }
    enlacesInfo = { comprobados: urls.length, rotos: Object.keys(roto).length, sustituidos: sust, quitados: quit };
    log(`Enlaces comprobados: ${urls.length}, rotos: ${Object.keys(roto).length}, sustituidos: ${sust}, quitados: ${quit}`);
    muestras.slice(0, 15).forEach((m) => log('  ' + m));
  }

  // Ayudas de la sede de Álava sin anuncio del BOTHA en su documentación: se busca en los sumarios del año y la
  // URL encontrada se guarda en cache/botha_araba.json ({id: url}) y se descarga con su documentación, para que
  // finBothaAraba calcule el cierre de la solicitud en la pasada siguiente.
  let bothaAraba = {};
  try { bothaAraba = JSON.parse(fs.readFileSync(path.join('cache', 'botha_araba.json'), 'utf8')); } catch {}
  try {
    const conBotha = (a) => {
      if (bothaAraba[a.id]) return true;
      let t = '';
      try { t = fs.readFileSync(path.join('cache', 'fuentes', nombreFuente(a.id)), 'utf8'); } catch {}
      return /^### (?!.*(decreto|normativa|norma foral)).*botha\/Boletines\/20\d\d\//im.test(t);
    };
    const sin = ayudas.filter((a) => String(a.id).startsWith('ara-') && !a.permanente && !conBotha(a));
    if (sin.length) {
      const sumarios = await boletines.sumariosBotha(log);
      const halladas = [];
      for (const a of sin) { const u = anuncioBothaAraba(a, sumarios); if (u) { bothaAraba[a.id] = u; halladas.push(a.id); } }
      log(`Álava sin anuncio del BOTHA: ${sin.length}; encontrado en los sumarios: ${halladas.length}${halladas.length ? ' · ' + halladas.slice(0, 40).join(', ') : ''}`);
      fs.writeFileSync(path.join('cache', 'botha_araba.json'), JSON.stringify(bothaAraba, null, 1));
    }
  } catch (e) { log(`Álava sin anuncio del BOTHA: ${e.message}`); }

  // Documentos que la tarea de fichas no pudo abrir (cache/docs_pedidos.json y anuncios del BOTHA citados en las
  // revisiones manuales): si se consiguen, pasan a cache/docs_extra.json antes de bajar la documentación
  try { await resolverPedidos({ log }); } catch (e) { log(`Documentos pedidos: ${e.message}`); }

  // Documentación completa de cada ayuda (ficha + todos sus enlaces de información) para los resúmenes.
  // No se publica en la app: se guarda en cache/fuentes/<id>.txt y la lee la tarea de resumen.
  const docUrl = (id) => `https://www.infosubvenciones.es/bdnstrans/api/convocatorias/documentos?vpd=GE&idDocumento=${id}`;
  let docs = {};
  // Documentos oficiales añadidos a mano o por la tarea de resumen (BOPV, BOTHA, BOB, BOG…): cache/docs_extra.json = {id: [url, …]}
  let docsExtra = {};
  try { docsExtra = JSON.parse(fs.readFileSync(path.join('cache', 'docs_extra.json'), 'utf8')); } catch {}
  // Los de docs_extra ya copiados en textos_claude van al final del texto (no cambian la huella de la ficha)
  const copiados = (a) => docsCopiados(a.id, docsExtra);
  try { docs = await documentacion(ayudas, { log, extra: (a) => [...(docsExtra[a.id] || []).filter((u) => !copiados(a).includes(u)), ...(bothaAraba[a.id] && !(docsExtra[a.id] || []).includes(bothaAraba[a.id]) ? [bothaAraba[a.id]] : []), ...(a._urls || []), ...(a._docs || []).map(docUrl)], alFinal: copiados, previo: (a) => { try { return fs.readFileSync(path.join('cache', 'fuentes', nombreFuente(a.id)), 'utf8'); } catch { return ''; } } }); } catch (e) { log(`Documentación: ${e.message}`); }
  // Nominativas y convenios que solo lo dicen en el documento subido a la BDNS (no en el título)
  {
    const fuera = [];
    ayudas = ayudas.filter((a) => {
      const m = String(a.id).startsWith('bdns-') ? bdns.documentoNoSolicitable(docs[a.id]) : '';
      if (m) fuera.push(`${a.id} («${m}»)`);
      return !m;
    });
    log(`Descartadas por el documento de la convocatoria (convenio o nominativa): ${fuera.length}${fuera.length ? ' · ' + fuera.slice(0, 40).join(', ') : ''}`);
  }
  // Convocantes de fuera de Euskadi que exigen empadronamiento, residencia, domicilio o sede en su municipio o comunidad
  // (tarea bdns-fuera-locales-directas, 1/12; docs/CATEGORIZACION.md, «Alcance»)
  {
    const fuera = [];
    ayudas = ayudas.filter((a) => {
      if (!(a.ambito && a.ambito.nivel === 'estado' && a.ambito.convocante)) return true;
      const m = bdns.residenciaFuera([docs[a.id] || '', a._texto || ''].join('\n'), a.titulo);
      if (m) fuera.push(`${a.id} («${m.replace(/\s+/g, ' ').slice(0, 80)}»)`);
      return !m;
    });
    log(`Descartadas por exigir residencia o sede fuera de Euskadi: ${fuera.length}${fuera.length ? ' · ' + fuera.slice(0, 40).join(', ') : ''}`);
  }
  const fuentes = {};
  const DIR_F = path.join('cache', 'fuentes');
  fs.mkdirSync(DIR_F, { recursive: true });
  const nombreF = (id) => String(id).replace(/[^\w.-]/g, '_').slice(0, 60) + '-' + huella(id).slice(0, 8) + '.txt';
  // Textos anteriores con la pantalla antibots de bizkaia.eus (tarea bizkaia-captcha-fuentes, 1/1/2027): ver más abajo
  const conAntibot = {};
  for (const a of ayudas) {
    // Convocatorias europeas (ue-…): el extracto del Funding & Tenders Portal (líneas, importes, duración) se
    // conserva siempre y los documentos propios (docs_extra, página del proyecto) van detrás. En las demás
    // fuentes el extracto solo se usa si no hay documentos (no cambia la huella de sus fichas).
    const extracto = a._texto ? '### Extracto de la fuente\n' + a._texto : '';
    const partes = String(a.id).startsWith('ue-') ? [extracto, docs[a.id] || ''] : [docs[a.id] || '', !docs[a.id] ? extracto : ''];
    // Extractos de boletín unidos por el número de la BDNS: al final, si su texto no está ya en la documentación
    for (const e of a._extractos || []) partes.push(`### Extracto del boletín (${e.nombre}): ${e.url}\n${e.texto}`);
    // Convocatorias europeas añadidas a mano: texto del topic del Funding & Tenders Portal (tarea msca-extra-texto-topic)
    if (a._topicUE) partes.push(`### Ficha del topic (Funding & Tenders Portal): ${a._topicUE.url}\n${a._topicUE.texto}`);
    const t = sinSecretos(quitaRepetidas(partes.filter(Boolean).join('\n\n').trim()));
    if (t) {
      try { const antes = fs.readFileSync(path.join(DIR_F, nombreF(a.id)), 'utf8'); if (/Your support ID is|testing whether you are a human visitor/i.test(antes)) conAntibot[a.id] = antes; } catch {}
      fuentes[a.id] = t; fs.writeFileSync(path.join(DIR_F, nombreF(a.id)), t);
    }
    delete a._texto; delete a._docs; delete a._ficha; delete a._urls; delete a._extractos; delete a._secciones; delete a._topicUE; delete a._partes;
  }
  // Cierre leído de la documentación recién descargada (tarea bdns-plazo-segun-bases, 22/11): finDelTexto solo veía
  // el texto de la pasada anterior, así que una convocatoria de la BDNS sin fecha de fin («según las bases») cuya
  // documentación se bajaba por primera vez (o con otro id) se publicaba como abierta aunque el plazo ya hubiera
  // terminado (p. ej. bdns-931520, Ordizia: 20 días desde el BOG del 2/10/2026 → cerró el 2/11/2026). Se repite el
  // cálculo con el texto de esta pasada y se quitan las que resultan cerradas.
  {
    const cerradas = [];
    let conFin = 0;
    // Álava (tarea fichas-intermitentes, 1/1/2027): finAraba calculaba el cierre del anuncio del BOTHA solo con el
    // texto de la pasada anterior. Si la ayuda estaba publicada, salía cerrada y se borraba su texto; en la pasada
    // siguiente, sin texto, volvía a salir abierta con el plazo genérico de la sede («ABIERTO (… - 31/12/2048)»), y
    // así cada vez (p. ej. garantías de alquiler para arrendadores, 229 vaivenes en diciembre). Se repite con el
    // texto de esta pasada para que el resultado no dependa de si la ayuda estaba publicada antes.
    let cerradasAraba = 0;
    ayudas = ayudas.filter((a) => {
      const ajustada = a._ajustada; delete a._ajustada;
      if (String(a.id).startsWith('ara-') && !ajustada && fuentes[a.id]) {
        const finAntes = a.fin;
        finAraba(a, fuentes[a.id]);
        if (a.fin !== finAntes) {
          a.estado = estado(a);
          if (a.estado === 'cerrada') { cerradas.push(a.id); cerradasAraba++; delete fuentes[a.id]; return false; }
        }
      }
      if (a.fin || a.permanente || !fuentes[a.id]) return true;
      finDelTexto(a);
      if (!a.fin) return true;
      conFin++;
      a.estado = estado(a);
      if (a.estado !== 'cerrada') return true;
      cerradas.push(a.id); delete fuentes[a.id];
      return false;
    });
    log(`Cierre leído de la documentación nueva: ${conFin} con fecha de fin, ${cerradas.length} cerradas y retiradas (${cerradasAraba} de Álava por el anuncio del BOTHA)${cerradas.length ? ' · ' + cerradas.slice(0, 40).join(', ') : ''}`);
  }
  // Fuera los textos de ayudas que ya no existen
  const vivos = new Set(Object.keys(fuentes).map(nombreF));
  for (const f of fs.readdirSync(DIR_F)) if (!vivos.has(f)) fs.rmSync(path.join(DIR_F, f));
  for (const viejo of ['fuentes.json', 'pdfs.json']) fs.rmSync(path.join('cache', viejo), { force: true });
  let cacheRes = {};
  try { cacheRes = JSON.parse(fs.readFileSync(path.join('cache', 'resumenes.json'), 'utf8')); } catch {}
  // Fichas hechas con un texto que llevaba la pantalla antibots de bizkaia.eus en alguna sección: ahora esas secciones
  // ya no se guardan (enlaces.js). Si lo único que ha cambiado es que han desaparecido, la ficha sigue valiendo (la
  // pantalla no aportaba nada) y se le ponen las huellas del texto nuevo, para que no vuelva a la cola sin motivo.
  // Si en su lugar ha entrado el documento de verdad, la ficha vuelve a la cola para rehacerla con él.
  {
    let migradas = 0, critMigrados = 0;
    let critAntibot = {};
    if (Object.keys(conAntibot).length) { try { critAntibot = JSON.parse(fs.readFileSync(path.join('cache', 'criterios.json'), 'utf8')); } catch {} }
    for (const [id, antes] of Object.entries(conAntibot)) {
      const c = cacheRes[id]; const t = fuentes[id];
      if (!c || !t || fichaVigente(c, id, t) || !fichaVigente(c, id, antes)) continue;
      const limpio = antes.split(/\n\n(?=### )/).filter((p) => !esPantallaAntibot(p.slice(p.indexOf('\n') + 1))).join('\n\n');
      if (limpio !== t) continue;
      Object.assign(c, { h: huella(t), he: huellaEstable(id, t), ho: huellaOrden(id, t), hc: huellaContenido(id, t) });
      // Lo mismo para los criterios de filtro hechos con el texto anterior
      if (critAntibot[id] && critAntibot[id].h === huellaC(antes)) { critAntibot[id].h = huellaC(t); critMigrados++; }
      migradas++;
    }
    if (migradas) fs.writeFileSync(path.join('cache', 'resumenes.json'), JSON.stringify(cacheRes));
    if (critMigrados) fs.writeFileSync(path.join('cache', 'criterios.json'), JSON.stringify(critAntibot));
    log(`Fichas con la pantalla antibots quitada de su texto (siguen valiendo): ${migradas} de ${Object.keys(conAntibot).length} textos que la llevaban`);
  }
  log(`Resúmenes aplicados: ${aplicar(ayudas, fuentes, cacheRes)}`);
  // Criterios de filtro (docs/CRITERIOS.md): hijos, familia, vivienda, sector, ingresos
  try {
    const { pend, cache: cacheCrit } = pendientesCriterios(ayudas, fuentes, (id) => path.join(DIR_F, nombreF(id)));
    log(`Criterios aplicados: ${aplicarCriterios(ayudas, cacheCrit)} · pendientes: ${pend.length}`);
  } catch (e) { log(`Criterios: ${e.message}`); }
  // Fuera las que la ficha (escrita a partir de todos los documentos) dice que no se pueden pedir:
  // nominativas, convenios y ayudas reservadas a una entidad o persona concreta. Solo BDNS y boletines;
  // las prestaciones permanentes y las de euskadi.eus no pasan por aquí.
  {
    const NO_SOLICITABLE = /no es una convocatoria (?:de subvenciones |de ayudas |p[uú]blica )?abierta|(?:^|[.:]\s+)subvenci[oó]n nominativa\b|nadie m[aá]s puede (?:pedirla|solicitarla)/i;
    const fuera = [];
    ayudas = ayudas.filter((a) => {
      const no = a.resumenIA && (String(a.id).startsWith('bdns-') || a.origen === 'boletines') && NO_SOLICITABLE.test(a.resumen || '');
      if (no) fuera.push(a.id);
      return !no;
    });
    log(`Descartadas porque su ficha dice que no se pueden pedir (nominativas o reservadas): ${fuera.length}${fuera.length ? ' · ' + fuera.slice(0, 40).join(', ') : ''}`);
  }
  // Lista de pendientes para la tarea de resumen (abiertas primero, por fecha de cierre)
  // Reabiertas con reabrir.js (cache/reabiertas.json): siguen en la cola aunque su ficha valga para el texto actual,
  // hasta que incorporar.js las rehaga. Se olvidan las que ya no están entre las ayudas.
  let reabiertas = {};
  try { reabiertas = JSON.parse(fs.readFileSync(path.join('cache', 'reabiertas.json'), 'utf8')); } catch {}
  {
    const ids = new Set(ayudas.map((a) => a.id));
    const antes = Object.keys(reabiertas).length;
    for (const id of Object.keys(reabiertas)) if (!ids.has(id) || !fuentes[id]) delete reabiertas[id];
    if (antes) {
      fs.writeFileSync(path.join('cache', 'reabiertas.json'), JSON.stringify(reabiertas, null, 1));
      log(`Reabiertas que siguen en la cola: ${Object.keys(reabiertas).length}${antes > Object.keys(reabiertas).length ? ` (${antes - Object.keys(reabiertas).length} olvidadas porque ya no están)` : ''}`);
    }
  }
  const pendientes = ayudas.filter((a) => !a.posibleNoticia && fuentes[a.id] && (reabiertas[a.id] || !fichaVigente(cacheRes[a.id], a.id, fuentes[a.id], a._hastaFicha && a._hastaFicha.huellaFicha)))
    // Primero las de Euskadi y luego las del Estado y las de otras comunidades (docs/CATEGORIZACION.md, «Alcance»)
    .sort((x, y) => (Number(x.ambito?.nivel === 'estado') - Number(y.ambito?.nivel === 'estado')) || (x.fin || '9999').localeCompare(y.fin || '9999'))
    .map((a) => ({ id: a.id, h: huella(fuentes[a.id]), titulo: a.titulo, organismoSugerido: a.organismoId, organismoFuente: a.organismoFuente || '', archivo: path.join(DIR_F, nombreF(a.id)), caracteres: fuentes[a.id].length }));
  // Tabla maestra de organismos para la tarea de categorización
  fs.writeFileSync(path.join('cache', 'organismos.json'), JSON.stringify(CATALOGO.map(({ id, completo, alias }) => ({ id, nombre: completo, alias })), null, 1));
  // Vista para la revisión (recolector/revision.js): documentos cambiados primero, los ya revisados en una línea y
  // leyes consolidadas del BOE recortadas. El «archivo» completo no cambia (huellas y comprobaciones).
  try {
    const revisados = leerRevisados();
    let cambioReg = false;
    // Registro inicial de las fichas que siguen valiendo para su texto actual y aún no lo tienen
    const enCola = new Set(pendientes.map((p) => p.id));
    for (const a of ayudas) {
      if (enCola.has(a.id) || revisados[a.id] || !fuentes[a.id] || !cacheRes[a.id]) continue;
      if (fichaVigente(cacheRes[a.id], a.id, fuentes[a.id])) { revisados[a.id] = { fecha: cacheRes[a.id].fecha || '', d: huellasDocs(fuentes[a.id]) }; cambioReg = true; }
    }
    const ids = new Set(ayudas.map((a) => a.id));
    for (const id of Object.keys(revisados)) if (!ids.has(id)) { delete revisados[id]; cambioReg = true; }
    if (cambioReg) guardarRevisados(revisados);
    fs.mkdirSync(DIR_REVISION, { recursive: true });
    const vivosR = new Set();
    let antes = 0, despues = 0, conVista = 0;
    for (const p of pendientes) {
      const v = vistaRevision(fuentes[p.id], revisados[p.id]);
      antes += p.caracteres;
      if (v.sinCambios || v.leyes) {
        const f = path.join(DIR_REVISION, path.basename(p.archivo));
        fs.writeFileSync(f, v.texto);
        vivosR.add(path.basename(f));
        p.archivoRevision = f; p.caracteresRevision = v.texto.length; p.docsCambiados = v.cambiados; p.docsSinCambios = v.sinCambios;
        despues += v.texto.length; conVista++;
      } else { p.archivoRevision = p.archivo; p.caracteresRevision = p.caracteres; despues += p.caracteres; }
    }
    for (const f of fs.readdirSync(DIR_REVISION)) if (!vivosR.has(f)) fs.rmSync(path.join(DIR_REVISION, f));
    log(`Vista para la revisión: ${conVista}/${pendientes.length} fichas recortadas · caracteres de la cola ${antes} → ${despues} (${pendientes.length ? Math.round(antes / pendientes.length) : 0} → ${pendientes.length ? Math.round(despues / pendientes.length) : 0} por ficha) · registro de documentos revisados: ${Object.keys(revisados).length}`);
  } catch (e) { log(`Vista para la revisión: ${e.message}`); }
  fs.writeFileSync(path.join('cache', 'pendientes.json'), JSON.stringify(pendientes, null, 1));
  log(`Pendientes de resumen: ${pendientes.length}`);
  // Huella sin orden («ho», tarea fuentes-orden-documentos-estable) para las fichas que valen para su texto actual:
  // si en la próxima recolección la BDNS devuelve sus documentos en otro orden, la ficha sigue valiendo
  try {
    let conHo = 0;
    const enCola = new Set(pendientes.map((p) => p.id));
    for (const a of ayudas) {
      const c = cacheRes[a.id];
      if (!c || (c.ho && c.hc) || !fuentes[a.id] || enCola.has(a.id)) continue;
      if (fichaVigente(c, a.id, fuentes[a.id], a._hastaFicha && a._hastaFicha.huellaFicha)) {
        if (!c.ho) c.ho = huellaOrden(a.id, fuentes[a.id]);
        if (!c.hc) c.hc = huellaContenido(a.id, fuentes[a.id]);
        conHo++;
      }
    }
    if (conHo) fs.writeFileSync(path.join('cache', 'resumenes.json'), JSON.stringify(cacheRes));
    log(`Fichas con huella sin orden añadida: ${conHo}`);
  } catch (e) { log(`Huella sin orden: ${e.message}`); }
  // Ocultas hasta tener ficha nueva: ya están en pendientes; se publican solo si su ficha es la del texto actual
  {
    const lista = ayudas.filter((a) => a._hastaFicha);
    const esperan = lista.filter((a) => {
      const c = cacheRes[a.id];
      const tieneFicha = fichaVigente(c, a.id, fuentes[a.id], a._hastaFicha.huellaFicha || '-');
      delete a._hastaFicha;
      return !tieneFicha;
    });
    const fuera = new Set(esperan.map((a) => a.id));
    ayudas = ayudas.filter((a) => !fuera.has(a.id));
    if (lista.length) log(`Ocultas hasta tener ficha nueva: ${lista.length - fuera.size} ya publicadas, ${fuera.size} esperando ficha${fuera.size ? ' (' + [...fuera].join(', ') + ')' : ''}`);
  }

  // Próximas: ficha prudente de la última convocatoria (docs/PROXIMAS.md). Primero las más cercanas.
  try {
    const hoyM = new Date().getFullYear() * 12 + new Date().getMonth();
    const cerca = previstas.filter((p) => p.añoPrevisto * 12 + p.mesPrevisto - 1 - hoyM <= 3);
    const { fuentes: fP, cache: cP } = await prepararProximas(cerca, { documentacion, log });
    const antes = previstas.length;
    previstas = aplicarProximas(previstas, fP, cP);
    log(`Próximas con ficha: ${previstas.filter((p) => p.fichaIA).length} · descartadas por no continuar: ${antes - previstas.length}`);
  } catch (e) { log(`Próximas: ${e.message}`); }

  // Títulos en euskera: traducciones de la tarea de resumen (cache/titulos_eu.json, clave = título en castellano)
  // Títulos estandarizados (docs/TITULOS.md) en castellano y euskera, escritos por la tarea programada
  let titEu = {}, titulos = {};
  try { titEu = JSON.parse(fs.readFileSync(path.join('cache', 'titulos_eu.json'), 'utf8')); } catch {}
  try { titulos = JSON.parse(fs.readFileSync(path.join('cache', 'titulos.json'), 'utf8')); } catch {}
  const titPend = aplicarTitulos([...ayudas, ...previstas], titulos, titEu);
  fs.writeFileSync(path.join('cache', 'titulos_pendientes.json'), JSON.stringify(titPend, null, 1));
  log(`Títulos pendientes de estandarizar: ${titPend.length}`);

  // Posibles noticias: cotejo con el portal europeo y con las ayudas propias; fuera de la lista hasta que la tarea decida
  {
    const decisiones = (() => { try { return JSON.parse(fs.readFileSync(path.join('cache', 'noticias_decisiones.json'), 'utf8')); } catch { return {}; } })();
    const sinDecidir = ayudas.filter((a) => a.posibleNoticia && !decisiones[a.id]);
    const propias = ayudas.filter((a) => !a.posibleNoticia);
    const cot = cotejar(sinDecidir, propias, europa).map((c) => ({ ...c, archivo: fuentes[c.id] ? path.join('cache', 'fuentes', nombreF(c.id)) : null }));
    fs.writeFileSync(path.join('cache', 'noticias.json'), JSON.stringify(cot, null, 1));
    const { publicar, revision } = separar(ayudas, log);
    ayudas = publicar;
    fs.mkdirSync(SALIDA, { recursive: true });
    fs.writeFileSync(path.join(SALIDA, 'revision.json'), JSON.stringify({ generado: new Date().toISOString(), noticias: revision }, null, 1));
  }
  // Posibles repetidas o muy parecidas: las revisa la tarea de fichas (docs/RESUMIR.md); si falla, no para el resto
  try { detectarParecidas(ayudas, log); } catch (e) { log(`Parecidas: ${e.message}`); }
  const porAmbito = ayudas.reduce((m, a) => { m[a.ambito.nivel] = (m[a.ambito.nivel] || 0) + 1; return m; }, {});
  const porEstado = ayudas.reduce((m, a) => { m[a.estado] = (m[a.estado] || 0) + 1; return m; }, {});
  let primeraVez = {};
  try { primeraVez = registroPrimeraVez(ayudas, previo); } catch (e) { log(`Primera vez: ${e.message}`); }
  try { registroPorFuente(estadoFuentes, { leidosPor, entraronPor, unidasPor, publicadasPor: cuentaPorOrigen(ayudas), ...primeraVez }); } catch (e) { log(`Registro por fuente: ${e.message}`); }
  const meta = { version: 1, generado: new Date().toISOString(), total: ayudas.length, porAmbito, porEstado, previstas: previstas.length, fuentes: estadoFuentes, enlaces: enlacesInfo };

  fs.mkdirSync(SALIDA, { recursive: true });
  fs.writeFileSync(path.join(SALIDA, 'ayudas.json'), JSON.stringify({ ...meta, ayudas, previstas }));
  fs.writeFileSync(path.join(SALIDA, 'estado.json'), JSON.stringify(meta, null, 2));
  log(`Publicadas ${ayudas.length} ayudas · ${JSON.stringify(porAmbito)} · ${JSON.stringify(porEstado)}`);
  if (Object.values(estadoFuentes).every((s) => !s.ok)) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
