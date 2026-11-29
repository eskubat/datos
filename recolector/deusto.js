// Universidad de Deusto: becas y ayudas propias para su alumnado (tarea fuente-deusto). Mismo método que la UPV/EHU
// (recolector/ehu.js; criterio «Universidades» de docs/RESUMIR.md): solo las becas propias para su alumnado con bases
// publicadas; nada de contratos, plazas ni convocatorias externas que ya llegan por otra vía (predoctorales del Gobierno
// Vasco, FPU…). Deusto es una universidad privada, así que su organismo (`deusto` en recolector/organismos.js) va
// marcado como privado, igual que las fundaciones.
// Son convocatorias anuales que Deusto publica en la misma página cada curso: la lista está en cache/deusto.json (la
// amplía la tarea del plan de mejora). El recolector lee cada página (como EskubatBot), busca el plazo de solicitud y
// SOLO publica las que tienen un plazo claro y abierto. Si una página no se puede leer, se salta: no afecta a las demás.
import fs from 'node:fs';
import path from 'node:path';
import { pedir, texto, enParalelo, temasDe } from './comun.js';
import { plazo as plazoEs } from './ehu.js';

const LISTA = path.join('cache', 'deusto.json');
const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const p2 = (n) => String(n).padStart(2, '0');

function hoyMadrid() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

// Algunas páginas de deusto.es están en inglés: «deadline: 30 November 2026», «until November 30, 2026»
function plazoEn(t) {
  let fin = null;
  for (const m of t.matchAll(/deadline|application period|applications?/gi)) {
    const v = t.slice(m.index, m.index + 300).toLowerCase();
    const a = v.match(/(?:until|to|by|deadline:?|ends on)\s+(\d{1,2})(?:st|nd|rd|th)? (january|february|march|april|may|june|july|august|september|october|november|december),? (20\d\d)/);
    const b = v.match(/(?:until|to|by|deadline:?|ends on)\s+(january|february|march|april|may|june|july|august|september|october|november|december) (\d{1,2})(?:st|nd|rd|th)?,? (20\d\d)/);
    const f = a ? `${a[3]}-${p2(MONTHS[a[2]])}-${p2(a[1])}` : b ? `${b[3]}-${p2(MONTHS[b[1]])}-${p2(b[2])}` : null;
    if (f && (!fin || f > fin)) fin = f;
  }
  return { inicio: null, fin };
}

export async function recoger(log = console.log) {
  let lista = [];
  try { lista = JSON.parse(fs.readFileSync(LISTA, 'utf8')); } catch (e) { throw new Error(`No se puede leer ${LISTA}: ${e.message}`); }
  const hoy = hoyMadrid();
  const items = [];
  let leidas = 0;
  await enParalelo(lista.filter((x) => x && x.id && x.titulo && /^https?:\/\//.test(x.url || '')), 2, async (x) => {
    let pagina = '';
    try { pagina = texto(await pedir(x.url, { tries: 2 })); leidas++; } catch (e) { log(`Deusto: no se pudo leer ${x.url} (${e.message}); se salta`); return; }
    if (/plazo (de solicitud )?(cerrado|finalizado)|convocatoria cerrada|application period (is )?closed/i.test(pagina)) { log(`Deusto: ${x.id} cerrada según la página`); return; }
    let { inicio, fin } = plazoEs(pagina, hoy);
    if (!fin) ({ inicio, fin } = plazoEn(pagina));
    if (!fin) { log(`Deusto: ${x.id} sin plazo de solicitud reconocible; no se publica`); return; }
    if (fin < hoy) { log(`Deusto: ${x.id} cerrada (plazo hasta ${fin}); no se publica`); return; }
    if (inicio && inicio > hoy) log(`Deusto: ${x.id} próxima (abre el ${inicio})`);
    items.push({
      id: `${x.id}-${fin.slice(0, 4)}`,
      titulo: x.titulo,
      organismo: 'Universidad de Deusto',
      ambito: { nivel: 'euskadi', nombre: 'Euskadi', terr: null },
      inicio, fin,
      resumen: x.resumen || '', dirigido: x.dirigido || '', cuantia: '', presupuesto: null,
      para: x.para && x.para.length ? x.para : ['particular'],
      temas: temasDe([x.titulo, x.resumen || ''].join(' ')),
      url: x.url,
      fuentes: [{ nombre: 'deusto.es', url: x.url }],
      _urls: x.docs || [],
      _texto: [x.titulo, x.resumen || '', x.dirigido || '', pagina.slice(0, 12000)].join('\n'),
    });
  });
  log(`Deusto: ${lista.length} convocatorias en la lista, ${leidas} páginas leídas, ${items.length} con plazo abierto`);
  return items;
}
