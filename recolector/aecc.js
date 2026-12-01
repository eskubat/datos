// AECC (Asociación Española Contra el Cáncer, a través de su Fundación Científica): unas diez ayudas anuales a la
// investigación en cáncer (proyectos, talento, predoctorales, prácticas de verano…) abiertas a investigadores y centros de
// toda España, también de Euskadi (tarea fuente-aecc). Entran como ámbito estatal y organismo privado (`fund-aecc` en
// recolector/organismos.js). Mismo método que recolector/sgae.js: cache/aecc.json tiene las páginas conocidas
// («paginas») y las secciones de ayudas del área del investigador de contraelcancer.es («catalogos»); el recolector lee
// los catálogos como EskubatBot, añade las páginas de ayudas que enlazan (máx. 15, sin las que encajan con «excluir»:
// resoluciones, adjudicadas, preguntas frecuentes…), lee cada una y SOLO publica las que tienen un plazo de solicitud
// claro y abierto. Si una página no se puede leer, se salta: no afecta a las demás fuentes.
import fs from 'node:fs';
import path from 'node:path';
import { pedir, texto, entidades, enParalelo, temasDe } from './comun.js';
import { plazo } from './ehu.js';

const LISTA = path.join('cache', 'aecc.json');
const MAX_DESCUBIERTAS = 15;

function hoyMadrid() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

// Fechas en número (13/11/2026, 13-11-2026, 13.11.2026)
const NUM = '(\\d{1,2})[/.-](\\d{1,2})[/.-](20\\d\\d)';
const isoNum = (d, m, y) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const fechaOk = (d, m) => Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31;

// Segundo intento cuando plazo() (fechas en letra tras «plazo») no encuentra nada: fechas en número junto a
// «plazo», «cierre», «fecha límite» o «solicitudes», con el año explícito. Se toma la última fecha de cierre
// («hasta», «cierre», «fin», «límite», o la segunda de un rango «del X al Y» / «X - Y»). Sin palabra de plazo
// cerca, no se publica: mejor 0 que un plazo equivocado.
export function plazoNumerico(t) {
  let inicio = null; let fin = null;
  const v = String(t || '').toLowerCase();
  // Bloque de cierre de las fichas de contraelcancer.es (visto en el registro del 30/11/2026):
  // «10/12/2026 Hora de cierre: 03:00 pm Estado: Abierta». La fecha va justo antes de «Hora de cierre».
  for (const m of v.matchAll(new RegExp(`${NUM}\\s*hora de cierre`, 'g'))) {
    if (!fechaOk(m[1], m[2])) continue;
    const ff = isoNum(m[1], m[2], m[3]);
    if (!fin || ff > fin) fin = ff;
  }
  if (fin) return { inicio, fin };
  const clave = /plazo|cierre|fecha l[ií]mite|presentaci[oó]n de solicitudes|solicitudes/g;
  for (const m of v.matchAll(clave)) {
    const tramo = v.slice(m.index, m.index + 200);
    if (/resoluci[oó]n|publicaci[oó]n de (la )?resoluci|incorporaci[oó]n|inicio del proyecto/.test(tramo.slice(0, 60))) continue;
    const rango = tramo.match(new RegExp(`${NUM}\\s*(?:-|–|al|a|hasta(?: el)?)\\s*${NUM}`));
    let ff = null; let ii = null;
    if (rango && fechaOk(rango[1], rango[2]) && fechaOk(rango[4], rango[5])) { ii = isoNum(rango[1], rango[2], rango[3]); ff = isoNum(rango[4], rango[5], rango[6]); }
    else {
      const f = tramo.match(new RegExp(`(?:hasta(?: el)?|cierre[^0-9]{0,30}|fin[^0-9]{0,30}|l[ií]mite[^0-9]{0,30}|:)\\s*(?:d[ií]a\\s+)?${NUM}`));
      if (f && fechaOk(f[1], f[2])) ff = isoNum(f[1], f[2], f[3]);
    }
    if (ff && (!fin || ff > fin)) { fin = ff; inicio = ii && ii <= ff ? ii : null; }
  }
  return { inicio, fin };
}

// Para el registro: 160 caracteres alrededor de la primera mención de plazo o fechas, y ver así cómo lo escribe la página
function muestraPlazo(t) {
  const v = String(t || '');
  const m = v.match(/plazo|fecha l[ií]mite|cierre|apertura|calendario/i);
  return m ? v.slice(Math.max(0, m.index - 20), m.index + 140).replace(/\s+/g, ' ').trim() : '';
}

const limpiaUrl = (u) => u.replace(/[#?].*$/, '').replace(/\/$/, '');
// Sin el año del final, para que la convocatoria de cada año tenga el mismo id base (el año se añade con el plazo)
const idDe = (u) => 'aecc-' + limpiaUrl(u).split('/').pop().toLowerCase().replace(/-?20\d\d$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// Enlaces de los catálogos a convocatorias del área del investigador de contraelcancer.es (sin PDF)
export function enlacesConvocatorias(html, base, excluir) {
  const out = new Map();
  for (const m of String(html || '').matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    let u;
    try { u = new URL(entidades(m[1]), base).href; } catch { continue; }
    if (!/^https:\/\/(www\.)?contraelcancer\.es\/es\/area-investigador\/ayudas\/[^?#]+$/.test(u) || /\.pdf($|\?)/i.test(u)) continue;
    // Solo páginas de una convocatoria concreta, con el año al final (…/proyectos-generales-aecc-2027)
    if (!/-20\d\d\/?$/.test(u)) continue;
    const titulo = texto(m[2]).replace(/\s+/g, ' ').trim();
    if (excluir && (excluir.test(titulo) || excluir.test(u))) continue;
    const k = limpiaUrl(u);
    if (k === limpiaUrl(base)) continue;
    if (!out.has(k)) out.set(k, titulo);
  }
  return [...out].map(([url, titulo]) => ({ url, titulo }));
}

function tituloDePagina(html) {
  const h1 = String(html).match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const t = h1 ? texto(h1[1]) : (String(html).match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
  return entidades(t).replace(/\s*[-|–]\s*(AECC|Asociaci[oó]n Espa[nñ]ola Contra el C[aá]ncer|Contra el C[aá]ncer)\s*$/i, '').replace(/\s+/g, ' ').trim();
}

export async function recoger(log = console.log) {
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(LISTA, 'utf8')); } catch (e) { throw new Error(`No se puede leer ${LISTA}: ${e.message}`); }
  const excluir = cfg.excluir ? new RegExp(cfg.excluir, 'i') : null;
  const lista = (cfg.paginas || []).filter((x) => x && x.id && /^https?:\/\//.test(x.url || ''));
  const conocidas = new Set(lista.map((x) => limpiaUrl(x.url)));
  let descubiertas = 0;
  for (const c of cfg.catalogos || []) {
    try {
      const html = await pedir(c, { tries: 2 });
      for (const e of enlacesConvocatorias(html, c, excluir)) {
        if (descubiertas >= MAX_DESCUBIERTAS || conocidas.has(e.url)) continue;
        conocidas.add(e.url); descubiertas++;
        lista.push({ id: idDe(e.url), titulo: '', enlace: e.titulo, url: e.url, para: ['particular'], descubierta: true });
      }
    } catch (e) { log(`AECC: no se pudo leer el catálogo ${c} (${e.message}); solo se leen las páginas de la lista`); }
  }
  const hoy = hoyMadrid();
  const items = [];
  let leidas = 0;
  await enParalelo(lista, 2, async (x) => {
    let html = '';
    try { html = await pedir(x.url, { tries: 2 }); leidas++; } catch (e) { log(`AECC: no se pudo leer ${x.url} (${e.message}); se salta`); return; }
    const pagina = texto(html);
    const titulo = x.titulo || tituloDePagina(html) || x.enlace;
    if (!titulo) { log(`AECC: ${x.url} sin título; no se publica`); return; }
    if (excluir && x.descubierta && excluir.test(titulo)) { log(`AECC: ${x.id} («${titulo}») no es una convocatoria; no se publica`); return; }
    if (/plazo (de (solicitud|presentaci[oó]n) )?(cerrado|finalizado)|convocatoria cerrada|hora de cierre:?\s*[\d:]+\s*(?:[ap]\.?\s?m\.?)?\s*estado:?\s*cerrada/i.test(pagina)) { log(`AECC: ${x.id} cerrada según la página`); return; }
    let { inicio, fin } = plazo(pagina, hoy);
    if (!fin) ({ inicio, fin } = plazoNumerico(pagina));
    if (!fin) { const mu = muestraPlazo(pagina); log(`AECC: ${x.id} («${titulo}») sin plazo de solicitud reconocible; no se publica${mu ? ` · texto: «${mu}»` : ' · la página no menciona plazo ni fechas'}`); return; }
    if (fin < hoy) { log(`AECC: ${x.id} cerrada (plazo hasta ${fin}); no se publica`); return; }
    if (inicio && inicio > hoy) log(`AECC: ${x.id} próxima (abre el ${inicio})`);
    items.push({
      id: `${x.id}-${fin.slice(0, 4)}`,
      titulo,
      organismo: 'Asociación Española Contra el Cáncer (AECC)',
      ambito: { nivel: 'estado', nombre: 'España', terr: null },
      inicio, fin,
      resumen: x.resumen || '', dirigido: x.dirigido || 'Personal investigador y centros de investigación de España', cuantia: '', presupuesto: null,
      para: x.para && x.para.length ? x.para : ['particular'],
      temas: temasDe([titulo, x.resumen || ''].join(' ')),
      url: x.url,
      fuentes: [{ nombre: 'contraelcancer.es', url: x.url }],
      _urls: x.docs || [],
      _texto: [titulo, x.resumen || '', x.dirigido || '', pagina.slice(0, 12000)].join('\n'),
    });
  });
  log(`AECC: ${lista.length} páginas (${descubiertas} desde el catálogo), ${leidas} leídas, ${items.length} con plazo abierto`);
  return items;
}
