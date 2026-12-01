// Fuente: Base de Datos Nacional de Subvenciones (InfoSubvenciones).
// Recoge convocatorias del Gobierno Vasco, las diputaciones forales y los ayuntamientos de Euskadi, las del Estado
// abiertas a toda España o al País Vasco y (tarea espana-abiertas-euskadi, 28/11) las de otras comunidades, entidades
// locales y otros convocantes cuyo ámbito («regiones») es toda España o incluye el País Vasco (docs/CATEGORIZACION.md, «Alcance»).
import fs from 'node:fs';
import path from 'node:path';
import { pedir, norm, frase, iso, enParalelo, temasDe, paraDeTexto, TERRS, MUNI_IDX, caracter } from './comun.js';

const BASES = ['https://www.infosubvenciones.es/bdnstrans/api', 'https://www.pap.hacienda.gob.es/bdnstrans/api'];
const DIAS_ATRAS = 120;
const PAGE_SIZE = 200;
const MAX_PAGINAS = 120;
// Convocatorias antiguas que siguen abiertas (tarea bdns-abiertas-antiguas, 17/11): la búsqueda diaria solo llega a
// los últimos DIAS_ATRAS días y se perdían convocatorias como Ciberseguridad Industrial 2026 de SPRI (bdns-906384,
// publicada en mayo y abierta hasta el 23/11). El histórico semanal (historico.js) guarda en cache/bdns_anio.json las
// convocatorias de Euskadi del último año; aquí se pide la ficha de las anteriores a DIAS_ATRAS y se quedan las que
// tienen el plazo abierto. cache/bdns_antiguas.json recuerda lo visto para no repetir peticiones: las cerradas con fecha
// no se vuelven a pedir y las que no traen fecha se repasan cada DIAS_REPASO días. Como mucho MAX_ANTIGUAS fichas por pasada.
// Tarea bdns-antiguas-cupo (1/12): las abiertas conocidas se piden como mucho una vez al día (campo visto); en las demás
// pasadas del día se usa su ficha guardada en cache/bdns_antiguas_fichas.json y el cupo entero va a las no revisadas,
// primero las de Euskadi.
const CACHE_AÑO = path.join('cache', 'bdns_anio.json');
const CACHE_ANTIGUAS = path.join('cache', 'bdns_antiguas.json');
const CACHE_FICHAS_ANTIGUAS = path.join('cache', 'bdns_antiguas_fichas.json');
const MAX_ANTIGUAS = 250;
const DIAS_REPASO = 30;
// Ids de /regiones de la BDNS (comprobado el 28/11/2026): 1 = «ES - ESPAÑA», 13 = «ES21 - PAIS VASCO», 14-16 = Araba,
// Gipuzkoa y Bizkaia. El filtro «regiones» de /convocatorias/busqueda busca el id exacto (13 no incluye 14-16), así que
// se piden todos. Con esto se sabe qué convocatorias de fuera de Euskadi son candidatas sin pedir la ficha de miles.
const REGIONES_ABIERTAS = [1, 13, 14, 15, 16];
const MAX_PAGINAS_REGION = 25;

export async function api(path) {
  let last;
  for (const base of BASES) {
    try { return await pedir(base + path, { json: true }); } catch (e) { last = e; }
  }
  throw last;
}

function limpiaOrgano(s) {
  return norm(s).replace(/^(ayuntamiento|udala|concejo|junta administrativa) (de |del |de la )?/, '').replace(/ udala$/, '').trim();
}

export function clasifica(n1, n2, n3) {
  const a = norm(n1), b = norm(n2), c = norm(n3);
  // Administración del Estado: se filtran después por regiones (solo toda España o el País Vasco)
  if (/^estado/.test(a)) return { nivel: 'estado', nombre: 'España' };
  if (/auton/.test(a)) {
    if (/pais vasco|euskadi|euskal autonomia/.test(b) || /pais vasco|euskadi/.test(c)) return { nivel: 'euskadi', nombre: 'Toda Euskadi' };
    return null;
  }
  if (/local|otros/.test(a) || !a) {
    for (const k in TERRS) {
      const parts = k.split('/');
      const esProv = parts.some((p) => b === p || b === 'diputacion foral de ' + p || b === p + 'ko foru aldundia');
      const esDip = /foral|foru|diputaci/.test(b + ' ' + c) && parts.some((p) => (b + ' ' + c).indexOf(p) >= 0);
      if (esProv || esDip) return { nivel: 'territorio', nombre: TERRS[k], terr: TERRS[k] };
    }
    // Nombres bilingües con «/» en otro orden que recolector/municipios.js («Agurain/Salvatierra»): se prueba cada parte
    const nombres = [b, limpiaOrgano(b), limpiaOrgano(c)];
    for (const x of nombres.slice()) if (x.includes('/')) x.split(/\s*\/\s*/).forEach((p) => nombres.push(p));
    for (const x of nombres) {
      if (MUNI_IDX[x]) return { nivel: 'municipio', nombre: MUNI_IDX[x].nombre, terr: MUNI_IDX[x].terr };
    }
  }
  return null;
}

// Subvenciones que no se pueden solicitar: nominativas, directas, convenios con una entidad concreta...
export const RUIDO = /nominativ|convocatoria instrumental|programa ind[ií]gena|se resuelven?\b|resoluci[oó]n de (la )?concesi|desiert|subvenciones directas|funcionamiento y actividades de la |izendun|a favor d|convenio|hitzarmen|concesi[oó]n directa|subvenci[oó]n (foral )?directa|subv\.? ?directa|foral directa|se concede|de concesi[oó]n de|aprobar (un|el) gasto|aportaci[oó]n (econ[oó]mica )?(a|al|para) |transferencia|adenda|addenda|excepcional|en especie|reintegro|justificaci[oó]n|colaboraci[oó]n entre (el|la) (ayuntamiento|diputaci[oó]n)|(concede|otorga)\\w* una (ayuda|subvenci[oó]n) directa|arteko lankidetza/i;

// Subvenciones ya concedidas a una entidad concreta que el título delata (tarea nominativas-bdns-3, 17/11):
// «subvención extraordinaria a/al/por …» (Azpeitia, bdns-941120 y siguientes), «<entidad>: <lugar> - subvención de emergencia»
// (Errenteria, bdns-942081), «cuota anual (de) adhesión» a una red o asociación (bdns-940143), títulos con el NIF de la
// entidad (bdns-937781) y títulos que son solo el nombre de una entidad («Intxurreta jai batzordea», bdns-939240).
// En plural («subvenciones extraordinarias», «actividades extraordinarias de los clubes») siguen siendo convocatorias.
const AYUDA_EN_TITULO = /subvenci|ayuda|aportaci|laguntz|beca|premio|sari|convocatoria|deialdi|bases|programa|plan\b|bono|prestaci|financ|incentiv|bonific|dirulaguntz/i;
export function tituloDeEntidad(t) {
  const s = String(t || '').trim();
  if (/\bsubvenci[oó]n extraordinaria (?:a|al|por)\b/i.test(s)) return true;
  if (/\s[-–]\s*subvenci[oó]n de emergencia\s*$/i.test(s)) return true;
  if (/\bcuota anual(?: de)? (?:adhesi[oó]n|socio|asociad[oa])/i.test(s)) return true;
  if (/(?:^|[\s.,(])[abcdefghjnpqrsuvw]\d{7}[0-9a-j](?=$|[\s.,)])/i.test(s)) return true;
  if (!AYUDA_EN_TITULO.test(s) && /^[^.,;:]{2,80}\b(?:batzordea|elkartea|kluba|taldea|fundazioa|federazioa|kofradia|elkargoa)$/i.test(s)) return true;
  if (!AYUDA_EN_TITULO.test(s) && /^(?:ilustre |real )?(?:asociaci[oó]n|club|fundaci[oó]n|cofrad[ií]a|federaci[oó]n|comisi[oó]n de fiestas|colegio (?:oficial|de))\b[^.;:]{2,80}$/i.test(s)) return true;
  return false;
}

// Documentos de la convocatoria en la BDNS: todos menos los que solo están en euskera (si hay versión en castellano),
// primero la convocatoria y las bases y al final los formularios (antes solo se bajaban los que decían «castellano»
// y se perdía la convocatoria cuando su descripción no decía el idioma, p. ej. Maison&Objet París, bdns-938576)
export function docsBdns(documentos) {
  const docs = (documentos || []).filter((x) => x && x.id != null);
  const desc = (x) => `${x.descripcion || ''} ${x.nombreFic || ''}`;
  const euskera = (x) => /euskera|euskara|euskaraz|\beus\b|_eu\b|-eu\b/i.test(desc(x)) && !/espa[nñ]ol|castellano|bilingüe|elebidun/i.test(desc(x));
  const hayCastellano = docs.some((x) => !euskera(x));
  const peso = (x) => /formulario|solicitud|inscripci[oó]n|impreso|modelo|declaraci[oó]n responsable|eskaera/i.test(desc(x)) ? 2
    : /convocatoria|bases|deialdi|oinarri|extracto|orden|decreto|resoluci[oó]n|acuerdo/i.test(desc(x)) ? 0 : 1;
  return docs.filter((x) => !hayCastellano || !euskera(x)).sort((a, b) => peso(a) - peso(b)).map((x) => x.id).slice(0, 6);
}

// Nominativas que solo lo dicen en el documento de la convocatoria (a veces solo en euskera): el documento
// subido a la BDNS empieza por «CONVENIO» / «HITZARMENA» / «ACUERDO DE COLABORACIÓN», «REUNIDOS» / «BILDURIK»,
// o habla de una subvención «nominativa» / «izenduna». Solo se mira la cabecera de los documentos de la propia
// BDNS, no las bases ni el boletín, que pueden citar convenios de pasada.
// Ampliado el 17/11 (tarea convenios-bdns-2): las cabeceras bilingües son largas (el castellano llega después del
// euskera), así que se miran 30 líneas; cuentan también la «colaboración entre el ayuntamiento y la asociación X»
// («… ELKARTEAREN ARTEKO LANKIDETZA») y las aportaciones a Euskal Fondoa. Si la cabecera cita el «convenio colectivo» /
// «hitzarmen kolektiboa», «convenio» no cuenta (lo citan las ayudas a la contratación). La concesión directa («concesión directa»,
// «subvención / ayuda directa», «zuzeneko diru-laguntza») solo cuenta si la cabecera no habla de un procedimiento
// abierto (evaluación individualizada, concurrencia, plazo de solicitudes): p. ej. Eibar concede «zuzenean» por
// evaluación individualizada a todos los clubes que lo piden (bdns-936268). El art. 22.2 de la Ley 38/2003 no sirve
// de señal: las ayudas sociales municipales (Portugalete, bdns-942048 y 942070) se conceden por él y las pide cualquiera.
// Ampliado el 17/11 (tarea nominativas-bdns-3): «nominatiboan» (euskera, bdns-939240), el documento es la aprobación
// definitiva del presupuesto o de un crédito adicional sin bases enlazadas (bdns-939974), o es la solicitud ya
// rellenada y fechada por la entidad beneficiaria («Datos de la solicitud … Fecha de la solicitud: 13/02/2026», bdns-941010, 920746).
const CABECERA_NO_SOLICITABLE = /\b(convenio|hitzarmen\w*|acuerdo de colaboraci[oó]n|lankidetza[- ]akordio\w*|reunidos|comparecen|bildurik|elkarturik|nominativ\w*|nomintiv\w*|nominatib\w*|izendun\w*|datos de la solicitud\b.{0,400}?fecha de la solicitud:\s*\d{1,2}\/\d{1,2}\/\d{4}|colaboraci[oó]n entre (?:el|la) (?:ayuntamiento|diputaci[oó]n|gobierno)[^.]{0,80}?\by (?:el|la|los|las) (?:asociaci[oó]n|club|fundaci[oó]n|federaci[oó]n|cofrad[ií]a|sociedad|entidad|comisi[oó]n)|(?:elkartearen|klubaren|fundazioaren|federazioaren) arteko lankidetza|euskal fondoa\w*)\b/i;
const CABECERA_DIRECTA = /\b(concesi[oó]n directa|(?:subvenci[oó]n|ayuda|aportaci[oó]n)(?: econ[oó]mica)? directa|zuzeneko (?:diru-?laguntza|laguntza|ekarpen)\w*)\b/i;
// La aprobación del presupuesto o de un crédito adicional solo cuenta si no hay bases reguladoras enlazadas: Barakaldo sube
// el presupuesto también a convocatorias abiertas con bases (colonias y campamentos, bdns-929714).
const CABECERA_PRESUPUESTO = /\baprobaci[oó]n definitiva del (?:presupuesto general|cr[eé]dito adicional)\b/i;
const CABECERA_ABIERTA = /evaluaci[oó]n individualizada|ebaluazio (?:bakoiztu|indibidualizatu)|concurrencia|norgehiagok|plazo de (?:presentaci[oó]n de )?solicitudes|eskaerak aurkezteko epea/i;
export function documentoNoSolicitable(textoDocs) {
  const conBases = /(?:^|\n)### Bases reguladoras/.test(String(textoDocs || ''));
  for (const b of String(textoDocs || '').split(/\n(?=### )/)) {
    if (!/^### Documento de la convocatoria: https:\/\/www\.(infosubvenciones\.es|pap\.hacienda\.gob\.es)\//.test(b)) continue;
    const lineas = b.split('\n').slice(1).map((l) => l.trim()).filter((l) => l && !/^\d+$|^--$/.test(l));
    let cab = lineas.slice(0, 30).join(' ').replace(/\s+/g, ' ');
    // Si habla del convenio colectivo, «convenio» / «hitzarmen» se refieren a él (ayudas a la contratación, bdns-927981)
    if (/convenios? colectiv|hitzarmen\w* kolektib/i.test(cab)) cab = cab.replace(/\b(convenio|hitzarmen)\w*/gi, '');
    cab = cab.slice(0, 1500);
    const m = cab.match(CABECERA_NO_SOLICITABLE) || (!CABECERA_ABIERTA.test(cab) && (cab.match(CABECERA_DIRECTA) || (!conBases && cab.match(CABECERA_PRESUPUESTO))));
    if (m) return m[0];
  }
  return '';
}

// "Decreto Foral 73/2026, de 23 de julio, ..., por el que se aprueban las bases reguladoras y la convocatoria de subvenciones para X" -> "Subvenciones para X"
export function limpiaTitulo(t) {
  let s = String(t || '').replace(/\s+/g, ' ').trim();
  const m = s.match(/^(?:decreto foral|orden foral|orden|resoluci[oó]n|acuerdo|extracto)\b.{0,220}?\b(?:por (?:el|la) que |que )(?:se )?(?:aprueban?|convocan?|regulan?|establecen?)(?: las bases reguladoras)?(?: y (?:se )?(?:convocan?|(?:la |las )?convocatorias?))?(?: (?:del|para el) (?:a[nñ]o|ejercicio) \d{4})?(?: de| del| para)?\s+(.{8,})$/i);
  if (m) s = m[1];
  s = s.replace(/^(?:la |las |el |los )/i, '').replace(/[.;]\s*$/, '');
  return frase(s.charAt(0).toUpperCase() + s.slice(1));
}

// ---------- Extracto publicado en el boletín (viene dentro del detalle de la BDNS) ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', uuml: 'ü', ordm: 'º', ordf: 'ª', euro: '€' };
function htmlATexto(h) {
  return String(h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div|h\d|tr)>/gi, '\n').replace(/<li[^>]*>/gi, '- ').replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => caracter(+n)).replace(/&([a-zA-Z]+);/g, (m, n) => ENT[n] ?? m)
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}
const SECCIONES = [
  ['objeto', /^(?:\w+[.:-]\s*)?(objeto|finalidad|descripci[oó]n del objeto)\b.{0,40}$/i],
  ['beneficiarios', /^(?:\w+[.:-]\s*)?(beneficiari|personas beneficiarias|destinatari|qui[eé]n puede)\S*.{0,60}$/i],
  ['requisitos', /^(?:\w+[.:-]\s*)?requisitos\b.{0,60}$/i],
  ['cuantia', /^(?:\w+[.:-]\s*)?(cuant[ií]a|importe|dotaci[oó]n|cr[eé]dito|financiaci[oó]n)\b.{0,60}$/i],
  ['plazo', /^(?:\w+[.:-]\s*)?(plazo|lugar y plazo|presentaci[oó]n de solicitudes)\b.{0,80}$/i],
  ['otros', /^(?:\w+[.:-]\s*)?(bases reguladoras|otros datos|criterios|documentaci[oó]n|forma de pago|r[eé]gimen|procedimiento|resoluci[oó]n|justificaci[oó]n|compatibilidad|descripci[oó]n)\b.{0,60}$/i],
];
export function partesExtracto(texto) {
  const out = { objeto: [], beneficiarios: [], requisitos: [], cuantia: [], plazo: [], otros: [] };
  let actual = 'otros';
  for (const l of texto.split('\n')) {
    const sec = l.length < 90 ? SECCIONES.find(([, re]) => re.test(l)) : null;
    if (sec) { actual = sec[0]; continue; }
    out[actual].push(l);
  }
  return out;
}

// ---------- Plazo calculado ("5 días hábiles desde el día siguiente a la publicación") ----------
const FESTIVOS = ['01-01', '01-06', '05-01', '08-15', '10-12', '11-01', '12-06', '12-08', '12-25'];
const habil = (d) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !FESTIVOS.includes(d.toISOString().slice(5, 10));
export function calculaFin(textoPlazo, publicacion) {
  if (!publicacion) return null;
  const t = norm(textoPlazo);
  const ini = new Date(publicacion + 'T00:00:00Z');
  ini.setUTCDate(ini.getUTCDate() + 1); // día siguiente a la publicación
  let m = t.match(/(\d+|un|una|dos|tres|quince|diez|veinte|treinta)\s+(dias?|mes(?:es)?|semanas?)\s*(habiles|naturales)?/);
  if (!m || !/public/.test(t)) return null;
  const NUM = { un: 1, una: 1, dos: 2, tres: 3, diez: 10, quince: 15, veinte: 20, treinta: 30 };
  const n = Number(m[1]) || NUM[m[1]];
  if (!n || n > 120) return null;
  const d = new Date(ini);
  if (/^mes/.test(m[2])) { d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(d.getUTCDate() - 1); }
  else if (/^semana/.test(m[2])) d.setUTCDate(d.getUTCDate() + 7 * n - 1);
  else if (m[3] === 'habiles' || !m[3]) { let k = habil(d) ? 1 : 0; while (k < n) { d.setUTCDate(d.getUTCDate() + 1); if (habil(d)) k++; } }
  else d.setUTCDate(d.getUTCDate() + n - 1);
  // Si el último día es inhábil, pasa al siguiente hábil
  while (!habil(d)) d.setUTCDate(d.getUTCDate() + 1);
  return { inicio: ini.toISOString().slice(0, 10), fin: d.toISOString().slice(0, 10) };
}

function ddmmyyyy(d) { return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); }
const txt = (v) => (v == null ? '' : typeof v === 'string' ? v : v.descripcion || v.description || v.nombre || '');
const lista = (v) => (Array.isArray(v) ? v.map(txt).filter(Boolean) : v ? [txt(v)].filter(Boolean) : []);

function paraBDNS(benef) {
  const out = new Set();
  for (const d of benef) {
    const n = norm(d);
    if (/fisicas que no desarrollan/.test(n)) out.add('particular');
    if (/fisicas que desarrollan|pyme y personas fisicas/.test(n)) { out.add('autonomo'); out.add('empresa'); }
    if (/pyme|gran empresa/.test(n)) out.add('empresa');
    if (/juridicas que no desarrollan|sin animo|asociaci/.test(n)) out.add('asociacion');
  }
  return [...out];
}

// Convocatorias (número) registradas desde «desde» cuyo ámbito es toda España o el País Vasco. Si una búsqueda falla,
// se sigue con las demás: en el peor caso solo se pierden las de otras comunidades ese día.
async function numerosAbiertosEuskadi(desde, log) {
  const nums = new Set();
  for (const reg of REGIONES_ABIERTAS) {
    try {
      for (let p = 0; p < MAX_PAGINAS_REGION; p++) {
        const r = await api(`/convocatorias/busqueda?vpd=GE&page=${p}&pageSize=${PAGE_SIZE}&fechaDesde=${encodeURIComponent(ddmmyyyy(desde))}&regiones=${reg}&order=fechaRecepcion&direccion=desc`);
        const content = r.content || [];
        for (const it of content) if (it.numeroConvocatoria) nums.add(String(it.numeroConvocatoria));
        if (!content.length || r.last === true || content.length < PAGE_SIZE) break;
      }
    } catch (e) { log(`BDNS: no se ha podido buscar por la región ${reg} (${e.message || e})`); }
  }
  return nums;
}

const primeraFicha = (d) => { if (Array.isArray(d)) d = d[0] || {}; if (d && d.content && Array.isArray(d.content)) d = d.content[0] || {}; return d || {}; };

async function antiguasAbiertas(yaEnIndice, desde, log) {
  let año;
  try { año = JSON.parse(fs.readFileSync(CACHE_AÑO, 'utf8')); } catch { log('BDNS antiguas abiertas: aún no hay cache/bdns_anio.json (lo crea el histórico semanal)'); return []; }
  let vistas = {};
  try { vistas = JSON.parse(fs.readFileSync(CACHE_ANTIGUAS, 'utf8')); } catch {}
  let fichas = {};
  try { fichas = JSON.parse(fs.readFileSync(CACHE_FICHAS_ANTIGUAS, 'utf8')); } catch {}
  const hoy = new Date().toISOString().slice(0, 10);
  const limite = desde.toISOString().slice(0, 10);
  const repaso = new Date(Date.now() - DIAS_REPASO * 864e5).toISOString().slice(0, 10);
  const candidatas = [];
  const sinPedir = [];
  const deHoy = []; // abiertas ya pedidas hoy: se usa la ficha guardada
  for (const it of año.convocatorias || []) {
    const num = String(it.numeroConvocatoria || '');
    if (!num || yaEnIndice.has(num) || (iso(it.fechaRecepcion) || '') >= limite) continue;
    let amb = clasifica(it.nivel1, it.nivel2, it.nivel3);
    // Estado y otros convocantes: solo las que el histórico marcó con ámbito toda España o País Vasco (abiertaEuskadi);
    // después pasan el mismo filtro de regiones de la ficha (estatalOk) que las recientes
    if (it.abiertaEuskadi && !amb) amb = { nivel: 'estado', nombre: 'España', convocante: frase(it.nivel2 || it.nivel3 || '') };
    if (!amb || (amb.nivel === 'estado' && !it.abiertaEuskadi) || RUIDO.test(it.descripcion || '') || tituloDeEntidad(limpiaTitulo(it.descripcion || ''))) continue;
    const v = vistas[num];
    if (v && v.fin && v.fin < hoy) continue; // cerrada: no se vuelve a pedir
    if (v && !v.fin && !v.abierta && v.visto >= repaso) continue; // sin fecha y no abierta: se repasa más adelante
    if (v && v.abierta && v.visto === hoy && fichas[num]) deHoy.push({ it, amb, num });
    else if (v) candidatas.push({ it, amb, num }); else sinPedir.push({ it, amb, num });
  }
  // Primero las abiertas conocidas que aún no se han pedido hoy (una vez al día para tener la ficha al día) y luego las
  // nuevas: primero las de Euskadi y, dentro de cada grupo, en el orden del histórico (las más recientes antes)
  const deEuskadi = sinPedir.filter((c) => c.amb.nivel !== 'estado');
  const deFuera = sinPedir.filter((c) => c.amb.nivel === 'estado');
  const lote = [...candidatas, ...[...deEuskadi, ...deFuera].slice(0, Math.max(0, MAX_ANTIGUAS - candidatas.length))];
  const det = await enParalelo(lote, 3, ({ num }) => api(`/convocatorias?vpd=GE&numConv=${num}`));
  const out = [];
  lote.forEach((c, k) => {
    if (!det[k] || det[k].error) return;
    const d = primeraFicha(det[k]);
    const fin = iso(d.fechaFinSolicitud);
    const abiertaFuente = d.abierto === true || d.abierto === 'true' || d.abierto === 'S';
    const abierta = fin ? fin >= hoy : abiertaFuente;
    vistas[c.num] = { fin: fin || null, abierta, visto: hoy };
    if (abierta) { out.push({ it: c.it, amb: c.amb, d: det[k] }); fichas[c.num] = det[k]; }
    else delete fichas[c.num];
  });
  for (const c of deHoy) out.push({ it: c.it, amb: c.amb, d: fichas[c.num] });
  // Solo se guardan las fichas de las que siguen abiertas
  // (las de fuera de Euskadi recientes, sin vista, se guardan mientras su ficha diga que siguen abiertas: ver recoger)
  const abiertaSegunFicha = (f) => { const x = primeraFicha(f); const fin = iso(x.fechaFinSolicitud); return fin ? fin >= hoy : (x.abierto === true || x.abierto === 'true' || x.abierto === 'S'); };
  for (const num of Object.keys(fichas)) { const v = vistas[num]; if (v ? (!v.abierta || (v.fin && v.fin < hoy)) : !abiertaSegunFicha(fichas[num])) delete fichas[num]; }
  try {
    fs.mkdirSync('cache', { recursive: true });
    fs.writeFileSync(CACHE_ANTIGUAS, JSON.stringify(vistas));
    fs.writeFileSync(CACHE_FICHAS_ANTIGUAS, JSON.stringify(fichas));
  } catch {}
  const pedidasNuevas = lote.length - candidatas.length;
  log(`BDNS antiguas abiertas: ${lote.length} fichas pedidas (${candidatas.length} conocidas y ${pedidasNuevas} sin revisar; ${sinPedir.length - pedidasNuevas} sin revisar aún, ${deEuskadi.length} de ellas de Euskadi antes del lote), ${deHoy.length} abiertas ya pedidas hoy con su ficha guardada, ${out.length} siguen abiertas`);
  return out;
}

export async function recoger(log) {
  const desde = new Date(Date.now() - DIAS_ATRAS * 864e5);
  const indice = [];
  const diag = {};
  let descartadas = 0;
  let vistos = 0;
  let deFuera = 0;
  const abiertosEuskadi = await numerosAbiertosEuskadi(desde, log);
  for (let p = 0; p < MAX_PAGINAS; p++) {
    const r = await api(`/convocatorias/busqueda?vpd=GE&page=${p}&pageSize=${PAGE_SIZE}&fechaDesde=${encodeURIComponent(ddmmyyyy(desde))}&order=fechaRecepcion&direccion=desc`);
    const content = r.content || [];
    vistos += content.length;
    for (const it of content) {
      let amb = clasifica(it.nivel1, it.nivel2, it.nivel3);
      // Otras comunidades, entidades locales y otros convocantes con ámbito toda España o País Vasco: van con las de
      // España (filtro «Euskadi, España y Europa» de la app) y con el convocante aparte
      if (!amb && abiertosEuskadi.has(String(it.numeroConvocatoria))) { amb = { nivel: 'estado', nombre: 'España', convocante: frase(it.nivel2 || it.nivel3 || '') }; deFuera++; }
      if (amb && !RUIDO.test(it.descripcion || '') && !tituloDeEntidad(limpiaTitulo(it.descripcion || ''))) indice.push({ it, amb });
      else if (amb) descartadas++;
      const txt2 = norm(`${it.nivel2} ${it.nivel3}`);
      if (/vasco|euskadi|eusko|gipuzk|guipuz|bizkai|vizcay|araba|alava|foral|foru/.test(txt2)) {
        const k = `${it.nivel1} | ${it.nivel2} | ${amb ? amb.nivel : 'NO CLASIFICADA'}`;
        diag[k] = (diag[k] || 0) + 1;
      }
    }
    if (!content.length || r.last === true || content.length < PAGE_SIZE) break;
  }
  log(`BDNS: ${vistos} convocatorias revisadas, ${indice.length} de Euskadi o abiertas desde Euskadi (${descartadas} descartadas por no ser solicitables; ${abiertosEuskadi.size} con ámbito toda España o País Vasco, ${deFuera} de ellas de otras comunidades, entidades locales u otros)`);
  for (const [k, n] of Object.entries(diag).sort((a, b) => b[1] - a[1]).slice(0, 40)) log(`  diag ${n} · ${k}`);

  const det = await enParalelo(indice, 3, ({ it }) => api(`/convocatorias?vpd=GE&numConv=${it.numeroConvocatoria}`));
  // Antiguas que siguen abiertas: se añaden al índice con su ficha ya descargada
  let antiguas = [];
  try { antiguas = await antiguasAbiertas(new Set(indice.map(({ it }) => String(it.numeroConvocatoria))), desde, log); }
  catch (e) { log(`BDNS antiguas abiertas: no se han podido revisar (${e.message || e})`); }
  for (const a of antiguas) { indice.push({ it: a.it, amb: a.amb }); det.push(a.d); }
  // Ámbito que incluye el País Vasco: toda España («ES - ESPAÑA»), el Noreste («ES2»), el País Vasco o uno de sus
  // territorios, o «XXXX - TODO EL MUNDO». Basta con que una de las regiones lo sea (convocatorias con varias regiones).
  const estatalOk = (d) => (d.regiones || []).some((r) => /^ES\s*-|^ES2(1\d?)?\s*-|^XXXX\s*-/i.test(String(r.descripcion || r || '').trim()));
  let fueraEstado = 0;
  const fichasFuera = {};
  const directasFuera = [];
  const salida = indice.map(({ it, amb }, k) => {
    let d = det[k] || {};
    if (Array.isArray(d)) d = d[0] || {};
    if (d.content && Array.isArray(d.content)) d = d.content[0] || {};
    // Estatales: solo las que se pueden pedir desde Euskadi (región «ES - España» o País Vasco)
    if (amb.nivel === 'estado' && !estatalOk(d)) { fueraEstado++; return null; }
    const num = String(it.numeroConvocatoria);
    // Convocantes de fuera de Euskadi: se guarda su ficha (tipo y regiones) y se quitan las de concesión directa
    if (amb.convocante) {
      if (d && d.id != null) fichasFuera[num] = d;
      if (directaFuera(d, it.descripcion || d.descripcion)) { directasFuera.push('bdns-' + num); return null; }
    }
    const titulo = limpiaTitulo(it.descripcion || d.descripcion || '');
    const benef = lista(d.tiposBeneficiarios);
    const finalidad = txt(d.descripcionFinalidad);
    const url = `https://www.infosubvenciones.es/bdnstrans/GE/es/convocatorias/${num}`;
    const organismo = frase(it.nivel3 || it.nivel2 || '');
    // Extracto del boletín: objeto, beneficiarios, cuantía y plazo; y fecha de publicación para calcular el cierre
    const anuncio = (d.anuncios || [])[0] || {};
    const extracto = htmlATexto(anuncio.texto || '');
    const partes = extracto ? partesExtracto(extracto) : null;
    const pubClave = Object.keys(anuncio).find((k) => /public/i.test(k) && /\d{4}-\d{2}-\d{2}/.test(String(anuncio[k])));
    const publicacion = (pubClave && String(anuncio[pubClave]).slice(0, 10)) || ((String(anuncio.url || '').match(/(20\d\d)\/(\d{2})\/(\d{2})/) || []).slice(1).join('-') || null);
    let inicioCalc = null, finCalc = null;
    if (!d.fechaFinSolicitud) {
      const c = calculaFin([d.textFin, partes ? partes.plazo.join(' ') : ''].join(' '), publicacion);
      if (c) { inicioCalc = d.fechaInicioSolicitud ? null : c.inicio; finCalc = c.fin; }
    }
    const lineasReq = partes ? [...partes.beneficiarios, ...partes.requisitos].filter((l) => /^[-•·]|^[a-z]\)|^\d+[.)]\s/.test(l)).map((l) => l.replace(/^(?:[-•·]|[a-z]\)|\d+[.)])\s*/, '')) : [];
    const benefTxt = partes ? partes.beneficiarios.filter((l) => !/^[-•·]|^[a-z]\)|^\d+[.)]\s/.test(l)) : [];
    const cuantiaTxt = partes ? partes.cuantia.filter((l) => !/dotaci[oó]n presupuestaria|aplicaci[oó]n presupuestaria|partida|cr[eé]dito (total|presupuestario)/i.test(l)) : [];
    return {
      id: 'bdns-' + num,
      bdns: num,
      titulo,
      tituloEu: it.descripcionLeng ? frase(it.descripcionLeng) : '',
      organismo,
      ministerio: amb.nivel === 'estado' && !amb.convocante ? (it.nivel2 || '') : undefined,
      ambito: amb,
      inicio: iso(d.fechaInicioSolicitud) || inicioCalc,
      fin: iso(d.fechaFinSolicitud) || finCalc,
      finCalculado: !!finCalc,
      publicacion,
      boletin: anuncio.url || '',
      textoPlazo: [d.textInicio, d.textFin].filter(Boolean).join(' · '),
      abiertoSegunFuente: d.abierto === true || d.abierto === 'true' || d.abierto === 'S',
      registrada: iso(it.fechaRecepcion),
      presupuesto: d.presupuestoTotal != null ? Number(d.presupuestoTotal) || null : null,
      cuantia: cuantiaTxt.join('\n'),
      resumen: partes && partes.objeto.length ? partes.objeto.slice(0, 4).join('\n') : (finalidad ? `Finalidad: ${finalidad}` : ''),
      dirigido: [...benef, ...benefTxt.filter((l) => l.length < 200)].join('\n'),
      requisitos: lineasReq.slice(0, 10),
      para: [...new Set([...paraBDNS(benef), ...paraDeTexto(titulo)])],
      temas: temasDe(titulo + ' ' + finalidad),
      // La sede del convocante solo si es un enlace a la ayuda; si es el dominio o la portada, la ficha de la BDNS
      url: /^[^/?#]+\/[^\s/]/.test(String(d.sedeElectronica || '').trim().replace(/^https?:\/\//i, '')) ? String(d.sedeElectronica).trim() : url,
      bases: String(d.urlBasesReguladoras || '').replace(/\s+/g, ''),
      fuentes: [{ nombre: 'BDNS', url }],
      _docs: docsBdns(d.documentos),
      _texto: [
        extracto ? 'Extracto publicado en el boletín:\n' + extracto : '',
        'Título: ' + (it.descripcion || ''),
        it.descripcionLeng ? 'Título en euskera: ' + it.descripcionLeng : '',
        'Organismo: ' + [it.nivel2, it.nivel3].filter(Boolean).join(' · '),
        finalidad ? 'Finalidad: ' + finalidad : '',
        benef.length ? 'Beneficiarios: ' + benef.join('; ') : '',
        d.textInicio ? 'Inicio del plazo: ' + d.textInicio : '',
        d.textFin ? 'Fin del plazo: ' + d.textFin : '',
        d.presupuestoTotal ? 'Presupuesto total de la convocatoria: ' + d.presupuestoTotal + ' euros' : '',
        lista(d.sectores).length ? 'Sectores: ' + lista(d.sectores).join('; ') : '',
        lista(d.instrumentos).length ? 'Instrumento: ' + lista(d.instrumentos).join('; ') : '',
      ].filter(Boolean).join('\n'),
      errorFicha: det[k] && det[k].error ? det[k].error : undefined,
    };
  }).filter(Boolean);
  log(`BDNS: ${directasFuera.length} de convocantes de fuera de Euskadi descartadas por ser de concesión directa${directasFuera.length ? ' · ' + directasFuera.slice(0, 40).join(', ') : ''}`);
  // Ficha de la BDNS de todas las de fuera de Euskadi (también las recientes) en cache/bdns_antiguas_fichas.json
  try {
    let fichas = {};
    try { fichas = JSON.parse(fs.readFileSync(CACHE_FICHAS_ANTIGUAS, 'utf8')); } catch {}
    Object.assign(fichas, fichasFuera);
    fs.mkdirSync('cache', { recursive: true });
    fs.writeFileSync(CACHE_FICHAS_ANTIGUAS, JSON.stringify(fichas));
  } catch {}
  return salida;
}

// ---------- Convocantes de fuera de Euskadi (tarea bdns-fuera-locales-directas, 1/12) ----------
// La BDNS pone a menudo «ES - ESPAÑA» en ayudas locales (Puente Genil, Picassent, Los Alcázares…), así que el filtro de
// regiones deja pasar ayudas que solo pueden pedir sus vecinos. Se descartan las que exigen empadronamiento, residencia,
// domicilio, sede o nacimiento en un municipio, provincia o comunidad distinta del País Vasco (docs/CATEGORIZACION.md,
// «Alcance»), y las de concesión directa (campo tipoConvocatoria de la BDNS) salvo premios y concursos.
const LUGAR_OK = /^(?:espa[nñ]a|el estado|el territorio (?:nacional|espa[nñ]ol|del estado)|territorio (?:nacional|espa[nñ]ol)|la uni[oó]n europea|un estado|cualquier|alg[uú]n|euskadi|el pa[ií]s vasco|la comunidad aut[oó]noma (?:del pa[ií]s vasco|de euskadi)|pa[ií]s vasco|araba|[aá]lava|bizkaia|vizcaya|gipuzkoa|guipúzcoa|el extranjero|el espacio econ[oó]mico)/i;
const RESIDENCIA = /\b(?:empadronad[oa]s?|empadronamiento|residentes?|residir|resida[n]?|residencia (?:legal |efectiva )?|domiciliad[oa]s?|domicilio (?:fiscal |social )?|sede (?:social )?|nacid[oa]s?)(?:\s+(?:legal(?:mente)?|efectiva(?:mente)?|habitual(?:mente)?|y|e))*\s+(?:en|dentro de)\s+(?:alguno de los municipios de |cualquiera de los municipios de )?([^.;:\n]{3,70})/gi;
const LUGAR_LOCAL = /^(?:el|la|los|las|este|esta|dicho|dicha|nuestr[oa])\s+(?:municipio|t[eé]rmino municipal|localidad|ciudad|villa|concejo|comunidad aut[oó]noma|regi[oó]n|provincia|isla|comarca|[aá]mbito territorial del (?:municipio|ayuntamiento))/i;
// Instituciones con nombre propio que no son un lugar («residentes en Cruz Roja», Puente Genil, bdns-884437)
const NO_LUGAR = /^(?:la )?(?:cruz roja|c[aá]ritas|centros?|residencias?|albergues?|pisos?|viviendas?|recursos?|instituciones?)\b/i;
const PREMIO = /premi|concurs|certamen|sari\b|lehiaketa/i;
// Concesión directa (instrumental o canónica) de un convocante de fuera: no se puede pedir, salvo premios y concursos
export const directaFuera = (d, titulo) => /^\s*concesi[oó]n directa/i.test(String((d && d.tipoConvocatoria) || '')) && !PREMIO.test(titulo || '');
// En premios y concursos solo se mira el principio (a veces la BDNS lleva adjunto otro plan municipal, Olvera, bdns-940059)
export function residenciaFuera(texto, titulo = '') {
  const t = PREMIO.test(titulo) ? String(texto || '').slice(0, 4000) : String(texto || '');
  for (const m of t.matchAll(RESIDENCIA)) {
    const lugar = m[1].trim();
    if (LUGAR_OK.test(lugar) || NO_LUGAR.test(lugar)) continue;
    // Requisito de una sola categoría o modalidad (premio local dentro de un concurso abierto): no cuenta
    const antes = t.slice(Math.max(0, m.index - 200), m.index);
    if (/categor[ií]a|modalidad|acc[eé]sit|premio (?:local|especial)/i.test(antes)) continue;
    // Residencia de un tercero («familiar residente en Melilla», bdns-890874), no del solicitante
    if (/(?:familiar(?:es)?|parientes?|fallecid[oa]s?|hu[eé]sped(?:es)?|\bdel|\bal|\bun|\buna)\s*$/i.test(antes)) continue;
    if (LUGAR_LOCAL.test(lugar) && !/pa[ií]s vasco|euskadi/i.test(lugar)) return m[0].slice(0, 120);
    // Nombre propio de un lugar («en Puente Genil», «en la Región de Murcia», «en Aragón»)
    const p = lugar.replace(/^(?:el|la|los|las)\s+/i, '').replace(/^(?:municipio|ciudad|villa|provincia|comunidad aut[oó]noma|regi[oó]n|isla|comarca)\s+(?:de|del)\s+/i, '');
    // Salvo excepciones de un caso concreto («con exclusión de los residentes en Melilla», «para los residentes en
    // Baleares…», «los beneficiarios residentes en…»: Melilla, bdns-890874)
    if (/(?:exclusi[oó]n de|excepto|salvo|para|beneficiari[oa]s|que ya)\s+(?:los|las|l[oa]s personas)?\s*$/i.test(antes)) continue;
    if (/^[A-ZÁÉÍÓÚÑ][a-záéíóúñü'·-]+/.test(p) && !LUGAR_OK.test(p)) return m[0].slice(0, 120);
  }
  return '';
}
