// Catálogo de ayudas de Oarsoaldea (tarea oarsoaldea-catalogo): dirulaguntzak.oarsoaldea.eus publica en una sola página
// (/es/laguntzak/taula/aurten, ~250 filas repetidas por sector) las ayudas en vigor para empresas y comercios de la
// comarca. La mayoría son de SPRI, Gobierno Vasco, DFG, Lanbide, ICO, ENISA o Elkargi, que ya llegan por otras fuentes
// o son préstamos; aquí solo se recogen las filas «AYUNTAMIENTO / COMARCA: <convocante>» (Oarsoaldea y los ayuntamientos
// de Errenteria, Lezo, Oiartzun y Pasaia), que no siempre llegan por la BDNS. Cada fila trae el título, el convocante,
// la fecha de cierre (AAAA-MM-DD) y el enlace a la ficha /es/node/<n>, que se lee para el texto (máx. MAX_FICHAS).
// Se descartan préstamos, avales y las ayudas con el plazo cerrado. Pocas peticiones, como EskubatBot, con pausa entre
// peticiones. Si la web falla, se devuelve lo leído: no afecta a las demás fuentes.
// Estructura vista en el sondeo de GitHub Actions del 1/12/2026 (run 46706154711); la primera prueba real es el
// recolector diario.
import { pedir, texto, entidades, sleep, temasDe, paraDeTexto } from './comun.js';

const BASE = 'https://dirulaguntzak.oarsoaldea.eus';
const TABLA = `${BASE}/es/laguntzak/taula/aurten`;
const MAX_FICHAS = 20;
const ETIQUETA = /^(AYUNTAMIENTO\s*\/\s*COMARCA|UDALA\s*\/\s*ESKUALDEA)\s*:?$/i;
const NO_AYUDA = /pr[eé]stamo|\baval(es)?\b|financiaci[oó]n|leasing|garant[ií]a/i;
const MUNIS = { errenteria: 'Errenteria', lezo: 'Lezo', oiartzun: 'Oiartzun', pasaia: 'Pasaia' };

function hoyMadrid() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const limpio = (s) => entidades(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

// Filas de la tabla con convocante municipal o comarcal: [{titulo, convocante, fin, node, url}] sin repetir (por node o título)
export function filas(html) {
  const out = new Map();
  const trs = String(html || '').split(/<tr\b/i).slice(1);
  for (const raw of trs) {
    const tr = raw.split(/<\/tr>/i)[0];
    const trozos = tr.split(/<[^>]+>/).map((t) => limpio(t)).filter(Boolean);
    const i = trozos.findIndex((t) => ETIQUETA.test(t));
    if (i < 1) continue;
    const titulo = trozos[i - 1].replace(/\s*\*\s*$/, '').trim();
    const convocante = trozos[i + 1] || '';
    const fecha = trozos.slice(i + 2).map((t) => (t.match(/\b(\d{4}-\d{2}-\d{2})\b/) || [])[1]).find(Boolean) || null;
    // Enlace a la ficha: el último /es/node/<n> antes de la etiqueta o, si no hay, el primero después
    const pos = tr.search(/AYUNTAMIENTO\s*\/\s*COMARCA|UDALA\s*\/\s*ESKUALDEA/i);
    const antes = [...tr.slice(0, pos).matchAll(/href="(?:https?:\/\/dirulaguntzak\.oarsoaldea\.eus)?\/(?:es|eu)\/node\/(\d+)"/gi)].map((m) => m[1]);
    const despues = (tr.slice(pos).match(/href="(?:https?:\/\/dirulaguntzak\.oarsoaldea\.eus)?\/(?:es|eu)\/node\/(\d+)"/i) || [])[1];
    const node = antes.length ? antes[antes.length - 1] : despues || null;
    if (!titulo || !convocante) continue;
    const clave = node || titulo.toLowerCase();
    if (!out.has(clave)) out.set(clave, { titulo, convocante, fin: fecha, node, url: node ? `${BASE}/es/node/${node}` : TABLA });
  }
  return [...out.values()];
}

// «PYME DIGITAL (Aceleración …)» → «Pyme digital (aceleración …)»: la tabla escribe en mayúsculas las palabras clave.
// Se mantienen las siglas y nombres de programa (ABIATU, BERRABIATU…) y los topónimos van con mayúscula inicial.
const SIGLAS = new Set(['ABIATU', 'BERRABIATU', 'EUS', 'TIC', 'ETE', 'I+D']);
const LUGARES = new Set(['LEZO', 'PASAIA', 'OIARTZUN', 'ERRENTERIA', 'OARSOALDEA', 'ELIZALDE', 'ALTZIBAR']);
export function tituloLegible(t) {
  const s = String(t || '').replace(/\s*\*[^*]*$/, '').trim();
  if ((s.match(/\b[A-ZÁÉÍÓÚÜÑ]{3,}\b/g) || []).length < 2) return s;
  const r = s.replace(/[A-ZÁÉÍÓÚÜÑ]{2,}/g, (w) => (SIGLAS.has(w) ? w : LUGARES.has(w) ? w.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase()));
  return r.charAt(0).toUpperCase() + r.slice(1);
}

function ambitoDe(convocante) {
  const m = MUNIS[String(convocante).toLowerCase().trim()];
  if (m) return { organismo: `Ayuntamiento de ${m}`, ambito: { nivel: 'municipio', nombre: m, terr: 'Gipuzkoa' } };
  // Oarsoaldea (agencia de desarrollo comarcal de Errenteria, Lezo, Oiartzun y Pasaia): la app aún no tiene ámbito
  // comarcal, así que va como Gipuzkoa con la comarca y sus municipios anotados (tarea ambito-comarcal del plan).
  return {
    organismo: 'Oarsoaldea, Agencia de Desarrollo Comarcal',
    ambito: { nivel: 'territorio', nombre: 'Gipuzkoa', terr: 'Gipuzkoa', comarca: 'Oarsoaldea', municipios: Object.values(MUNIS) },
  };
}

export async function recoger(log = console.log) {
  const hoy = hoyMadrid();
  let html = '';
  try { html = await pedir(TABLA, { tries: 2, timeout: 60000 }); } catch (e) { log(`Oarsoaldea: no se pudo leer la tabla (${e.message})`); return []; }
  const todas = filas(html);
  const validas = todas.filter((f) => !NO_AYUDA.test(f.titulo) && f.fin && f.fin >= hoy);
  log(`Oarsoaldea: ${todas.length} filas municipales o comarcales, ${validas.length} abiertas (sin préstamos)${todas.length ? ' · ' + todas.map((f) => `${f.convocante}: ${f.titulo.slice(0, 50)} (${f.fin || 'sin fecha'})`).join(' | ') : ''}`);
  const items = [];
  let errores = 0;
  for (const f of validas.slice(0, MAX_FICHAS)) {
    let pagina = '';
    if (f.node) {
      try { pagina = texto(await pedir(f.url, { tries: 2, timeout: 60000 })); } catch (e) { errores++; log(`Oarsoaldea: no se pudo leer ${f.url} (${e.message}); se publica con los datos de la tabla`); }
      await sleep(1000);
    }
    const { organismo, ambito } = ambitoDe(f.convocante);
    const titulo = tituloLegible(f.titulo);
    const base = [titulo, pagina.slice(0, 4000)].join(' ');
    items.push({
      id: `oarso-${f.node || titulo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`,
      titulo,
      organismo,
      ambito,
      inicio: null, fin: f.fin,
      resumen: '', dirigido: '', cuantia: '', presupuesto: null,
      // Las fichas citan al ayuntamiento como convocante: no son ayudas para entidades públicas
      para: (() => { const p = paraDeTexto(base).filter((x) => x !== 'ayuntamiento'); return p.length ? p : ['empresa', 'autonomo']; })(),
      temas: temasDe(base),
      url: f.url,
      fuentes: [{ nombre: 'dirulaguntzak.oarsoaldea.eus', url: f.url }],
      _texto: [f.titulo, pagina.slice(0, 12000)].join('\n'),
    });
  }
  log(`Oarsoaldea: ${items.length} ayudas${errores ? `, ${errores} fichas sin leer` : ''}`);
  return items;
}
