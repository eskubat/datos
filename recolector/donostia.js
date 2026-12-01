// Web del Ayuntamiento de Donostia / San Sebastián (tarea capitales-donostia): la ciudad solo entraba por la BDNS y el
// BOG. El portal (Liferay) se sirve en HTML y tiene dos sitios con ayudas:
//  1. El catálogo de trámites /es/catalogo-tramites (unos 270 trámites en tarjetas dtik-search-card, paginados con
//     ?delta=60&start=N). Cada trámite enlaza a /es/tramites/<slug>; los de ayudas empiezan por ayuda-, ayudas-,
//     subvencion-, beca-… y sus pasos posteriores acaban en -subsanacion, -justificacion… La ficha trae
//     «Cuándo solicitar dd/mm/aaaa - dd/mm/aaaa» (o «Durante todo el año») y un bloque dtik-service-status__status
//     con la clase m-ok («En plazo») o m-nok («Fuera de plazo»).
//  2. Las convocatorias anuales por área en /es/servicios/subvenciones/convocatoria-<año>/<área>, que el sitemap.xml
//     lista y que dan el plazo como «Plazo de presentación de la solicitud: dd/mm/aaaa - dd/mm/aaaa».
// Solo se publican las que están en plazo con fecha de cierre (lo «abierto todo el año» se deja en el registro, como en
// Vitoria-Gasteiz). Pocas peticiones (hasta 6 páginas del catálogo, el sitemap y la ficha de cada candidata), como
// EskubatBot, con pausa entre peticiones. Si la web falla, se devuelve lo leído: no afecta a las demás fuentes.
import { pedir, texto, entidades, iso, sleep, temasDe, paraDeTexto } from './comun.js';

const BASE = 'https://www.donostia.eus';
const LISTADO = (n) => `${BASE}/es/catalogo-tramites?delta=60&start=${n}`;
const SITEMAP = `${BASE}/sitemap.xml`;
const MAX_PAGINAS = 6;
const MAX_FICHAS = 40;
const MAX_CONVOCATORIAS = 20;
const ES_AYUDA = /(^|-)(ayudas?|subvencion|subvenciones|becas?|premios?|bonos?|laguntzak?|dirulaguntzak?)(-|$)/i;
const NO_AYUDA = /-(\d+-)?(subsanacion|justificacion|renuncia|aceptacion|abono|pago|reintegro|alegaciones?|recurso|modificacion|cambio)(-|$)/i;

function hoyMadrid() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const limpio = (s) => entidades(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const deSlug = (s) => { const t = String(s || '').replace(/-/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };

// Trámites del catálogo: [{slug, url, texto}] sin repetir
export function tramites(html) {
  const out = new Map();
  const re = /<a\b[^>]*href="(?:https?:\/\/www\.donostia\.eus)?\/es\/tramites\/([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of String(html || '').matchAll(re)) {
    const slug = m[1];
    const t = limpio(m[2]);
    const prev = out.get(slug);
    if (!prev || (!prev.texto && t)) out.set(slug, { slug, url: `${BASE}/es/tramites/${slug}`, texto: t });
  }
  return [...out.values()];
}

export const esAyuda = (slug) => ES_AYUDA.test(slug) && !NO_AYUDA.test(slug);

// Ficha de un trámite: {titulo, enPlazo, todoElAnio, inicio, fin, texto}
export function ficha(html) {
  const h = String(html || '');
  const h1 = h.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const tt = h.match(/<title>([^<]*)<\/title>/i);
  const titulo = limpio(h1 ? h1[1] : '') || limpio(tt ? tt[1] : '').replace(/\s*[-|]\s*(Donostia|Ayuntamiento|Udala).*$/i, '');
  const st = h.match(/dtik-service-status__status\s+(m-ok|m-nok)/i);
  const t = texto(h);
  const cuando = t.match(/Cu[aá]ndo solicitar\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*-\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
  const todoElAnio = !cuando && /Cu[aá]ndo solicitar\s*:?\s*Durante todo el a[ñn]o/i.test(t);
  let enPlazo = st ? st[1].toLowerCase() === 'm-ok' : null;
  if (enPlazo === null) enPlazo = /Estado del tr[aá]mite\s*En plazo/i.test(t) ? true : /fuera de plazo/i.test(t) ? false : null;
  return { titulo, enPlazo, todoElAnio, inicio: cuando ? iso(cuando[1]) : null, fin: cuando ? iso(cuando[2]) : null, texto: t };
}

// Plazo de una página de convocatoria anual: {inicio, fin}
export function plazoConvocatoria(t) {
  const m = String(t || '').match(/Plazo de presentaci[oó]n de (?:la )?solicitud(?:es)?\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*-\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
  return m ? { inicio: iso(m[1]), fin: iso(m[2]) } : null;
}

// URLs de convocatorias anuales (/es/servicios/subvenciones/convocatoria-<año>/<área>) del año en curso o el siguiente
export function urlsConvocatoria(xml, anio) {
  const out = new Set();
  for (const m of String(xml || '').matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
    const u = entidades(m[1]);
    const r = u.match(/\/es\/servicios\/subvenciones\/convocatoria-(\d{4})\/[a-z0-9-]+\/?$/i);
    if (r && (Number(r[1]) === anio || Number(r[1]) === anio + 1)) out.add(u);
  }
  return [...out];
}

function item({ id, titulo, url, inicio, fin, pagina, fuente }) {
  const base = [titulo, pagina.slice(0, 4000)].join(' ');
  return {
    id,
    titulo,
    organismo: 'Ayuntamiento de Donostia / San Sebastián',
    ambito: { nivel: 'municipio', nombre: 'Donostia / San Sebastián', terr: 'Gipuzkoa' },
    inicio, fin,
    resumen: '', dirigido: '', cuantia: '', presupuesto: null,
    para: paraDeTexto(base),
    temas: temasDe(base),
    url,
    fuentes: [{ nombre: fuente, url }],
    _texto: [titulo, pagina.slice(0, 12000)].join('\n'),
  };
}

export async function recoger(log = console.log) {
  const hoy = hoyMadrid();
  const items = [];
  // 1. Catálogo de trámites
  const vistos = new Map();
  let paginas = 0;
  for (let n = 1; n <= MAX_PAGINAS; n++) {
    let html = '';
    try { html = await pedir(LISTADO(n), { tries: 2, timeout: 60000 }); paginas++; } catch (e) { log(`Donostia: no se pudo leer la página ${n} del catálogo (${e.message})`); break; }
    let nuevos = 0;
    for (const t of tramites(html)) if (!vistos.has(t.slug)) { vistos.set(t.slug, t); nuevos++; }
    if (!nuevos) break;
    await sleep(1500);
  }
  const candidatos = [...vistos.values()].filter((t) => esAyuda(t.slug));
  if (candidatos.length > MAX_FICHAS) log(`Donostia: ${candidatos.length} trámites de ayudas; se leen solo los ${MAX_FICHAS} primeros`);
  const permanentes = [];
  let fuera = 0, erroresFicha = 0;
  for (const c of candidatos.slice(0, MAX_FICHAS)) {
    let f;
    try { f = ficha(await pedir(c.url, { tries: 2, timeout: 60000 })); } catch (e) { erroresFicha++; log(`Donostia: no se pudo leer ${c.url} (${e.message})`); await sleep(1000); continue; }
    const titulo = f.titulo || c.texto || deSlug(c.slug);
    if (f.todoElAnio) permanentes.push(titulo);
    else if (f.enPlazo && f.fin && f.fin >= hoy) items.push(item({ id: `dss-${c.slug.slice(-70)}`, titulo, url: c.url, inicio: f.inicio, fin: f.fin, pagina: f.texto, fuente: 'Catálogo de trámites de donostia.eus' }));
    else fuera++;
    await sleep(1000);
  }
  if (permanentes.length) log(`Donostia: abiertos todo el año (no se publican): ${permanentes.slice(0, 20).join(' · ')}`);
  log(`Donostia: ${paginas} páginas del catálogo, ${vistos.size} trámites, ${candidatos.length} de ayudas, ${items.length} en plazo, ${fuera} fuera de plazo, ${erroresFicha} errores de ficha`);
  // 2. Convocatorias anuales por área (sitemap)
  let convs = [];
  try {
    let xml = await pedir(SITEMAP, { tries: 2, timeout: 60000 });
    // Si es un índice de sitemaps, se lee solo el de las páginas en castellano (o el primero)
    if (/<sitemapindex/i.test(xml)) {
      const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => entidades(m[1]));
      const hijo = locs.find((u) => /[/_-]es([/_.-]|$)/i.test(u)) || locs[0];
      xml = hijo ? await pedir(hijo, { tries: 2, timeout: 60000 }) : '';
    }
    convs = urlsConvocatoria(xml, Number(hoy.slice(0, 4))).slice(0, MAX_CONVOCATORIAS);
  } catch (e) { log(`Donostia: no se pudo leer el sitemap (${e.message})`); }
  let nConv = 0;
  for (const u of convs) {
    await sleep(1000);
    let html = '';
    try { html = await pedir(u, { tries: 2, timeout: 60000 }); } catch (e) { log(`Donostia: no se pudo leer ${u} (${e.message})`); continue; }
    const t = texto(html);
    const p = plazoConvocatoria(t);
    if (!p || !p.fin || p.fin < hoy || (p.inicio && p.inicio > hoy)) continue;
    const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
    const area = u.replace(/\/$/, '').split('/').pop();
    const anio = (u.match(/convocatoria-(\d{4})/) || [])[1];
    const titulo = limpio(h1 ? h1[1] : '') || `Subvenciones ${anio} del Ayuntamiento de Donostia: ${deSlug(area).toLowerCase()}`;
    items.push(item({ id: `dss-conv-${anio}-${area}`.slice(0, 80), titulo, url: u, inicio: p.inicio, fin: p.fin, pagina: t, fuente: 'Convocatorias de subvenciones de donostia.eus' }));
    nConv++;
  }
  log(`Donostia: ${convs.length} páginas de convocatorias anuales en el sitemap, ${nConv} con plazo abierto`);
  if (!paginas && !convs.length) throw new Error('No se pudo leer el catálogo de trámites ni el sitemap de donostia.eus');
  return items;
}
