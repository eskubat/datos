// Fundación MAPFRE: Ayudas a la Investigación Ignacio H. de Larramendi, Premios a la Innovación Social y Premios
// Sociales (tarea fuente-fundacion-mapfre). Son convocatorias anuales abiertas a personas y entidades de cualquier país,
// así que entran como ámbito estatal y organismo privado (`fund-mapfre` en recolector/organismos.js). Mismo método que
// recolector/sgae.js: cache/mapfre.json tiene las páginas conocidas («paginas») y el listado de convocatorias de
// fundacionmapfre.org («catalogos»); el recolector lee el listado como EskubatBot, añade las páginas de premios o
// ayudas que enlaza (máx. 10, sin las que encajan con «excluir»: ganadores, fallos, jurado…), lee cada una y SOLO
// publica las que tienen un plazo de solicitud claro y abierto. Algunas páginas solo están en inglés, así que además
// del plazo en castellano («hasta el 15 de enero de 2027») reconoce «deadline… January 15, 2027» o «until 15 January
// 2027». Si una página no se puede leer, se salta: no afecta a las demás fuentes.
import fs from 'node:fs';
import path from 'node:path';
import { pedir, texto, entidades, enParalelo, temasDe } from './comun.js';
import { plazo as plazoEs } from './ehu.js';

const LISTA = path.join('cache', 'mapfre.json');
const MAX_DESCUBIERTAS = 10;
const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const MES = '(january|february|march|april|may|june|july|august|september|october|november|december)';
const p2 = (n) => String(n).padStart(2, '0');

function hoyMadrid() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

// Plazo en inglés: fecha con año en los 300 caracteres que siguen a «deadline», «until», «applications… close»
export function plazoEn(t) {
  let fin = null;
  for (const m of String(t).matchAll(/deadline|until|no later than|close[sd]? on|submission period/gi)) {
    const v = t.slice(m.index, m.index + 300).toLowerCase();
    const a = v.match(new RegExp(`${MES}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d\\d)`));
    const b = v.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MES},?\\s+(20\\d\\d)`));
    const f = a && (!b || a.index <= b.index) ? `${a[3]}-${p2(MONTHS[a[1]])}-${p2(a[2])}` : b ? `${b[3]}-${p2(MONTHS[b[2]])}-${p2(b[1])}` : null;
    if (f && (!fin || f > fin)) fin = f;
  }
  return { inicio: null, fin };
}

export function plazo(t, hoy = hoyMadrid()) {
  const es = plazoEs(t, hoy);
  return es.fin ? es : plazoEn(t);
}

const limpiaUrl = (u) => u.replace(/[#?].*$/, '').replace(/\/$/, '');
const idDe = (u) => 'mapfre-' + limpiaUrl(u).split('/').pop().toLowerCase().replace(/-?20\d\d$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// Enlaces del listado a páginas de premios o ayudas de fundacionmapfre.org (sin PDF)
export function enlacesConvocatorias(html, base, excluir) {
  const out = new Map();
  for (const m of String(html || '').matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    let u;
    try { u = new URL(entidades(m[1]), base).href; } catch { continue; }
    if (!/^https:\/\/(www\.)?fundacionmapfre\.org\/(en\/)?(premios-ayudas|awards-aids)\/[^?#]+$/.test(u) || /\.pdf($|\?)/i.test(u)) continue;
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
  return entidades(t).replace(/\s*[-|–]\s*Fundaci[oó]n MAPFRE\s*$/i, '').replace(/\s+/g, ' ').trim();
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
    } catch (e) { log(`Fundación MAPFRE: no se pudo leer el listado ${c} (${e.message}); solo se leen las páginas de la lista`); }
  }
  const hoy = hoyMadrid();
  const items = [];
  let leidas = 0;
  await enParalelo(lista, 2, async (x) => {
    let html = '';
    try { html = await pedir(x.url, { tries: 2 }); leidas++; } catch (e) { log(`Fundación MAPFRE: no se pudo leer ${x.url} (${e.message}); se salta`); return; }
    const pagina = texto(html);
    const titulo = x.titulo || tituloDePagina(html) || x.enlace;
    if (!titulo) { log(`Fundación MAPFRE: ${x.url} sin título; no se publica`); return; }
    if (excluir && x.descubierta && excluir.test(titulo)) { log(`Fundación MAPFRE: ${x.id} («${titulo}») no es una convocatoria; no se publica`); return; }
    if (/plazo (de (solicitud|presentaci[oó]n|inscripci[oó]n) )?(cerrado|finalizado)|convocatoria cerrada|call (is )?closed/i.test(pagina)) { log(`Fundación MAPFRE: ${x.id} cerrada según la página`); return; }
    const { inicio, fin } = plazo(pagina, hoy);
    if (!fin) { log(`Fundación MAPFRE: ${x.id} («${titulo}») sin plazo de solicitud reconocible; no se publica`); return; }
    if (fin < hoy) { log(`Fundación MAPFRE: ${x.id} cerrada (plazo hasta ${fin}); no se publica`); return; }
    if (inicio && inicio > hoy) log(`Fundación MAPFRE: ${x.id} próxima (abre el ${inicio})`);
    items.push({
      id: `${x.id}-${fin.slice(0, 4)}`,
      titulo,
      organismo: 'Fundación MAPFRE',
      ambito: { nivel: 'estado', nombre: 'España', terr: null },
      inicio, fin,
      resumen: x.resumen || '', dirigido: x.dirigido || '', cuantia: '', presupuesto: null,
      para: x.para && x.para.length ? x.para : ['particular'],
      temas: temasDe([titulo, x.resumen || ''].join(' ')),
      url: x.url,
      fuentes: [{ nombre: 'fundacionmapfre.org', url: x.url }],
      _urls: x.docs || [],
      _texto: [titulo, x.resumen || '', x.dirigido || '', pagina.slice(0, 12000)].join('\n'),
    });
  });
  log(`Fundación MAPFRE: ${lista.length} páginas (${descubiertas} desde el listado), ${leidas} leídas, ${items.length} con plazo abierto`);
  return items;
}
