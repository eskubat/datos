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

function hoyMadrid() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const limpiaUrl = (u) => u.replace(/[#?].*$/, '').replace(/\/$/, '');
// Sin el año del final, para que la convocatoria de cada año tenga el mismo id base (el año se añade con el plazo)
const idDe = (u) => 'sgae-' + limpiaUrl(u).split('/').pop().toLowerCase().replace(/-?20\d\d$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// Enlaces del catálogo a convocatorias de fundacionsgae.org (ayudas, premios, incentivos, becas; sin PDF)
export function enlacesConvocatorias(html, base, excluir) {
  const out = new Map();
  for (const m of String(html || '').matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    let u;
    try { u = new URL(entidades(m[1]), base).href; } catch { continue; }
    if (!/^https:\/\/(www\.)?fundacionsgae\.org\/actividad\/[^/]+\/?$/.test(u) || /\.pdf($|\?)/i.test(u)) continue;
    if (!/ayuda|premio|incentivo|beca|convocatoria|certamen/i.test(u)) continue;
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
  return entidades(t).replace(/\s*[-|–]\s*Fundaci[oó]n SGAE\s*$/i, '').replace(/\s+/g, ' ').trim();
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
    } catch (e) { log(`Fundación SGAE: no se pudo leer el catálogo ${c} (${e.message}); solo se leen las páginas de la lista`); }
  }
  const hoy = hoyMadrid();
  const items = [];
  let leidas = 0;
  await enParalelo(lista, 2, async (x) => {
    let html = '';
    try { html = await pedir(x.url, { tries: 2 }); leidas++; } catch (e) { log(`Fundación SGAE: no se pudo leer ${x.url} (${e.message}); se salta`); return; }
    const pagina = texto(html);
    const titulo = x.titulo || tituloDePagina(html) || x.enlace;
    if (!titulo) { log(`Fundación SGAE: ${x.url} sin título; no se publica`); return; }
    if (excluir && x.descubierta && excluir.test(titulo)) { log(`Fundación SGAE: ${x.id} («${titulo}») no es una convocatoria; no se publica`); return; }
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
  log(`Fundación SGAE: ${lista.length} páginas (${descubiertas} desde el catálogo), ${leidas} leídas, ${items.length} con plazo abierto`);
  return items;
}
