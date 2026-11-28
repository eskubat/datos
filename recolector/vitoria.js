// Sede electrónica del Ayuntamiento de Vitoria-Gasteiz (tarea capitales): las tres capitales solo entraban por la
// BDNS y los boletines. El buscador de trámites de la sede (Liferay, portal/es/tramites) se sirve en HTML con unos
// 250 trámites paginados (delta = elementos por página, start = número de página). Cada trámite enlaza a sus pasos
// (/portal/es/w/solicitud-…, /portal/es/w/justificacion-…) y el estado de cada paso va como texto: «Cerrado»,
// «Abierto todo el año» o «Abierto desde: dd/mm/aaaa - Hasta: dd/mm/aaaa».
// Solo se publican los pasos de SOLICITUD de ayudas, subvenciones, becas o premios con plazo abierto y fecha de cierre
// (los «abiertos todo el año» suelen ser trámites permanentes, no convocatorias, y se dejan en el registro).
// Pocas peticiones (hasta 6 páginas del buscador y la ficha de cada ayuda abierta), como EskubatBot, con pausa entre
// peticiones. Si la sede falla, se devuelve lo leído hasta entonces: no afecta a las demás fuentes.
import { pedir, texto, entidades, iso, sleep, temasDe, paraDeTexto } from './comun.js';

const BASE = 'https://sedeelectronica.vitoria-gasteiz.org';
const LISTADO = (n) => `${BASE}/portal/es/tramites?delta=60&start=${n}`;
const MAX_PAGINAS = 6;
const ES_AYUDA = /\b(ayudas?|subvenci[oó]n|subvenciones|becas?|premios?|bonos?)\b/i;
const NO_AYUDA = /justificaci[oó]n|renuncia|reintegro|pago|liquidaci[oó]n|alegaci|recurso|modificaci[oó]n|subsanaci/i;

function hoyMadrid() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const limpio = (s) => entidades(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

// Enlaces a trámites (/portal/es/w/…) en orden, con el texto que hay entre cada enlace y el siguiente
export function enlaces(html) {
  const out = [];
  const re = /<a\b[^>]*href="([^"]*\/portal\/es\/w\/[^"#?]+)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  const ms = [...String(html || '').matchAll(re)];
  ms.forEach((m, i) => {
    const fin = i + 1 < ms.length ? ms[i + 1].index : Math.min(html.length, m.index + 3000);
    const url = m[1].startsWith('http') ? m[1] : BASE + m[1];
    out.push({ url, texto: limpio(m[2]), despues: limpio(html.slice(m.index + m[0].length, fin)).slice(0, 400) });
  });
  return out;
}

// Estado de un paso: {abierto, todoElAnio, inicio, fin}
export function estado(t) {
  const s = String(t || '');
  const r = s.match(/Abierto\s+desde:?\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*-?\s*Hasta:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
  if (r) return { abierto: true, todoElAnio: false, inicio: iso(r[1]), fin: iso(r[2]) };
  if (/Abierto todo el a[ñn]o/i.test(s)) return { abierto: true, todoElAnio: true, inicio: null, fin: null };
  if (/\bCerrado\b/i.test(s)) return { abierto: false };
  const p = s.match(/Pr[oó]ximamente|Abrir[aá] el:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
  if (p) return { abierto: false, proxima: true, inicio: iso(p[1]) };
  return null;
}

// Pasos de solicitud con su trámite padre (el último enlace que no es un paso)
export function pasos(html) {
  const res = [];
  let padre = null;
  for (const e of enlaces(html)) {
    const slug = e.url.split('/w/')[1] || '';
    // Los pasos llevan un número al final del enlace (…-2510164) o un rótulo corto («Solicitud», «Justificación»)
    const esPaso = /^(solicitud|justificacion|renuncia|aceptacion|alegaciones|reintegro|pago)-.*-\d{5,}$/.test(slug) || (/^(Solicitud|Justificación|Renuncia)\b/.test(e.texto) && e.texto.length < 20);
    if (!esPaso) { if (e.texto) padre = e; continue; }
    if (!/^solicitud-/.test(slug) && !/^Solicitud\b/i.test(e.texto)) continue;
    const est = estado(e.despues);
    res.push({ url: e.url, texto: e.texto, padre: padre ? padre.texto : '', padreUrl: padre ? padre.url : '', estado: est });
  }
  return res;
}

export async function recoger(log = console.log) {
  const hoy = hoyMadrid();
  const vistos = new Map();
  let paginas = 0;
  for (let n = 1; n <= MAX_PAGINAS; n++) {
    let html = '';
    try { html = await pedir(LISTADO(n), { tries: 2 }); paginas++; } catch (e) { log(`Vitoria-Gasteiz: no se pudo leer la página ${n} del buscador (${e.message})`); break; }
    const ps = pasos(html);
    let nuevos = 0;
    for (const p of ps) if (!vistos.has(p.url)) { vistos.set(p.url, p); nuevos++; }
    if (!nuevos) break;
    await sleep(1500);
  }
  const todos = [...vistos.values()];
  const titulo = (p) => (p.padre && p.padre.length > 15 ? p.padre : p.texto.replace(/^Solicitud( de)?\s*/i, '')).replace(/\s+/g, ' ').trim();
  const candidatos = todos.filter((p) => ES_AYUDA.test(`${p.padre} ${p.texto}`) && !NO_AYUDA.test(p.texto) && !/concurso de carteles/i.test(`${p.padre} ${p.texto}`) && !/^Solicitud de (licencia|autorizaci)/i.test(p.texto));
  const abiertos = candidatos.filter((p) => p.estado && p.estado.abierto && !p.estado.todoElAnio && p.estado.fin && p.estado.fin >= hoy);
  const permanentes = candidatos.filter((p) => p.estado && p.estado.todoElAnio).map((p) => titulo(p));
  if (permanentes.length) log(`Vitoria-Gasteiz: abiertos todo el año (no se publican): ${permanentes.slice(0, 20).join(' · ')}`);
  const items = [];
  for (const p of abiertos) {
    let pagina = '';
    try { pagina = texto(await pedir(p.url, { tries: 2 })); } catch (e) { log(`Vitoria-Gasteiz: no se pudo leer ${p.url} (${e.message})`); }
    const t = titulo(p);
    const slug = (p.url.split('/w/')[1] || '').replace(/[^a-z0-9-]/gi, '').slice(-70);
    items.push({
      id: `vg-${slug}`,
      titulo: t,
      organismo: 'Ayuntamiento de Vitoria-Gasteiz',
      ambito: { nivel: 'municipio', nombre: 'Vitoria-Gasteiz', terr: 'Araba/Álava' },
      inicio: p.estado.inicio, fin: p.estado.fin,
      resumen: '', dirigido: '', cuantia: '', presupuesto: null,
      para: paraDeTexto([t, pagina.slice(0, 4000)].join(' ')),
      temas: temasDe([t, pagina.slice(0, 4000)].join(' ')),
      url: p.url,
      fuentes: [{ nombre: 'Sede electrónica de Vitoria-Gasteiz', url: p.url }],
      _urls: p.padreUrl ? [p.padreUrl] : [],
      _texto: [t, p.texto, pagina.slice(0, 12000)].join('\n'),
    });
    await sleep(1000);
  }
  log(`Vitoria-Gasteiz: ${paginas} páginas del buscador, ${todos.length} pasos de solicitud, ${candidatos.length} de ayudas, ${items.length} con plazo abierto`);
  if (!paginas) throw new Error('No se pudo leer el buscador de trámites de la sede');
  return items;
}
