// Convocatorias europeas abiertas y próximas: Funding & Tenders Portal (Comisión Europea), búsqueda pública SEDIA.
// No se publican todas en la app (son cientos y muy técnicas): sirven para cotejar las noticias de ayudas europeas
// y para que la tarea programada añada las que correspondan. Se guardan en cache/europa.json.
import fs from 'node:fs';
import path from 'node:path';
import { pedir, texto as htmlATexto, sleep } from './comun.js';

const API = 'https://api.tech.ec.europa.eu/search-api/prod/rest/search?apiKey=SEDIA';
const ESTADOS = { 31094501: 'proxima', 31094502: 'abierta' };
const uno = (v) => (Array.isArray(v) ? v[0] : v) || '';
const dia = (v) => String(uno(v)).slice(0, 10) || null;

// Descarga ligera (tarea europa-descarga-ligera): el listado de todas las convocatorias abiertas y próximas se pide
// solo con los campos de cabecera (displayFields); el texto completo (descripción, condiciones, presupuesto, campos de
// las convocatorias en cascada) se pide después solo para las que lo usan (directas, añadidas a mano y en cascada) y
// que no lo tengan ya guardado en cache/europa.json de los últimos TEXTO_DIAS días con la misma fecha de cierre.
// Si la API rechaza displayFields, se vuelve a la descarga completa de siempre (el texto sale ya del listado).
const CAMPOS = ['type', 'identifier', 'reference', 'title', 'callTitle', 'typesOfAction', 'startDate', 'deadlineDate', 'status'];
const TEXTO_DIAS = 7;
let sinCampos = false;
let bytes = 0;
const consulta = (must) => ({ bool: { must } });
async function pagina(query, n, ligera, texto = '***') {
  const fd = new FormData();
  fd.append('query', new Blob([JSON.stringify(query)], { type: 'application/json' }));
  fd.append('languages', new Blob(['["en"]'], { type: 'application/json' }));
  const campos = ligera && !sinCampos;
  if (campos) fd.append('displayFields', new Blob([JSON.stringify(CAMPOS)], { type: 'application/json' }));
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 60000);
  try {
    const r = await fetch(`${API}&text=${encodeURIComponent(texto)}&pageSize=100&pageNumber=${n}`, { method: 'POST', body: fd, signal: ctrl.signal });
    if (!r.ok) {
      if (campos && r.status >= 400 && r.status < 500) { sinCampos = true; clearTimeout(t); return pagina(query, n, ligera, texto); }
      throw new Error('HTTP ' + r.status);
    }
    const cuerpo = await r.text();
    bytes += cuerpo.length;
    return JSON.parse(cuerpo);
  } finally { clearTimeout(t); }
}
// ¿Trae la respuesta el texto completo? (si la API no filtró los campos)
// La API filtra los campos pero añade siempre algunos propios (REFERENCE en mayúsculas, esST_URL, es_SortDate…): esos no
// cuentan como texto completo (comprobación del 2/1/2027: por REFERENCE se tomaba la cabecera como texto de las cascadas).
const CAMPOS_MIN = new Set(CAMPOS.map((k) => k.toLowerCase()));
const completa = (m) => Object.keys(m || {}).some((k) => !CAMPOS_MIN.has(k.toLowerCase()) && !/^(es_|esST_|esDA_|DATASOURCE|DOCUMENT_|language|url|summary)/i.test(k));
// Versión del texto guardado: los guardados sin ella (o de otra) se vuelven a pedir.
const TEXTO_V = 2;

// Rellena el texto de una convocatoria a partir de sus metadatos completos
function rellenar(c, m, extra) {
  if (c.cascada) { c.texto = textoCascada(m); c.enlace = enlaceCascada(m); }
  else {
    if (esDirecta(c)) c.texto = textoDe(m);
    if (extra.has(String(c.id).toUpperCase())) c.textoTopic = textoTopic(m);
  }
  c.textoFecha = new Date().toISOString().slice(0, 10);
  c.textoV = TEXTO_V;
}

// extraIds: identificadores de topic (en mayúsculas) de las convocatorias europeas añadidas a mano en
// cache/ayudas_extra.json con URL topic-details (tarea msca-extra-texto-topic): de esas se guarda también el texto del
// topic (presupuesto, descripción y condiciones) en textoTopic, aunque no sean directas, para su ficha.
export async function convocatoriasUE(log = console.log, extraIds = []) {
  const out = [];
  const extra = new Set(extraIds.map((x) => String(x).toUpperCase()));
  bytes = 0;
  let camposVistos = false, listadoCompleto = false;
  const hoy = new Date().toISOString().slice(0, 10);
  // 1 = topics de programas de la UE (Horizon Europe, LIFE, Erasmus+, Europa Creativa, CEF, Digital…)
  // 8 = convocatorias en cascada (terceros que reparten fondos europeos a pymes, startups…)
  for (const tipo of [1, 8]) {
    for (const est of Object.keys(ESTADOS)) {
      for (let n = 1; n <= 15; n++) {
        let d;
        try { d = await pagina(consulta([{ terms: { type: [String(tipo)] } }, { terms: { status: [String(est)] } }]), n, true); } catch (e) { log(`UE: tipo ${tipo} ${ESTADOS[est]} p${n}: ${e.message}`); break; }
        for (const r of d.results || []) {
          const m = r.metadata || {};
          const fines = (m.deadlineDate || []).map((x) => String(x).slice(0, 10)).sort();
          const id = uno(m.identifier) || r.reference;
          out.push({
            id,
            titulo: uno(m.title) || r.summary || '',
            convocatoria: uno(m.callTitle) || '',
            programa: uno(m.typesOfAction) || '',
            url: r.url || (tipo === 1 && id ? `https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/${id}` : ''),
            inicio: dia(m.startDate),
            fin: fines.find((f) => f >= hoy) || fines[fines.length - 1] || null,
            estado: ESTADOS[est],
            cascada: tipo === 8,
          });
          const ult = out[out.length - 1];
          if (completa(m)) {
            listadoCompleto = true;
            if (tipo === 8 && !camposVistos) { camposVistos = true; log(`UE cascada: campos de la API: ${Object.keys(m).join(', ')}`); }
            if (tipo === 8 || esDirecta(ult) || extra.has(String(id).toUpperCase())) rellenar(ult, m, extra);
          }
        }
        if (!d.results || d.results.length < 100) break;
      }
    }
  }
  const vistos = new Set();
  const lista = out.filter((x) => x.id && !vistos.has(x.id + x.convocatoria) && vistos.add(x.id + x.convocatoria));
  const bytesListado = bytes;
  try { await textosQueFaltan(lista, extra, log); } catch (e) { log(`UE: textos completos: ${e.message}`); }
  try { await paginasCascada(lista, log); } catch (e) { log(`UE cascada: páginas propias: ${e.message}`); }
  if (lista.length) fs.writeFileSync(path.join('cache', 'europa.json'), JSON.stringify(lista));
  log(`UE (Funding & Tenders): ${lista.length} convocatorias abiertas o próximas (${lista.filter((x) => x.cascada).length} en cascada, ${lista.filter((x) => x.enlace).length} con enlace propio)`);
  log(`UE: ${(bytes / 1e6).toFixed(1)} MB bajados (${(bytesListado / 1e6).toFixed(1)} MB el listado${sinCampos ? ', completo: la API no aceptó displayFields' : listadoCompleto ? ', completo: la API no filtró los campos' : ', solo cabeceras'})`);
  return lista;
}

// Texto completo de las convocatorias que lo necesitan y no lo traen del listado: primero el guardado en
// cache/europa.json (si tiene menos de TEXTO_DIAS días y la misma fecha de cierre), luego una consulta por
// identificadores (en lotes), luego una búsqueda por identificador una a una (como mucho 25), y si todo falla, el
// texto guardado aunque sea viejo.
async function textosQueFaltan(lista, extra, log) {
  const falta = (c) => !c.textoFecha && (c.cascada || esDirecta(c) || extra.has(String(c.id).toUpperCase()));
  const clave = (id, conv) => `${id}|${conv || ''}`;
  let previo = [];
  try { previo = JSON.parse(fs.readFileSync(path.join('cache', 'europa.json'), 'utf8')); } catch {}
  const prev = new Map(previo.map((c) => [clave(c.id, c.convocatoria), c]));
  const caduca = new Date(Date.now() - TEXTO_DIAS * 864e5).toISOString().slice(0, 10);
  const copiar = (c, p) => { for (const k of ['texto', 'enlace', 'textoTopic', 'textoFecha', 'textoV']) if (p[k]) c[k] = p[k]; };
  let guardadas = 0, pedidas = 0, sueltas = 0, viejas = 0, sinTexto = 0;
  for (const c of lista.filter(falta)) {
    const p = prev.get(clave(c.id, c.convocatoria));
    const necesitaTopic = !c.cascada && extra.has(String(c.id).toUpperCase());
    if (p && p.textoV === TEXTO_V && p.textoFecha && p.textoFecha >= caduca && p.fin === c.fin && (p.texto || p.textoTopic) && (!necesitaTopic || p.textoTopic)) { copiar(c, p); guardadas++; }
  }
  for (const tipo of [1, 8]) {
    const pend = lista.filter((c) => falta(c) && c.cascada === (tipo === 8));
    const ids = [...new Set(pend.map((c) => c.id))];
    for (let i = 0; i < ids.length; i += 50) {
      const lote = ids.slice(i, i + 50);
      for (let n = 1; n <= 5; n++) {
        let d;
        try { d = await pagina(consulta([{ terms: { type: [String(tipo)] } }, { terms: { identifier: lote } }]), n, false); } catch (e) { log(`UE: textos tipo ${tipo} lote ${i / 50 + 1} p${n}: ${e.message}`); break; }
        for (const r of d.results || []) {
          const m = r.metadata || {};
          const id = uno(m.identifier) || r.reference;
          const conv = uno(m.callTitle) || '';
          for (const c of pend) if (!c.textoFecha && c.id === id && (tipo === 1 || c.convocatoria === conv)) { rellenar(c, m, extra); pedidas++; }
        }
        if (!d.results || d.results.length < 100) break;
      }
    }
  }
  for (const c of lista.filter(falta).slice(0, 25)) {
    try {
      const d = await pagina(consulta([{ terms: { type: [c.cascada ? '8' : '1'] } }]), 1, false, `"${c.id}"`);
      const r = (d.results || []).find((x) => (uno((x.metadata || {}).identifier) || x.reference) === c.id && (!c.cascada || uno((x.metadata || {}).callTitle) === c.convocatoria));
      if (r) { rellenar(c, r.metadata || {}, extra); sueltas++; }
    } catch (e) { log(`UE: texto de ${c.id}: ${e.message}`); }
    await sleep(300);
  }
  for (const c of lista.filter(falta)) {
    const p = prev.get(clave(c.id, c.convocatoria));
    if (p && (p.texto || p.textoTopic)) { copiar(c, p); c.textoFecha = c.textoFecha || caduca; viejas++; } else sinTexto++;
  }
  if (guardadas + pedidas + sueltas + viejas + sinTexto) log(`UE: texto completo de ${guardadas} guardadas, ${pedidas} pedidas por identificador, ${sueltas} una a una, ${viejas} guardadas antiguas; ${sinTexto} sin texto`);
}

// Convocatorias que puede pedir directamente una persona, una pyme, una asociación o un ayuntamiento vasco
// sin formar un consorcio internacional (criterio del responsable, 15/11/2026): becas individuales (ERC, MSCA
// postdoctorales), premios, EIC Accelerator y las líneas de MEDIA para una sola productora. Las de investigación
// o cooperación en consorcio quedan fuera. Las convocatorias en cascada (tipo 8) no entran aún: muchas son solo
// para un país o una universidad y su enlace es el del proyecto, no el de la convocatoria; por eso pasan por
// reglaCascada, que solo deja las abiertas a solicitantes de cualquier país de la UE (o de España) sin consorcio.
const DIRECTAS = [
  { re: /^HORIZON ERC (Proof of Concept )?Grants$/, para: ['particular'] },
  { re: /MSCA Postdoctoral Fellowships/, para: ['particular'] },
  { re: /Recognition Prize$/, para: ['particular', 'empresa', 'asociacion'] },
  { re: /^HORIZON EIC Accelerator( Blended Finance)?$/, para: ['empresa'] },
];
const MEDIA_UNA = /^CREA-MEDIA-\d{4}-(DEVSLATE|DEVMINISLATE|DEVVGIM|TVONLINE|FILMDIST|FESTIVALS?|CINNET|CINEMANET)/;
function reglaDirecta(c) {
  if (!c) return null;
  if (c.cascada) return reglaCascada(c);
  if (MEDIA_UNA.test(c.id || '')) return { para: ['empresa'] };
  return DIRECTAS.find((d) => d.re.test(c.programa || '')) || null;
}
export const esDirecta = (c) => !!reglaDirecta(c);
// Convocatorias en cascada (open calls de proyectos europeos que reparten fondos a terceros): se publican solo si
// su texto dice que pueden pedirlas solicitantes de cualquier Estado miembro (o de España) y no exige consorcio ni
// estar matriculado en una universidad o máster concreto, ni ser de otro país o región.
const PAISES_FUERA = /\b(Estonia|Estonian|Latvia|Latvian|Lithuania|Lithuanian|Slovenia|Slovenian|Croatia|Croatian|Poland|Polish|Czech|Slovak|Slovakia|Hungary|Hungarian|Romania|Romanian|Bulgaria|Bulgarian|Greece|Greek|Cyprus|Cypriot|Malta|Maltese|Italy|Italian|Portugal|Portuguese|France|French|Belgium|Belgian|Netherlands|Dutch|Luxembourg|Germany|German|Austria|Austrian|Denmark|Danish|Sweden|Swedish|Finland|Finnish|Ireland|Irish|Ukraine|Ukrainian|Moldova|Moldovan|Western Balkans|Baltic|Nordic|Albania|Serbia|Montenegro|Kosovo|North Macedonia|Bosnia|Georgia|Armenia|Turkey|Türkiye|Africa|African|[Ee]nlargement countries|Widening countries)\b/;
const SOLO = /\b(only|exclusively|must be)\b[^.\n]{0,80}\b(registered|established|located|based|resident|enrolled|legal entities)\b[^.\n]{0,30}\bin\b\s+(?!(the\s+)?(EU\b|European|any\b|an?\s+(EU|eligible|Member)|Member|eligible|one of the|Horizon|Spain))/i;
const CONSORCIO = /\b(consortium|consortia)\b[^.\n]{0,60}\b(required|must|mandatory|composed|of at least)\b|\bat least (two|three|2|3) (partners|entities|organisations|organizations|applicants)\b|\bjoint transnational\b|\btransnational (consortium|project)/i;
// «no consortium required», «consortium is not required», «without a consortium»: no exigen consorcio
const SIN_CONSORCIO = /\b(no|not|without)\s+(a\s+|any\s+)?(consortium|consortia)\b[^.\n]{0,30}|\b(consortium|consortia)\s+(is|are)\s+not\s+(required|needed|necessary|mandatory)\b/gi;
const ESTUDIOS = /\b(fee waivers?|tuition|universit(y|ies)|scholarships?|master'?s?|MSc|internships?|traineeships?|summer school|degree|thesis|PhD|doctoral|students?|semester|course|mobility grants?)\b/i;
const ABIERTA_UE = /\b(EU|European Union) Member States?\b|\bMember States? of the (EU|European Union)\b|\bHorizon Europe[- ](associated|eligible) countr(y|ies)\b|\bEU\s*\/\s*(Horizon Europe|HE)\b[^.\n]{0,30}\bassociated countr(y|ies)\b|\b(established|located|based|registered) in (the )?(EU|European Union|an? (EU|eligible) (country|Member State)|any (EU|European|eligible) (country|Member State))\b|\bSpain\b|\bSpanish\b|\bBasque\b|\bEurope-wide\b|\bEU-27\b|\bEU27\b|\bEU\s*(\/|or|and|&)\s*(Horizon Europe )?Associated Countries\b|\b(any|all) (EU |of the EU )?Member States?\b/i;
// Frase que limita quién puede pedirla a entidades de otros países («NGO established and operating in the Republic of
// Lithuania», «located in the countries where Living Labs are located (Portugal, Germany…)») sin abrirla a toda la UE ni a España.
const DONDE = /\b(established|located|based|registered|resident|operating)\b[^.\n]{0,25}\bin\b/i;
const PAISES_TXT = new RegExp(PAISES_FUERA.source, 'i');
const soloOtrosPaises = (t) => t.split(/(?<=[.;])\s+|\n/).some((f) => DONDE.test(f) && PAISES_TXT.test(f) && !ABIERTA_UE.test(f));
// Solo para unas regiones concretas («SMEs established in the specified regions of…»), salvo que nombre Euskadi
const REGIONES = /\b(specified|eligible|following|selected|participating|target) regions\b/i;
const EUSKADI = /\b(Basque|País Vasco|Pais Vasco|Euskadi)\b/i;
// Motivo por el que una convocatoria en cascada no se publica ('' si se publica). 'sin-pais': el texto no dice
// qué países pueden pedirla; para esas se lee la página propia de la convocatoria (paginasCascada).
function motivoCascada(c) {
  const t = [c.texto || '', c.textoPagina || ''].join('\n');
  if ((c.texto || '').length < 200 || c.estado !== 'abierta') return 'corta';
  const cab = `${c.titulo} ${c.convocatoria}`;
  if (PAISES_FUERA.test(cab) || ESTUDIOS.test(cab)) return 'cabecera';
  if (CONSORCIO.test(t.replace(SIN_CONSORCIO, ' ')) || SOLO.test(t)) return 'restringida';
  if (!ABIERTA_UE.test(t)) return 'sin-pais';
  if (soloOtrosPaises(t) || (REGIONES.test(t) && !EUSKADI.test(t))) return 'restringida';
  return '';
}
function reglaCascada(c) {
  const t = [c.texto || '', c.textoPagina || ''].join('\n');
  if (motivoCascada(c)) return null;
  const para = [];
  if (/\b(SMEs?|start-?ups?|scale-?ups?|companies|enterprises|businesses|micro-?enterprises?)\b/i.test(t)) para.push('empresa');
  if (/\b(researchers?|individuals?|natural persons?|freelancers?|artists?|creators?|innovators?)\b/i.test(t)) para.push('particular');
  if (/\b(NGOs?|non-?profits?|civil society organi[sz]ations?|CSOs?|associations?)\b/i.test(t)) para.push('asociacion');
  if (/\b(municipalit(y|ies)|local authorit(y|ies)|cities|public authorit(y|ies))\b/i.test(t)) para.push('ayuntamiento');
  return para.length ? { para } : null;
}
// Página propia de las convocatorias en cascada cuyo texto en la API no dice qué países pueden pedirlas: se descarga
// (identificándose como EskubatBot, una a una, como mucho PAGINAS_MAX nuevas por día) y se guardan solo las líneas que
// hablan de quién puede pedirla, en cache/europa_paginas.json (se vuelven a leer a los 7 días). No se leen formularios,
// pantallas de acceso ni PDF. Si una página falla, la convocatoria sigue fuera, como hasta ahora.
const PAGINAS = path.join('cache', 'europa_paginas.json');
const PAGINAS_MAX = 40;
const NO_PAGINA = /\.(pdf|docx?|xlsx?|zip)(\?|#|$)|login|signin|sign-in|SelfRegister|privatelogin|\/forms?\/|forms\.(office|cloud\.microsoft|gle)|docs\.google\.com\/forms|hsforms|jotform|typeform|urldefense|\/apply(\/|$)|\/s_Login|\/auth\//i;
const ELEGIB = /\b(eligib\w*|established|located|based in|registered|countr(y|ies)|Member States?|consorti(um|a)|who can apply|applicants?|legal entit(y|ies)|SMEs?)\b/i;
function lineasElegibilidad(html) {
  const lineas = htmlATexto(html).split('\n').filter((l) => l.length > 15 && l.length < 1500);
  const out = [];
  lineas.forEach((l, i) => { if (ELEGIB.test(l)) { out.push(l); if (/:$/.test(l) && lineas[i + 1]) out.push(lineas[i + 1]); } });
  return [...new Set(out)].join('\n').slice(0, 5000);
}
export async function paginasCascada(lista, log) {
  const hoy = new Date().toISOString().slice(0, 10);
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(PAGINAS, 'utf8')); } catch {}
  const caduca = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const cand = lista.filter((c) => c.cascada && c.convocatoria && c.fin && c.fin >= hoy && c.enlace && !NO_PAGINA.test(c.enlace) && motivoCascada(c) === 'sin-pais');
  let nuevas = 0, fallos = 0;
  for (const c of cand) {
    let e = cache[c.enlace];
    if (!e || e.fecha < caduca) {
      if (nuevas >= PAGINAS_MAX) continue;
      nuevas++;
      try { e = { fecha: hoy, texto: lineasElegibilidad(await pedir(c.enlace, { tries: 1, timeout: 20000 })) }; }
      catch (err) { fallos++; e = { fecha: hoy, texto: '', error: String(err.message || err).slice(0, 120) }; }
      cache[c.enlace] = e;
      await sleep(1000);
    }
    if (e.texto) c.textoPagina = e.texto;
  }
  const usadas = new Set(lista.map((c) => c.enlace).filter(Boolean));
  for (const k of Object.keys(cache)) if (!usadas.has(k)) delete cache[k];
  fs.writeFileSync(PAGINAS, JSON.stringify(cache));
  const pasan = cand.filter((c) => c.textoPagina && !motivoCascada(c) && reglaCascada(c)).length;
  log(`UE cascada: ${cand.length} sin países en la API con página propia (${nuevas} descargadas hoy, ${fallos} fallos); ${pasan} pasan el filtro con su página`);
}

// Enlace propio de una convocatoria en cascada (la web del proyecto o su plataforma de solicitud): el primer enlace
// que trae la API en sus campos (links, furtherInformation, description…) fuera de los dominios de la Comisión.
function enlaceCascada(m) {
  const textos = Object.entries(m).filter(([k]) => !/^(url|esST_URL|es_|esDA_|DATASOURCE|DOCUMENT_)/i.test(k))
    .flatMap(([, v]) => (Array.isArray(v) ? v : [v])).map((v) => (typeof v === 'string' ? v : JSON.stringify(v || '')));
  for (const t of textos) {
    for (const u of t.match(/https?:\/\/[^\s"'<>()\\]+/g) || []) {
      const l = u.replace(/[.,;:]+$/, '');
      if (!/^https?:\/\/([a-z0-9-]+\.)*(europa\.eu|w3\.org|schema\.org)(\/|$)/i.test(l)) return l;
    }
  }
  return '';
}
// Texto de una convocatoria en cascada: todos los campos de texto de la API (descripción, condiciones, países…)
const NO_TEXTO = /^(identifier|reference|url|type|status|language|languages|startDate|deadlineDate|deadlineModel|es_|DATASOURCE|DOCUMENT_|cftId|callIdentifier|programmePeriod|frameworkProgramme|sortStatus|keywords|links)$/i;
function textoCascada(m) {
  return Object.entries(m).filter(([k]) => !NO_TEXTO.test(k))
    .map(([k, v]) => [k, limpia((Array.isArray(v) ? v : [v]).filter((x) => typeof x === 'string').join(' · '))])
    .filter(([, v]) => v && v.length > 3 && !/^\d+$/.test(v))
    .map(([k, v]) => `${k}: ${v}`).join('\n').slice(0, 12000);
}
const limpia = (h) => String(h || '').replace(/<br\s*\/?>|<\/(p|li|h\d|div|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&rsquo;/g, "'").replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
function textoDe(m) {
  const partes = [['Descripción', m.descriptionByte || m.description], ['Condiciones', m.topicConditions || m.conditions], ['Presupuesto', m.budgetOverview]]
    .map(([t, v]) => [t, limpia(uno(v))]).filter(([, v]) => v && v.length > 20);
  return partes.map(([t, v]) => `${t}:\n${v}`).join('\n\n').slice(0, 12000);
}

// Presupuesto del topic en frases (budgetOverview es un JSON: acción, presupuesto por año, subvenciones previstas y
// contribución mínima y máxima por proyecto; los ceros son «sin dato»).
const euros = (n) => Number(n).toLocaleString('es-ES') + ' €';
function presupuestoLegible(m) {
  let b;
  try { b = JSON.parse(uno(m.budgetOverview)); } catch { return ''; }
  const lineas = [];
  for (const acciones of Object.values((b && b.budgetTopicActionMap) || {})) {
    for (const a of acciones || []) {
      const partes = [];
      const anios = Object.entries(a.budgetYearMap || {}).filter(([, v]) => Number(v) > 0);
      if (anios.length) partes.push('presupuesto ' + anios.map(([y, v]) => `${euros(v)} (${y})`).join(', '));
      if (Number(a.expectedGrants) > 0) partes.push(`${a.expectedGrants} subvenciones previstas`);
      const min = Number(a.minContribution) || 0, max = Number(a.maxContribution) || 0;
      if (min && max && min !== max) partes.push(`contribución de la UE por proyecto de ${euros(min)} a ${euros(max)}`);
      else if (min || max) partes.push(`contribución de la UE por proyecto de ${euros(max || min)}`);
      if (partes.length) lineas.push(`${String(a.action || '').replace(/\s+/g, ' ').trim()}: ${partes.join('; ')}`);
    }
  }
  return lineas.join('\n');
}
function textoTopic(m) {
  const p = presupuestoLegible(m);
  return [p ? 'Presupuesto del topic:\n' + p : '', textoDe(m)].filter(Boolean).join('\n\n').slice(0, 14000);
}
// Texto del topic para las convocatorias europeas añadidas a mano (cache/ayudas_extra.json) con URL topic-details:
// se guarda en a._topicUE y el recolector lo añade a su archivo de fuentes, para que la ficha tenga la cuantía.
export const topicDeUrl = (u) => (String(u || '').match(/\/topic-details\/([A-Za-z0-9._-]+)/) || [])[1] || '';
export function textoTopicsExtra(ayudas, lista, log = console.log) {
  const porId = new Map((lista || []).filter((c) => !c.cascada).map((c) => [String(c.id).toUpperCase(), c]));
  let con = 0, sin = 0;
  for (const a of ayudas) {
    const top = String(a.id || '').startsWith('extra-') ? topicDeUrl(a.url).toUpperCase() : '';
    if (!top) continue;
    const c = porId.get(top);
    const t = c && (c.textoTopic || c.texto);
    if (t) { a._topicUE = { url: a.url, texto: t }; con++; } else sin++;
  }
  if (con || sin) log(`UE: texto del topic para ${con} convocatorias añadidas a mano${sin ? ` (${sin} sin topic en la búsqueda)` : ''}`);
}

// Las convocatorias directas, con el formato de las demás fuentes (se publican con ámbito UE y se categorizan como el resto)
export function ayudasDirectasUE(lista, log = console.log) {
  const hoy = new Date().toISOString().slice(0, 10);
  const vistos = new Set();
  const out = [];
  for (const c of lista || []) {
    const r = reglaDirecta(c);
    if (!r || !c.url || !c.fin || c.fin < hoy || vistos.has(c.id)) continue;
    if (c.cascada) {
      const clave = c.id + '|' + c.convocatoria;
      if (vistos.has(clave) || !c.convocatoria) continue;
      vistos.add(clave);
      out.push({
        id: 'ue-cs-' + String(c.convocatoria).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80),
        titulo: c.convocatoria.trim(),
        organismo: 'Unión Europea',
        ambito: { nivel: 'ue', nombre: 'Unión Europea', terr: null },
        inicio: c.inicio || null, fin: c.fin, permanente: false,
        resumen: '', dirigido: '', cuantia: '', presupuesto: null,
        para: r.para, temas: [],
        url: c.url, origen: 'europa',
        fuentes: [{ nombre: 'Portal de financiación de la Comisión Europea (convocatoria en cascada)', url: c.url }, ...(c.enlace ? [{ nombre: 'Página de la convocatoria (proyecto ' + c.titulo.trim() + ')', url: c.enlace }] : [])],
        _texto: [c.convocatoria.trim(), 'Proyecto europeo que la convoca: ' + c.titulo, 'Convocatoria en cascada (fondos europeos repartidos por un proyecto a terceros)', 'Identificador: ' + c.id, c.inicio ? 'Apertura: ' + c.inicio : '', 'Cierre: ' + c.fin, c.texto || '', c.textoPagina ? 'Página de la convocatoria (requisitos):\n' + c.textoPagina : ''].filter(Boolean).join('\n'),
      });
      continue;
    }
    vistos.add(c.id);
    const titulo = c.titulo && c.titulo !== c.id && !/^short proposal$/i.test(c.titulo) ? c.titulo : (c.convocatoria || c.titulo);
    const programa = c.programa ? c.programa.replace(/\s+/g, ' ') : 'Unión Europea';
    out.push({
      id: 'ue-' + String(c.id).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      titulo: /^short proposal$/i.test(c.titulo || '') ? `EIC Accelerator (${c.id})` : `${titulo} (${c.id})`,
      organismo: 'Unión Europea',
      ambito: { nivel: 'ue', nombre: 'Unión Europea', terr: null },
      inicio: c.inicio || null, fin: c.fin, permanente: false,
      resumen: '', dirigido: '', cuantia: '', presupuesto: null,
      para: r.para, temas: [],
      url: c.url, origen: 'europa',
      fuentes: [{ nombre: 'Portal de financiación de la Comisión Europea', url: c.url }],
      _texto: [c.titulo, c.convocatoria ? 'Convocatoria: ' + c.convocatoria : '', 'Tipo de acción: ' + programa, 'Identificador: ' + c.id, c.inicio ? 'Apertura: ' + c.inicio : '', 'Cierre: ' + c.fin, c.texto || ''].filter(Boolean).join('\n'),
    });
  }
  log(`UE (Funding & Tenders): ${out.length} convocatorias que se piden sin consorcio (${out.filter((x) => x.id.startsWith('ue-cs-')).length} en cascada)`);
  return out;
}
