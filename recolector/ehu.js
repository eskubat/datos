// UPV/EHU: becas y ayudas propias para su alumnado (tarea upv-ehu-becas; criterio del responsable, 28/11/2026,
// cuestión manual-fuente-upv-ehu y docs/RESUMIR.md, «Universidades»). Solo las convocatorias propias con bases
// publicadas; nada de contratos, plazas, trámites internos ni convocatorias externas que ya llegan por otra vía.
// Son convocatorias anuales que la UPV/EHU publica en la misma página cada curso, así que la lista de páginas está en
// cache/ehu.json (la amplía la tarea del plan de mejora). El recolector lee cada página (como EskubatBot), busca el
// plazo de solicitud («hasta el 20 de septiembre de 2026», «del 12 de mayo al 9 de junio») y SOLO publica las que
// tienen un plazo claro y abierto; si no lo encuentra o ya ha cerrado, no la publica y lo deja en el registro.
// Si una página no se puede leer, se salta esa: el fallo no afecta a las demás fuentes.
import fs from 'node:fs';
import path from 'node:path';
import { pedir, texto, enParalelo, temasDe } from './comun.js';

const LISTA = path.join('cache', 'ehu.json');
const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const FECHA = '(\\d{1,2}) de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?: de (20\\d\\d))?';
const p2 = (n) => String(n).padStart(2, '0');

function hoyMadrid() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

// Año por defecto para las fechas sin año: el más citado de la página entre el año pasado y el que viene
function anioDe(t, hoy) {
  const y = Number(hoy.slice(0, 4));
  const cuenta = {};
  for (const m of t.matchAll(/\b(20\d\d)\b/g)) { const n = Number(m[1]); if (n >= y - 1 && n <= y + 1) cuenta[n] = (cuenta[n] || 0) + 1; }
  const top = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0];
  return top ? Number(top[0]) : y;
}

// Plazo de solicitud: fechas justo después de «hasta el», «al», «finaliza el»… en los 400 caracteres que siguen a «plazo»
export function plazo(t, hoy = hoyMadrid()) {
  const anio = anioDe(t, hoy);
  const aIso = (d, mes, y) => `${y || anio}-${p2(MESES[mes])}-${p2(d)}`;
  let inicio = null; let fin = null;
  for (const m of t.matchAll(/plazo/gi)) {
    const v = t.slice(m.index, m.index + 400).toLowerCase();
    const f = v.match(new RegExp(`(?:hasta el|hasta|al|finaliza(?:r[aá])? el|termina(?:r[aá])? el|concluye el)\\s+(?:d[ií]a\\s+)?${FECHA}`));
    if (!f) continue;
    const ff = aIso(f[1], f[2], f[3]);
    const i = v.match(new RegExp(`(?:desde el|del|a partir del)\\s+(?:d[ií]a\\s+)?${FECHA}`));
    if (!fin || ff > fin) { fin = ff; inicio = i ? aIso(i[1], i[2], i[3] || f[3]) : null; }
  }
  if (inicio && fin && inicio > fin) inicio = null;
  return { inicio, fin };
}

export async function recoger(log = console.log) {
  let lista = [];
  try { lista = JSON.parse(fs.readFileSync(LISTA, 'utf8')); } catch (e) { throw new Error(`No se puede leer ${LISTA}: ${e.message}`); }
  const hoy = hoyMadrid();
  const items = [];
  let leidas = 0;
  await enParalelo(lista.filter((x) => x && x.id && x.titulo && /^https?:\/\//.test(x.url || '')), 2, async (x) => {
    let pagina = '';
    try { pagina = texto(await pedir(x.url, { tries: 2 })); leidas++; } catch (e) { log(`UPV/EHU: no se pudo leer ${x.url} (${e.message}); se salta`); return; }
    if (/sin tr[aá]mite abierto|plazo (de solicitud )?(cerrado|finalizado)/i.test(pagina)) { log(`UPV/EHU: ${x.id} sin trámite abierto`); return; }
    const { inicio, fin } = plazo(pagina, hoy);
    if (!fin) { log(`UPV/EHU: ${x.id} sin plazo de solicitud reconocible; no se publica`); return; }
    if (fin < hoy) { log(`UPV/EHU: ${x.id} cerrada (plazo hasta ${fin}); no se publica`); return; }
    if (inicio && inicio > hoy) log(`UPV/EHU: ${x.id} próxima (abre el ${inicio})`);
    items.push({
      id: `${x.id}-${fin.slice(0, 4)}`,
      titulo: x.titulo,
      organismo: 'Universidad del País Vasco / Euskal Herriko Unibertsitatea (UPV/EHU)',
      ambito: { nivel: 'euskadi', nombre: 'Euskadi', terr: null },
      inicio, fin,
      resumen: x.resumen || '', dirigido: x.dirigido || '', cuantia: '', presupuesto: null,
      para: x.para && x.para.length ? x.para : ['particular'],
      temas: temasDe([x.titulo, x.resumen || ''].join(' ')),
      url: x.url,
      fuentes: [{ nombre: 'ehu.eus', url: x.url }],
      _urls: x.docs || [],
      _texto: [x.titulo, x.resumen || '', x.dirigido || '', pagina.slice(0, 12000)].join('\n'),
    });
  });
  log(`UPV/EHU: ${lista.length} convocatorias en la lista, ${leidas} páginas leídas, ${items.length} con plazo abierto`);
  return items;
}
