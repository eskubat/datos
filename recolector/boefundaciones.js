// Fundaciones privadas que anuncian sus becas y premios en el BOE (tarea fuente-boe-fundaciones).
// Fundaciones de ámbito estatal (Ramón Areces, Amancio Ortega, Universia…) publican el anuncio de sus convocatorias en
// la sección V del BOE (V-B «Otros anuncios oficiales» y V-C «Anuncios particulares»), que no llega por la BDNS.
// Se lee el sumario diario de los datos abiertos del BOE (https://www.boe.es/datosabiertos/api/boe/sumario/AAAAMMDD,
// en JSON, como EskubatBot) de los últimos DIAS días, y se queda con los anuncios de la sección V cuyo emisor o título
// es una fundación y cuyo título habla de becas, premios, ayudas o convocatorias. De cada uno se lee el anuncio (HTML)
// y SOLO se publica si tiene un plazo de solicitud claro y abierto (mismo reconocimiento de plazo que la UPV/EHU).
// Caché: cache/boe_fundaciones_v2/<AAAAMMDD>.json guarda los anuncios candidatos de cada sumario ya leído (un sumario
// pasado no cambia), así cada día solo se descarga el sumario nuevo; los de más de DIAS días se borran.
// Si un sumario o un anuncio no se puede leer, se salta: el fallo no afecta a las demás fuentes.
import fs from 'node:fs';
import path from 'node:path';
import { pedir, texto, enParalelo, temasDe, paraDeTexto } from './comun.js';
import { plazo } from './ehu.js';

const DIAS = 60;
// v2 (1/12/2026): los sumarios guardados antes no traían los anuncios de V-C (ver itemsDe); se vuelven a leer una vez
const CACHE = path.join('cache', 'boe_fundaciones_v2');
const SECCIONES = /^5[BC]$/;
// «Fundación»/«Fundazioa», no «fundacional» (salía el movimiento asociativo y fundacional del Instituto de las Mujeres)
const ES_FUNDACION = /fundaci[oó]n(?:es)?(?![a-záéíóú])|fundazio/i;
const ES_CONVOCATORIA = /\bbecas?\b|\bpremios?\b|\bayudas?\b|convocatoria|\bconcurso\b|residencias? art[ií]stic/i;
const NO = /licitaci|formalizaci[oó]n|contrat(o|aci[oó]n)|extrav[ií]o|fusi[oó]n|disoluci|transformaci[oó]n|cambio de denominaci|subasta|notar[ií]a|junta general|resoluci[oó]n de concesi|concedid|adjudica/i;

const p2 = (n) => String(n).padStart(2, '0');
// Plazo escrito sin la palabra «plazo» (Premios Princesa de Girona en el BOE, V-C): «Las candidaturas deberán enviarse
// antes de las 23:59 horas del 30 de noviembre de 2026». Solo con año explícito, para no adivinarlo.
const MESES_FIN = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
function finAntesDe(t) {
  const m = String(t || '').toLowerCase().match(/(?:candidaturas|solicitudes|propuestas)[^.]{0,120}?antes (?:de las \d{1,2}[:.]\d{2}(?: horas?)? )?del? (?:d[ií]a )?(\d{1,2}) de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre) de (20\d\d)/);
  return m ? `${m[3]}-${p2(MESES_FIN[m[2]])}-${p2(m[1])}` : null;
}
function hoyMadrid() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
const lista = (x) => (Array.isArray(x) ? x : x ? [x] : []);
const capital = (s) => String(s || '').toLowerCase().replace(/(^|[\s«"(\-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\b(De|Del|La|Las|Los|Y|E|Para|En|El)\b/g, (m) => m.toLowerCase());

// Anuncios de un departamento estén donde estén: en el JSON suelen ir en dep.item o dep.epigrafe[].item, pero la
// muestra del 1/12/2026 dio en V-C «1 departamentos, 0 epígrafes, 0 anuncios» (van bajo otra clave), así que se
// recorre el departamento entero y se toma todo objeto con identificador y título, con el nombre del epígrafe si lo hay.
function itemsDe(dep) {
  const out = [];
  const visita = (n, epi, clave) => {
    if (Array.isArray(n)) { for (const x of n) visita(x, epi, clave); return; }
    if (!n || typeof n !== 'object') return;
    if (n.identificador && n.titulo) { out.push([epi, n]); return; }
    const e = clave === 'epigrafe' && n.nombre ? n.nombre : epi;
    for (const [k, v] of Object.entries(n)) if (v && typeof v === 'object') visita(v, e, k);
  };
  for (const [k, v] of Object.entries(dep || {})) if (v && typeof v === 'object') visita(v, '', k);
  return out;
}

// Recorre el sumario (seccion > departamento > epigrafe > item, con objetos o listas según el día) y saca los anuncios de la sección V
function anuncios(sumario) {
  const out = [];
  const diarios = lista(sumario?.data?.sumario?.diario);
  for (const d of diarios) for (const s of lista(d.seccion)) {
    if (!SECCIONES.test(String(s.codigo || ''))) continue;
    for (const dep of lista(s.departamento)) {
      const emisor = dep.nombre || '';
      for (const [epi, it] of itemsDe(dep)) {
        const titulo = String(it.titulo || '').trim();
        if (!it.identificador || !titulo) continue;
        if (!(ES_FUNDACION.test(emisor) || ES_FUNDACION.test(epi) || ES_FUNDACION.test(titulo))) continue;
        if (!ES_CONVOCATORIA.test(titulo) || NO.test(titulo)) continue;
        const pdf = typeof it.url_pdf === 'object' ? it.url_pdf?.texto : it.url_pdf;
        out.push({ id: it.identificador, titulo, emisor, seccion: s.codigo, html: it.url_html || `https://www.boe.es/diario_boe/txt.php?id=${it.identificador}`, pdf: pdf || '' });
      }
    }
  }
  return out;
}

// Muestra de cómo vienen las secciones V-B y V-C en el sumario (tarea boe-fundaciones-comprobar-5c): cuántos
// departamentos, epígrafes y anuncios trae cada una y unos ejemplos «departamento › epígrafe › título», dando
// prioridad a los que nombran una fundación en cualquier campo. Solo se escribe en el registro para el sumario de hoy.
function muestra(sumario) {
  const lineas = [];
  for (const d of lista(sumario?.data?.sumario?.diario)) for (const s of lista(d.seccion)) {
    if (!SECCIONES.test(String(s.codigo || ''))) continue;
    let deps = 0; let epis = 0; const ej = []; const claves = new Set();
    for (const dep of lista(s.departamento)) {
      deps++;
      epis += lista(dep.epigrafe).length;
      for (const k of Object.keys(dep || {})) claves.add(k);
      for (const [epi, it] of itemsDe(dep)) ej.push([dep.nombre || '', epi, it.titulo || '']);
    }
    const fund = ej.filter((x) => ES_FUNDACION.test(x.join(' ')));
    const ejemplos = [...fund, ...ej.filter((x) => !fund.includes(x))].slice(0, 4).map((x) => x.map((y) => String(y).slice(0, 90)).join(' › '));
    // 2/12/2026: en V-C el departamento trae la clave «texto» y solo salía 1 anuncio; se cuentan los identificadores
    // del JSON de la sección para saber si itemsDe se deja alguno, y se muestra el principio de «texto»
    const ids = (JSON.stringify(s).match(/"identificador"/g) || []).length;
    const textos = lista(s.departamento).filter((dep) => dep && dep.texto).map((dep) => JSON.stringify(dep.texto).slice(0, 300));
    lineas.push(`sección ${s.codigo}: ${deps} departamentos, ${epis} epígrafes, ${ej.length} anuncios (${fund.length} nombran una fundación; ${ids} identificadores en el JSON); claves del departamento: ${[...claves].join(', ') || 'ninguna'}; ejemplos: ${ejemplos.join(' | ') || 'ninguno'}${textos.length ? `; texto: ${textos.join(' | ')}` : ''}`);
  }
  return lineas;
}

export async function recoger(log = console.log) {
  fs.mkdirSync(CACHE, { recursive: true });
  const hoy = hoyMadrid();
  const base = new Date(`${hoy}T12:00:00Z`);
  const fechas = [];
  for (let i = 0; i < DIAS; i++) { const d = new Date(base - i * 86400000); if (d.getUTCDay() !== 0) fechas.push(`${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`); }
  // Borra la caché de los sumarios que ya no se miran
  const limite = fechas[fechas.length - 1];
  for (const f of fs.readdirSync(CACHE)) if (/^\d{8}\.json$/.test(f) && f.slice(0, 8) < limite) fs.rmSync(path.join(CACHE, f));

  const candidatos = [];
  let leidos = 0; let fallos = 0; let nuevos = 0;
  await enParalelo(fechas, 2, async (f) => {
    const archivo = path.join(CACHE, `${f}.json`);
    if (fs.existsSync(archivo)) { try { candidatos.push(...JSON.parse(fs.readFileSync(archivo, 'utf8'))); leidos++; return; } catch { /* se vuelve a pedir */ } }
    try {
      const s = await pedir(`https://www.boe.es/datosabiertos/api/boe/sumario/${f}`, { json: true, tries: 2 });
      if (f === fechas[0]) { try { for (const l of muestra(s)) log(`BOE fundaciones (muestra ${f}): ${l}`); } catch { /* la muestra nunca impide leer el sumario */ } }
      const c = anuncios(s).map((x) => ({ ...x, fecha: `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}` }));
      candidatos.push(...c);
      // El sumario de hoy no se guarda hasta el día siguiente (por si aún no está completo)
      if (f !== fechas[0]) fs.writeFileSync(archivo, JSON.stringify(c, null, 1));
      leidos++; nuevos++;
    } catch (e) {
      // 404: día sin BOE (festivos) → se guarda vacío para no volver a pedirlo
      if (/HTTP 404/.test(e.message) && f !== fechas[0]) fs.writeFileSync(archivo, '[]'); else fallos++;
    }
  });
  if (!leidos && fallos) throw new Error(`No se pudo leer ningún sumario del BOE (${fallos} fallos)`);

  const items = [];
  let cerradas = 0; let sinPlazo = 0;
  const unicos = [...new Map(candidatos.map((x) => [x.id, x])).values()];
  await enParalelo(unicos, 2, async (x) => {
    let pagina = '';
    try { pagina = texto(await pedir(x.html, { tries: 2 })); } catch (e) { log(`BOE fundaciones: no se pudo leer ${x.id} (${e.message}); se salta`); return; }
    const r = plazo(pagina, hoy);
    const inicio = r.inicio;
    const fin = r.fin || finAntesDe(pagina);
    if (!fin) { sinPlazo++; log(`BOE fundaciones: ${x.id} sin plazo de solicitud reconocible; no se publica («${x.titulo.slice(0, 80)}»)`); return; }
    if (fin < hoy) { cerradas++; return; }
    const organismo = ES_FUNDACION.test(x.emisor) ? capital(x.emisor) : (x.titulo.match(/fundaci[oó]n\s+[^,.;:]+/i) || [x.emisor])[0];
    const url = `https://www.boe.es/diario_boe/txt.php?id=${x.id}`;
    items.push({
      id: `boe-${x.id}`,
      // «Anuncio de la Fundación X por el que se convocan becas de…» → «Becas de…» (el organismo va aparte; los títulos se estandarizan después)
      titulo: (x.titulo.match(/por (?:el|la) que se (?:convoca|anuncia|hace p[uú]blica)n?(?: la convocatoria de)?\s+(.{12,})/i)?.[1] || x.titulo.replace(/^anuncio de la\s+/i, '')).replace(/\.$/, '').replace(/^./, (c) => c.toUpperCase()),
      organismo,
      ambito: { nivel: 'estado', nombre: 'España', terr: null },
      inicio, fin, publicacion: x.fecha,
      resumen: '', dirigido: '', cuantia: '', presupuesto: null,
      para: (() => { const p = paraDeTexto(pagina.slice(0, 6000)); return p.length ? p : ['particular']; })(),
      temas: temasDe([x.titulo, pagina.slice(0, 3000)].join(' ')),
      url,
      fuentes: [{ nombre: 'BOE', url }],
      _urls: x.pdf ? [x.pdf] : [],
      _texto: [x.titulo, pagina.slice(0, 12000)].join('\n'),
      privada: true,
    });
  });
  log(`BOE fundaciones: ${fechas.length} sumarios (${nuevos} descargados, ${fallos} fallos), ${unicos.length} anuncios de fundaciones, ${items.length} con plazo abierto, ${cerradas} cerrados, ${sinPlazo} sin plazo reconocible`);
  return items;
}
