// Mondragon Unibertsitatea: becas y ayudas propias para su alumnado (tarea fuente-mondragon). Mismo método que la
// UPV/EHU y Deusto (recolector/ehu.js, recolector/deusto.js; criterio «Universidades» de docs/RESUMIR.md): solo las
// becas propias para su alumnado; nada de contratos ni convocatorias externas que ya llegan por otra vía (becas del
// Gobierno Vasco o del Ministerio). Es una universidad privada (cooperativa): su organismo (`mondragon` en
// recolector/organismos.js) va marcado como privado, igual que Deusto y las fundaciones.
// La lista de cache/mondragon.json tiene las páginas conocidas («paginas») y la página del catálogo («catalogos»): el
// recolector lee el catálogo (como EskubatBot), añade las páginas de becas de mondragon.edu que enlaza (máx. 15, sin las
// que encajan con «excluir»), lee cada una, busca el plazo de solicitud y SOLO publica las que tienen un plazo claro y
// abierto. Si una página no se puede leer, se salta: no afecta a las demás.
import fs from 'node:fs';
import path from 'node:path';
import { pedir, texto, entidades, enParalelo, temasDe } from './comun.js';
import { plazo } from './ehu.js';

const LISTA = path.join('cache', 'mondragon.json');
const MAX_DESCUBIERTAS = 15;

function hoyMadrid() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const limpiaUrl = (u) => u.replace(/[#?].*$/, '').replace(/\/$/, '');
// Plazo con fecha en cifras («Plazo límite entrega documentación … 25.09.2026», tabla de las ayudas de FP de MGEP), que
// plazo() de ehu.js no reconoce porque solo lee fechas con el mes en letra. Se toma la fecha más tardía del tramo.
export function plazoNumerico(t) {
  let fin = null;
  for (const m of String(t || '').matchAll(/plazo\s+l[ií]mite|fecha\s+l[ií]mite/gi)) {
    const v = t.slice(m.index, m.index + 600);
    for (const f of v.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b/g)) {
      const d = +f[1]; const mes = +f[2];
      if (d < 1 || d > 31 || mes < 1 || mes > 12) continue;
      const iso = `${f[3]}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (!fin || iso > fin) fin = iso;
    }
  }
  return fin;
}

const idDe = (u) => 'mondragon-' + limpiaUrl(u).split('/').pop().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// Enlaces del catálogo a páginas de becas o ayudas de mondragon.edu (solo en castellano, sin PDF)
export function enlacesBecas(html, base, excluir) {
  const out = new Map();
  for (const m of String(html || '').matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    let u;
    try { u = new URL(entidades(m[1]), base).href; } catch { continue; }
    if (!/^https:\/\/([a-z]+\.)?mondragon\.edu\/es\//.test(u) || /\.pdf($|\?)/i.test(u)) continue;
    if (!/beca|ayuda|bekabide|matricula-honor|accesibilidad/i.test(u)) continue;
    const titulo = texto(m[2]).replace(/\s+/g, ' ').trim();
    if (excluir && (excluir.test(titulo) || excluir.test(u))) continue;
    const k = limpiaUrl(u);
    if (k === limpiaUrl(base) || /precios-becas-ayudas\/?$|\/becas-ayudas\/?$/.test(k)) continue;
    if (!out.has(k)) out.set(k, titulo);
  }
  return [...out].map(([url, titulo]) => ({ url, titulo }));
}

function tituloDePagina(html) {
  const h1 = String(html).match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const t = h1 ? texto(h1[1]) : (String(html).match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
  return entidades(t).replace(/\s*[-|]\s*Mondragon Unibertsitatea\s*$/i, '').replace(/\s+/g, ' ').trim();
}

export async function recoger(log = console.log) {
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(LISTA, 'utf8')); } catch (e) { throw new Error(`No se puede leer ${LISTA}: ${e.message}`); }
  const excluir = cfg.excluir ? new RegExp(cfg.excluir, 'i') : null;
  const lista = (cfg.paginas || []).filter((x) => x && x.id && x.titulo && /^https?:\/\//.test(x.url || ''));
  const conocidas = new Set(lista.map((x) => limpiaUrl(x.url)));
  const ids = new Set(lista.map((x) => x.id));
  // Ids únicos: varias páginas acaban igual (…/ingenieria-tecnologia/ayudas-becas, …/innovacion-educacion/ayudas-becas)
  const idUnico = (u) => {
    let id = idDe(u);
    if (ids.has(id)) {
      const seg = limpiaUrl(u).split('/').slice(-2, -1)[0] || '';
      id = (id + '-' + seg.toLowerCase().replace(/[^a-z0-9]+/g, '-')).replace(/-+$/, '').slice(0, 80);
    }
    for (let n = 2; ids.has(id); n++) id = `${id.replace(/-\d+$/, '')}-${n}`;
    ids.add(id);
    return id;
  };
  // 1) Catálogo: páginas de becas que enlaza y aún no están en la lista
  let descubiertas = 0;
  for (const c of cfg.catalogos || []) {
    try {
      const html = await pedir(c, { tries: 2 });
      for (const e of enlacesBecas(html, c, excluir)) {
        if (descubiertas >= MAX_DESCUBIERTAS || conocidas.has(e.url)) continue;
        conocidas.add(e.url); descubiertas++;
        lista.push({ id: idUnico(e.url), titulo: '', enlace: e.titulo, url: e.url, para: ['particular'], descubierta: true });
      }
    } catch (e) { log(`Mondragon: no se pudo leer el catálogo ${c} (${e.message}); solo se leen las páginas de la lista`); }
  }
  const hoy = hoyMadrid();
  const items = [];
  let leidas = 0;
  await enParalelo(lista, 2, async (x) => {
    let html = '';
    try { html = await pedir(x.url, { tries: 2 }); leidas++; } catch (e) { log(`Mondragon: no se pudo leer ${x.url} (${e.message}); se salta`); return; }
    const pagina = texto(html);
    const titulo = x.titulo || tituloDePagina(html) || x.enlace;
    if (!titulo) { log(`Mondragon: ${x.url} sin título; no se publica`); return; }
    if (excluir && x.descubierta && excluir.test(titulo)) { log(`Mondragon: ${x.id} («${titulo}») es una convocatoria externa; no se publica`); return; }
    if (/plazo (de solicitud )?(cerrado|finalizado)|convocatoria cerrada/i.test(pagina)) { log(`Mondragon: ${x.id} cerrada según la página`); return; }
    const p = plazo(pagina, hoy);
    const inicio = p.inicio;
    const fin = p.fin || plazoNumerico(pagina);
    if (!fin) { log(`Mondragon: ${x.id} («${titulo}») sin plazo de solicitud reconocible; no se publica`); return; }
    if (fin < hoy) { log(`Mondragon: ${x.id} cerrada (plazo hasta ${fin}); no se publica`); return; }
    if (inicio && inicio > hoy) log(`Mondragon: ${x.id} próxima (abre el ${inicio})`);
    items.push({
      id: `${x.id}-${fin.slice(0, 4)}`,
      titulo,
      organismo: 'Mondragon Unibertsitatea',
      ambito: { nivel: 'euskadi', nombre: 'Euskadi', terr: null },
      inicio, fin,
      resumen: x.resumen || '', dirigido: x.dirigido || 'Estudiantes de Mondragon Unibertsitatea', cuantia: '', presupuesto: null,
      para: x.para && x.para.length ? x.para : ['particular'],
      temas: temasDe([titulo, x.resumen || ''].join(' ')),
      url: x.url,
      fuentes: [{ nombre: 'mondragon.edu', url: x.url }],
      _urls: x.docs || [],
      _texto: [titulo, x.resumen || '', x.dirigido || '', pagina.slice(0, 12000)].join('\n'),
    });
  });
  log(`Mondragon: ${lista.length} páginas (${descubiertas} desde el catálogo), ${leidas} leídas, ${items.length} con plazo abierto`);
  return items;
}
