// Fundación SGAE: ayudas, incentivos y premios para autores (tarea fuente-fundacion-sgae). Abiertas a toda España (en
// la mayoría hay que ser socio de la SGAE), así que entran como ámbito estatal y organismo privado (`fund-sgae` en
// recolector/organismos.js). Mismo método que recolector/mondragon.js: cache/sgae.json tiene las páginas conocidas
// («paginas») y la sección «actividad» de fundacionsgae.org («catalogos»); el recolector lee el catálogo como EskubatBot,
// añade las páginas de ayudas, premios o incentivos que enlaza (máx. 15, sin las que encajan con «excluir»: conciertos,
// jornadas, fallos…), lee cada una y SOLO publica las que tienen un plazo de solicitud claro y abierto. Si una página no
// se puede leer, se salta: no afecta a las demás fuentes.
import fs from 'node:fs';
import path from 'node:path';
import { pedir, texto, entidades, enParalelo, temasDe } from './comun.js';
import { plazo } from './ehu.js';

const LISTA = path.join('cache', 'sgae.json');
const MAX_DESCUBIERTAS = 15;
const MAX_MAPA = 20;
const BASE = 'https://fundacionsgae.org';

// El listado de /actividades/ se carga por JavaScript (tarea sgae-listado-js): el HTML solo trae las destacadas del
// carrusel. Para ver todas las convocatorias se usa lo que publica cualquier WordPress sin JavaScript: el mapa del sitio
// (sitemap_index.xml de Yoast, wp-sitemap.xml del núcleo o sitemap.xml) y, si no hay, la API REST (/wp-json/wp/v2/types
// para encontrar el tipo de contenido de las actividades y su listado). Pocas peticiones (2-4) y si fallan se sigue solo
// con el catálogo y la lista de cache/sgae.json.
export function urlsDeMapa(xml) {
  const out = [];
  for (const m of String(xml || '').matchAll(/<(url|sitemap)>([\s\S]*?)<\/\1>/gi)) {
    const loc = (m[2].match(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]+?)(?:\]\]>)?\s*<\/loc>/i) || [])[1];
    if (!loc) continue;
    const lastmod = (m[2].match(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/i) || [])[1] || '';
    out.push({ tipo: m[1].toLowerCase(), url: entidades(loc.trim()), lastmod });
  }
  return out;
}

// Convocatorias candidatas (mismo filtro que el catálogo) que no sean de un año anterior, las más recientes primero
export function candidatasDeMapa(urls, excluir, incluir, anio) {
  const vistas = new Set();
  return urls
    .filter((x) => /^https:\/\/(www\.)?fundacionsgae\.org\/actividad\/[^/]+\/?$/.test(x.url))
    .filter((x) => /ayuda|premio|incentivo|beca|convocatoria|certamen/i.test(x.url))
    .filter((x) => !(excluir && excluir.test(x.url) && !(incluir && incluir.test(x.url))))
    .filter((x) => { const a = (limpiaUrl(x.url).match(/-(20\d\d)(?:-\d+)?$/) || [])[1]; return !a || Number(a) >= anio; })
    .filter((x) => { const k = limpiaUrl(x.url); if (vistas.has(k)) return false; vistas.add(k); return true; })
    .sort((a, b) => String(b.lastmod).localeCompare(String(a.lastmod)));
}

async function descubrirEnMapa(log) {
  for (const raiz of ['/sitemap_index.xml', '/wp-sitemap.xml', '/sitemap.xml']) {
    let xml;
    try { xml = await pedir(BASE + raiz, { tries: 1 }); } catch { continue; }
    const entradas = urlsDeMapa(xml);
    if (!entradas.length) continue;
    // Índice de mapas: solo los de actividades (máx. 3)
    const hijos = entradas.filter((x) => x.tipo === 'sitemap' && /activ/i.test(x.url)).slice(0, 3);
    let urls = entradas.filter((x) => x.tipo === 'url');
    for (const h of hijos) {
      try { urls = urls.concat(urlsDeMapa(await pedir(h.url, { tries: 1 }))); } catch (e) { log(`Fundación SGAE: no se pudo leer el mapa ${h.url} (${e.message})`); }
    }
    if (urls.length) return { origen: BASE + raiz, urls };
  }
  return null;
}

async function descubrirEnApi(log) {
  let tipos;
  try { tipos = JSON.parse(await pedir(BASE + '/wp-json/wp/v2/types', { tries: 1, json: true })); } catch { return null; }
  const t = Object.values(tipos || {}).find((x) => x && /activ/i.test(`${x.slug || ''} ${x.rest_base || ''}`));
  if (!t || !t.rest_base) return null;
  try {
    const lista = JSON.parse(await pedir(`${BASE}/wp-json/wp/v2/${t.rest_base}?per_page=100&orderby=modified&_fields=link,modified`, { tries: 1, json: true }));
    const urls = (Array.isArray(lista) ? lista : []).filter((x) => x && x.link).map((x) => ({ tipo: 'url', url: x.link, lastmod: x.modified || '' }));
    return urls.length ? { origen: `${BASE}/wp-json/wp/v2/${t.rest_base}`, urls } : null;
  } catch (e) { log(`Fundación SGAE: no se pudo leer la API ${t.rest_base} (${e.message})`); return null; }
}

function hoyMadrid() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const limpiaUrl = (u) => u.replace(/[#?].*$/, '').replace(/\/$/, '');
// Sin el año del final, para que la convocatoria de cada año tenga el mismo id base (el año se añade con el plazo)
const idDe = (u) => 'sgae-' + limpiaUrl(u).split('/').pop().toLowerCase().replace(/-?20\d\d$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// Enlaces del catálogo a convocatorias de fundacionsgae.org (ayudas, premios, incentivos, becas; sin PDF)
export function enlacesConvocatorias(html, base, excluir, incluir) {
  const out = new Map();
  for (const m of String(html || '').matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    let u;
    try { u = new URL(entidades(m[1]), base).href; } catch { continue; }
    if (!/^https:\/\/(www\.)?fundacionsgae\.org\/actividad\/[^/]+\/?$/.test(u) || /\.pdf($|\?)/i.test(u)) continue;
    if (!/ayuda|premio|incentivo|beca|convocatoria|certamen/i.test(u)) continue;
    const titulo = texto(m[2]).replace(/\s+/g, ' ').trim();
    if (excluir && (excluir.test(titulo) || excluir.test(u)) && !(incluir && (incluir.test(titulo) || incluir.test(u)))) continue;
    const k = limpiaUrl(u);
    if (k === limpiaUrl(base)) continue;
    if (!out.has(k)) out.set(k, titulo);
  }
  return [...out].map(([url, titulo]) => ({ url, titulo }));
}

function tituloDePagina(html) {
  const h1 = String(html).match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const t = h1 ? texto(h1[1]) : (String(html).match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
  return entidades(t).replace(/\s*[-|–]\s*Fundaci[oó]n SGAE\s*$/i, '').replace(/\s+/g, ' ').trim();
}

export async function recoger(log = console.log) {
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(LISTA, 'utf8')); } catch (e) { throw new Error(`No se puede leer ${LISTA}: ${e.message}`); }
  const excluir = cfg.excluir ? new RegExp(cfg.excluir, 'i') : null;
  // «incluir» gana a «excluir» (p. ej. «Incentivos a la Creación Musical: estrenos de obras» lleva «estreno»)
  const incluir = cfg.incluir ? new RegExp(cfg.incluir, 'i') : null;
  const lista = (cfg.paginas || []).filter((x) => x && x.id && /^https?:\/\//.test(x.url || ''));
  const conocidas = new Set(lista.map((x) => limpiaUrl(x.url)));
  let descubiertas = 0;
  for (const c of cfg.catalogos || []) {
    try {
      const html = await pedir(c, { tries: 2 });
      for (const e of enlacesConvocatorias(html, c, excluir, incluir)) {
        if (descubiertas >= MAX_DESCUBIERTAS || conocidas.has(e.url)) continue;
        conocidas.add(e.url); descubiertas++;
        lista.push({ id: idDe(e.url), titulo: '', enlace: e.titulo, url: e.url, para: ['particular'], descubierta: true });
      }
    } catch (e) { log(`Fundación SGAE: no se pudo leer el catálogo ${c} (${e.message}); solo se leen las páginas de la lista`); }
  }
  const hoy = hoyMadrid();
  let delMapa = 0;
  try {
    const r = (await descubrirEnMapa(log)) || (await descubrirEnApi(log));
    if (!r) log('Fundación SGAE: sin mapa del sitio ni API REST legibles; solo catálogo y lista');
    else {
      const cand = candidatasDeMapa(r.urls, excluir, incluir, Number(hoy.slice(0, 4)) - 1);
      for (const e of cand) {
        if (delMapa >= MAX_MAPA) break;
        const k = limpiaUrl(e.url);
        if (conocidas.has(k)) continue;
        conocidas.add(k); delMapa++;
        lista.push({ id: idDe(e.url), titulo: '', enlace: '', url: e.url, para: ['particular'], descubierta: true });
      }
      log(`Fundación SGAE: ${r.urls.length} direcciones en ${r.origen}, ${cand.length} convocatorias candidatas, ${delMapa} nuevas`);
    }
  } catch (e) { log(`Fundación SGAE: fallo al leer el mapa del sitio (${e.message}); se sigue sin él`); }
  const items = [];
  let leidas = 0;
  await enParalelo(lista, 2, async (x) => {
    let html = '';
    try { html = await pedir(x.url, { tries: 2 }); leidas++; } catch (e) { log(`Fundación SGAE: no se pudo leer ${x.url} (${e.message}); se salta`); return; }
    const pagina = texto(html);
    const titulo = x.titulo || tituloDePagina(html) || x.enlace;
    if (!titulo) { log(`Fundación SGAE: ${x.url} sin título; no se publica`); return; }
    if (excluir && x.descubierta && excluir.test(titulo) && !(incluir && incluir.test(titulo))) { log(`Fundación SGAE: ${x.id} («${titulo}») no es una convocatoria; no se publica`); return; }
    if (/plazo (de (solicitud|presentaci[oó]n) )?(cerrado|finalizado)|convocatoria cerrada/i.test(pagina)) { log(`Fundación SGAE: ${x.id} cerrada según la página`); return; }
    const { inicio, fin } = plazo(pagina, hoy);
    if (!fin) { log(`Fundación SGAE: ${x.id} («${titulo}») sin plazo de solicitud reconocible; no se publica`); return; }
    if (fin < hoy) { log(`Fundación SGAE: ${x.id} cerrada (plazo hasta ${fin}); no se publica`); return; }
    if (inicio && inicio > hoy) log(`Fundación SGAE: ${x.id} próxima (abre el ${inicio})`);
    items.push({
      id: `${x.id}-${fin.slice(0, 4)}`,
      titulo,
      organismo: 'Fundación SGAE',
      ambito: { nivel: 'estado', nombre: 'España', terr: null },
      inicio, fin,
      resumen: x.resumen || '', dirigido: x.dirigido || 'Autores y autoras (en la mayoría de convocatorias, socios de la SGAE)', cuantia: '', presupuesto: null,
      para: x.para && x.para.length ? x.para : ['particular'],
      temas: temasDe([titulo, x.resumen || ''].join(' ')),
      url: x.url,
      fuentes: [{ nombre: 'fundacionsgae.org', url: x.url }],
      _urls: x.docs || [],
      _texto: [titulo, x.resumen || '', x.dirigido || '', pagina.slice(0, 12000)].join('\n'),
    });
  });
  log(`Fundación SGAE: ${lista.length} páginas (${descubiertas} desde el catálogo, ${delMapa} desde el mapa del sitio), ${leidas} leídas, ${items.length} con plazo abierto`);
  // Web caída (tarea fichas-intermitentes, 1/1/2027): si no se ha podido leer ninguna página, la fuente falla y el
  // recolector conserva las fichas de la publicación anterior. Antes devolvía 0 registros «ok» y las ayudas vigentes
  // (p. ej. Ayudas a la Composición 2027) desaparecían hasta la pasada siguiente (43 vaivenes en diciembre); con una
  // media de unos 3 registros, la regla general de caída brusca (media de 4 o más) no lo detecta.
  if (lista.length && !leidas) throw new Error(`no se pudo leer ninguna de las ${lista.length} páginas de fundacionsgae.org`);
  return items;
}
