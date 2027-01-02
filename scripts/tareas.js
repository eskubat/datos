// Utilidades del plan de mejoras (panel/tareas.json).
//
//   node scripts/tareas.js formato
//       Reescribe panel/tareas.json con sangría de 1 espacio y salto final (el formato fijo del archivo)
//       y rellena "noAntes" (AAAA-MM-DD) a partir del último «No hacer antes del …» de la nota.
//       scripts/panel.js lo hace solo en cada ejecución: ninguna sesión tiene que tocar la sangría.
//   node scripts/tareas.js siguiente [id-en-revisión …]
//       Dice qué tarea toca según las reglas del plan: la de Claude "en_curso" y, si no hay, la "pendiente"
//       de prioridad más baja (la primera del archivo si empatan), saltando las que tienen "noAntes"
//       posterior a hoy (hora de Madrid) y los ids que se pasen (tareas en revisión).
//   node scripts/tareas.js posponer <id> <AAAA-MM-DD | días> "<nota>"
//       Para las vigilancias revisadas sin novedad: pone "noAntes" (como pronto mañana), añade a la nota
//       « · <nota> No hacer antes del D/MM/AAAA.» y deja la tarea en "pendiente".
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ARCHIVO = 'panel/tareas.json';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dos = (n) => String(n).padStart(2, '0');

export function hoyMadrid(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

// «No hacer antes del 8/01/2027», «… del 2027-01-08», «… de agosto de 2027» → "AAAA-MM-DD" (la última de la nota)
export function fechaNoAntes(nota) {
  const re = /no hacer antes del?\s+(?:(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{4})-(\d{2})-(\d{2})|(?:(\d{1,2}) de )?([a-záéíóú]+) de (\d{4}))/gi;
  let m, r = null;
  while ((m = re.exec(String(nota || '')))) {
    if (m[3]) r = `${m[3]}-${dos(m[2])}-${dos(m[1])}`;
    else if (m[4]) r = `${m[4]}-${m[5]}-${m[6]}`;
    else { const i = MESES.indexOf(m[8].toLowerCase()); if (i >= 0) r = `${m[9]}-${dos(i + 1)}-${dos(m[7] || 1)}`; }
  }
  return r;
}

export function leerTareas(f = ARCHIVO) { return JSON.parse(fs.readFileSync(f, 'utf8')); }

// Escribe solo si cambia algo; devuelve true si ha escrito
export function guardarTareas(tareas, f = ARCHIVO) {
  const nuevo = JSON.stringify(tareas, null, 1) + '\n';
  let viejo = ''; try { viejo = fs.readFileSync(f, 'utf8'); } catch {}
  if (nuevo === viejo) return false;
  fs.writeFileSync(f, nuevo);
  return true;
}

export function formato(f = ARCHIVO) {
  const tareas = leerTareas(f);
  for (const t of tareas) {
    if (t.estado === 'hecha' || t.estado === 'bloqueada') continue;
    // También en el detalle (comprobado el 2/1/2027: fuente-prezero-sumate decía «No hacer antes de agosto de 2027» solo
    // en el detalle y se elegía como siguiente); manda la más tardía de las dos.
    const d = [fechaNoAntes(t.nota), fechaNoAntes(t.detalle)].filter(Boolean).sort().pop();
    if (d && (!t.noAntes || d > t.noAntes)) t.noAntes = d;
  }
  return guardarTareas(tareas, f);
}

export function siguiente(tareas, revision = [], hoy = hoyMadrid()) {
  const rev = new Set(revision);
  const mias = tareas.filter((t) => t.quien === 'Claude' && !rev.has(t.id));
  const enCurso = mias.find((t) => t.estado === 'en_curso');
  if (enCurso) return enCurso;
  const libres = mias.filter((t) => t.estado === 'pendiente' && !(t.noAntes && t.noAntes > hoy));
  return libres.reduce((a, t) => (!a || (t.prioridad ?? 1e9) < (a.prioridad ?? 1e9) ? t : a), null);
}

function sumaDias(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

export function posponer(tareas, id, cuando, nota, hoy = hoyMadrid()) {
  const t = tareas.find((x) => x.id === id);
  if (!t) throw new Error(`No existe la tarea ${id}`);
  let d = /^\d{4}-\d{2}-\d{2}$/.test(cuando) ? cuando : sumaDias(hoy, Math.max(1, parseInt(cuando, 10) || 1));
  if (d <= hoy) d = sumaDias(hoy, 1);
  const [a, m, dd] = d.split('-');
  t.noAntes = d;
  t.estado = 'pendiente';
  t.fecha = hoy;
  t.nota = [t.nota, `${String(nota || 'Revisada sin novedad.').trim()} No hacer antes del ${Number(dd)}/${m}/${a}.`].filter(Boolean).join(' · ');
  return t;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const [orden, ...args] = process.argv.slice(2);
  if (orden === 'formato') console.log(formato() ? `${ARCHIVO}: formato corregido` : `${ARCHIVO}: formato correcto`);
  else if (orden === 'siguiente') {
    const t = siguiente(leerTareas(), args);
    console.log(t ? `${t.id}\t${t.estado}\tprioridad ${t.prioridad}\t${t.titulo}` : 'Sin tareas en el plan');
  } else if (orden === 'posponer') {
    const [id, cuando, ...n] = args;
    const tareas = leerTareas();
    const t = posponer(tareas, id, cuando || '1', n.join(' '));
    guardarTareas(tareas);
    console.log(`${t.id}: no hacer antes del ${t.noAntes}`);
  } else {
    console.error('Uso: node scripts/tareas.js formato | siguiente [ids en revisión…] | posponer <id> <AAAA-MM-DD|días> "<nota>"');
    process.exit(1);
  }
}
