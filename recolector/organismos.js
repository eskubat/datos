// Tabla maestra de organismos (docs/CATEGORIZACION.md, sección 3).
// El nombre que se muestra sale SIEMPRE de esta tabla, nunca del texto de la web.
// - corto: ficha resumen (≤ 40 caracteres). completo: detalle (≤ 80), partes separadas por « - ».
// - eu: nombre corto en euskera. alias: variantes conocidas (también nombres antiguos de departamentos).
// Gobierno Vasco: departamentos del Decreto 18/2024 (XIII legislatura).
import { MUNIS } from './municipios.js';
import { norm } from './comun.js';

const GV = 'Gobierno Vasco';
const DEPTOS = [
  ['lehendakaritza', 'Lehendakaritza', ['lehendakaritza', 'presidencia', 'accion exterior', 'euskadi global', 'politica exterior', 'secretaria general de transicion social']],
  ['gobernanza', 'Departamento de Gobernanza, Administración Digital y Autogobierno', ['gobernanza', 'administracion digital', 'autogobierno', 'gobernanza publica']],
  ['economia', 'Departamento de Economía, Trabajo y Empleo', ['economia, trabajo', 'trabajo y empleo', 'empleo, asuntos sociales', 'trabajo y justicia', 'direccion de empleo', 'inclusion']],
  ['hacienda', 'Departamento de Hacienda y Finanzas', ['hacienda y finanzas', 'economia y hacienda']],
  ['educacion', 'Departamento de Educación', ['educacion']],
  ['seguridad', 'Departamento de Seguridad', ['seguridad']],
  ['industria', 'Departamento de Industria, Transición Energética y Sostenibilidad', ['industria', 'transicion energetica', 'energia', 'medio ambiente', 'sostenibilidad', 'desarrollo economico', 'empresa e industria']],
  ['vivienda', 'Departamento de Vivienda y Agenda Urbana', ['vivienda', 'agenda urbana', 'planificacion territorial']],
  ['salud', 'Departamento de Salud', ['salud', 'sanidad']],
  ['bienestar', 'Departamento de Bienestar, Juventud y Reto Demográfico', ['bienestar', 'juventud', 'reto demografico', 'politicas sociales', 'igualdad, justicia y politicas sociales', 'familias', 'infancia']],
  ['movilidad', 'Departamento de Movilidad Sostenible', ['movilidad', 'transportes', 'infraestructuras']],
  ['cultura', 'Departamento de Cultura y Política Lingüística', ['cultura', 'politica linguistica', 'euskera', 'deportes', 'deporte']],
  ['ciencia', 'Departamento de Ciencia, Universidades e Innovación', ['ciencia', 'universidades', 'investigacion', 'innovacion']],
  ['turismo', 'Departamento de Turismo, Comercio y Consumo', ['turismo', 'comercio', 'consumo']],
  ['alimentacion', 'Departamento de Alimentación, Desarrollo Rural, Agricultura y Pesca', ['alimentacion', 'desarrollo rural', 'agricultura', 'pesca', 'puertos y litoral']],
  ['justicia', 'Departamento de Justicia y Derechos Humanos', ['justicia', 'derechos humanos', 'memoria', 'convivencia']],
];
// Organismos públicos con nombre propio
const PROPIOS = [
  ['lanbide', 'Lanbide', 'Lanbide - Servicio Vasco de Empleo', 'Lanbide', ['lanbide', 'servicio vasco de empleo', 'euskal enplegu zerbitzua']],
  ['spri', 'SPRI', 'SPRI - Agencia Vasca de Desarrollo Empresarial', 'SPRI', ['spri', 'agencia vasca de desarrollo empresarial']],
  ['eve', 'EVE', 'EVE - Ente Vasco de la Energía', 'EEE', ['ente vasco de la energia', 'eve']],
  ['emakunde', 'Emakunde', 'Emakunde - Instituto Vasco de la Mujer', 'Emakunde', ['emakunde']],
  ['osalan', 'Osalan', 'Osalan - Instituto Vasco de Seguridad y Salud Laborales', 'Osalan', ['osalan']],
  ['elankidetza', 'eLankidetza', 'eLankidetza - Agencia Vasca de Cooperación y Solidaridad', 'eLankidetza', ['elankidetza', 'agencia vasca de cooperacion']],
  ['etxepare', 'Instituto Vasco Etxepare', 'Instituto Vasco Etxepare', 'Etxepare Euskal Institutua', ['etxepare']],
  ['habe', 'HABE', 'HABE - Instituto de Alfabetización y Reeuskaldunización de Adultos', 'HABE', ['habe']],
  ['hazi', 'HAZI', 'HAZI Fundazioa', 'HAZI', ['hazi']],
  ['ihobe', 'Ihobe', 'Ihobe - Sociedad Pública de Gestión Ambiental', 'Ihobe', ['ihobe']],
  ['basquetour', 'Basquetour', 'Basquetour - Agencia Vasca de Turismo', 'Basquetour', ['basquetour']],
  ['gogora', 'Gogora', 'Gogora - Instituto de la Memoria, la Convivencia y los Derechos Humanos', 'Gogora', ['gogora']],
  ['bioef', 'BIOEF', 'BIOEF - Fundación Vasca de Innovación e Investigación Sanitarias', 'BIOEF', ['bioef']],
  ['kontsumobide', 'Kontsumobide', 'Kontsumobide - Instituto Vasco de Consumo', 'Kontsumobide', ['kontsumobide']],
  ['ivap', 'IVAP', 'IVAP - Instituto Vasco de Administración Pública', 'HAEE', ['ivap', 'instituto vasco de administracion publica']],
  ['etxebide', 'Etxebide', 'Etxebide - Servicio Vasco de Vivienda', 'Etxebide', ['etxebide']],
  ['ikerbasque', 'Ikerbasque', 'Ikerbasque - Fundación Vasca para la Ciencia', 'Ikerbasque', ['ikerbasque']],
  ['osakidetza', 'Osakidetza', 'Osakidetza - Servicio Vasco de Salud', 'Osakidetza', ['osakidetza']],
  ['ue', 'Unión Europea', 'Unión Europea', 'Europar Batasuna', ['union europea', 'comision europea']],
  ['bilbao-ekintza', 'Bilbao Ekintza', 'Ayuntamiento de Bilbao - Bilbao Ekintza', 'Bilbao Ekintza', ['bilbao ekintza']],
  ['bilbao-kirolak', 'Bilbao Kirolak', 'Ayuntamiento de Bilbao - Bilbao Kirolak', 'Bilbao Kirolak', ['bilbao kirolak']],
  ['surbisa', 'Surbisa', 'Ayuntamiento de Bilbao - Surbisa', 'Surbisa', ['surbisa']],
  ['fomento-ss', 'Fomento de San Sebastián', 'Ayuntamiento de Donostia / San Sebastián - Fomento de San Sebastián', 'Donostia Sustapena', ['fomento de san sebastian', 'donostia sustapena']],
  ['donostia-kultura', 'Donostia Kultura', 'Ayuntamiento de Donostia / San Sebastián - Donostia Kultura', 'Donostia Kultura', ['donostia kultura']],
  ['inguralde', 'Inguralde', 'Inguralde - Agencia de Desarrollo Local', 'Inguralde', ['inguralde']],
  ['behargintza', 'Behargintza', 'Behargintza - Agencia de Desarrollo Local', 'Behargintza', ['behargintza']],
  ['upv-ehu', 'UPV/EHU', 'Universidad del País Vasco / Euskal Herriko Unibertsitatea (UPV/EHU)', 'UPV/EHU', ['universidad del pais vasco', 'euskal herriko unibertsitatea', 'upv/ehu', 'upv-ehu']],
  // Instituto Europeo de Innovación y Tecnología y sus comunidades (EIT Food, EIT Health…); tarea eit-organismo-otras-comunidades
  ['eit', 'EIT', 'Unión Europea - Instituto Europeo de Innovación y Tecnología (EIT)', 'EIT', ['instituto europeo de innovacion y tecnologia', 'european institute of innovation and technology', 'eit food', 'eit health', 'eit manufacturing', 'eit innoenergy', 'eit climate-kic', 'eit digital', 'eit urban mobility', 'eit raw materials', 'eit culture', 'eit water']],
];
// Fundaciones y obras sociales privadas: sus convocatorias no son ayudas públicas (la app las marca con «privada»).
// Las añade la tarea de resumen a cache/ayudas_extra.json (ver docs/RESUMIR.md, «Fundaciones y obras sociales»).
const FUNDACIONES = [
  ['fund-bbk', 'Fundación BBK', 'Fundación BBK', 'BBK Fundazioa', ['fundacion bbk', 'bbk fundazioa', 'bbk']],
  ['fund-kutxa', 'Kutxa Fundazioa', 'Kutxa Fundazioa', 'Kutxa Fundazioa', ['kutxa fundazioa', 'fundacion kutxa']],
  ['fund-vital', 'Fundación Vital', 'Fundación Vital Fundazioa', 'Vital Fundazioa', ['fundacion vital', 'vital fundazioa']],
  ['fund-sgae', 'Fundación SGAE', 'Fundación SGAE', 'SGAE Fundazioa', ['fundacion sgae', 'sgae fundazioa', 'fundacion de la sociedad general de autores']],
  ['fund-mapfre', 'Fundación MAPFRE', 'Fundación MAPFRE', 'MAPFRE Fundazioa', ['fundacion mapfre', 'mapfre fundazioa']],
  ['fund-aecc', 'Asociación Española Contra el Cáncer (AECC)', 'AECC', 'Minbiziaren Aurkako Espainiako Elkartea (AECC)', ['asociacion espanola contra el cancer', 'aecc', 'fundacion cientifica de la aecc', 'contra el cancer']],
  ['fund-lacaixa', 'Fundación «la Caixa»', 'Fundación «la Caixa»', '«la Caixa» Fundazioa', ['fundacion la caixa', 'la caixa']],
  // Fundación de la mutua de los profesionales sanitarios (tarea fuente-fundacion-ama): becas y premios solo para mutualistas o asegurados
  ['fund-ama', 'Fundación A.M.A.', 'Fundación A.M.A.', 'A.M.A. Fundazioa', ['fundacion a.m.a', 'fundacion a m a', 'fundacion ama', 'a.m.a. fundazioa']],
  // Fundación de Grupo Catalana Occidente (tarea fuente-fundacion-occident): becas de grado, premios de investigación y convocatoria EcoSocial Jesús Serra
  ['fund-occident', 'Fundación Occident', 'Fundación Occident', 'Occident Fundazioa', ['fundacion occident', 'fundacio occident', 'occident fundazioa', 'fundacion jesus serra']],
  // Fundación BBVA (Becas Leonardo…): entidad distinta del banco; va antes que «bbva» para que su alias gane (tarea organismo-bbva)
  ['fund-bbva', 'Fundación BBVA', 'Fundación BBVA', 'BBVA Fundazioa', ['fundacion bbva', 'bbva fundazioa', 'fundacion banco bilbao vizcaya argentaria']],
  // Banco privado (tarea organismo-bbva): Iniciativa Solidaria de la Junta General de Accionistas, Convocatoria Solidaria BBVA Futuro…
  ['bbva', 'BBVA', 'BBVA (Banco Bilbao Vizcaya Argentaria)', 'BBVA', ['bbva', 'banco bilbao vizcaya argentaria']],
  // Fundación privada (tarea fuente-fundame): becas posdoctorales en el extranjero
  ['fund-fundame', 'Fundación Alfonso Martín Escudero', 'Fundación Alfonso Martín Escudero (FUNDAME)', 'Alfonso Martín Escudero Fundazioa', ['fundacion alfonso martin escudero', 'alfonso martin escudero', 'fundame']],
  // Universidad privada (tarea fuente-deusto): sus becas propias no son ayudas públicas
  ['deusto', 'Universidad de Deusto', 'Universidad de Deusto', 'Deustuko Unibertsitatea', ['universidad de deusto', 'deustuko unibertsitatea', 'deusto business school']],
  // Universidad privada (cooperativa; tarea fuente-mondragon): sus becas propias no son ayudas públicas
  ['mondragon', 'Mondragon Unibertsitatea', 'Mondragon Unibertsitatea', 'Mondragon Unibertsitatea', ['mondragon unibertsitatea', 'universidad de mondragon', 'mondragon goi eskola politeknikoa']],
];
// Administración del Estado: en la ficha resumen solo «Gobierno de España»; el detalle lleva el organismo.
// No entran en resolver(): las estatales se asignan por ámbito (index.js) o desde la ficha categorizada.
const ESTATALES = [
  ['estado', 'Gobierno de España', []],
  ['estado-icex', 'Gobierno de España - ICEX', ['icex', 'icex espana exportacion e inversiones']],
  ['estado-idae', 'Gobierno de España - IDAE (Ministerio para la Transición Ecológica)', ['idae', 'instituto para la diversificacion y ahorro de la energia']],
  ['estado-educacion', 'Gobierno de España - Ministerio de Educación, Formación Profesional y Deportes', ['ministerio de educacion, formacion profesional y deportes', 'secretaria de estado de educacion', 'direccion general de evaluacion y cooperacion territorial', 'secretaria general de formacion profesional']],
  ['estado-mapa', 'Gobierno de España - Ministerio de Agricultura, Pesca y Alimentación', ['ministerio de agricultura, pesca y alimentacion', 'direccion general de alimentacion']],
  ['estado-miteco', 'Gobierno de España - Ministerio para la Transición Ecológica y el Reto Demográfico', ['ministerio para la transicion ecologica y el reto demografico', 'miteco', 'secretaria de estado de energia']],
  ['estado-red-es', 'Gobierno de España - Red.es', ['red.es', 'entidad publica empresarial red.es']],
  ['estado-cis', 'Gobierno de España - CIS (Ministerio de la Presidencia)', ['centro de investigaciones sociologicas']],
  ['estado-cdti', 'Gobierno de España - Centro para el Desarrollo Tecnológico y la Innovación (CDTI)', ['cdti', 'cdti innovacion', 'centro para el desarrollo tecnologico y la innovacion', 'centro para el desarrollo tecnologico industrial']],
];
const FORALES = [
  ['dfa', 'Diputación Foral de Álava', 'Arabako Foru Aldundia', ['diputacion foral de alava', 'diputacion foral de araba', 'arabako foru aldundia', 'dfa']],
  ['dfb', 'Diputación Foral de Bizkaia', 'Bizkaiko Foru Aldundia', ['diputacion foral de bizkaia', 'diputacion foral de vizcaya', 'bizkaiko foru aldundia', 'dfb']],
  ['dfg', 'Diputación Foral de Gipuzkoa', 'Gipuzkoako Foru Aldundia', ['diputacion foral de gipuzkoa', 'diputacion foral de guipuzcoa', 'gipuzkoako foru aldundia', 'dfg']],
];
// "Bilboko Udala", "Irungo Udala"… (nombre en euskera: la parte vasca del nombre oficial bilingüe)
const EU_MUNI = { 'Bilbao': 'Bilbo', 'Donostia / San Sebastián': 'Donostia', 'Vitoria-Gasteiz': 'Vitoria-Gasteiz', 'Valle de Trápaga-Trapagaran': 'Trapagaran', 'Iruña Oka/Iruña de Oca': 'Iruña Oka', 'Campezo/Kanpezu': 'Kanpezu', 'Ayala/Aiara': 'Aiara', 'Elciego': 'Eltziego', 'Villabuena de Álava/Eskuernaga': 'Eskuernaga', 'Laudio/Llodio': 'Laudio' };
const udala = (n) => {
  const b = EU_MUNI[n] || n.split(/\s*\/\s*/)[0];
  return b + (/[nl]$/i.test(b) ? 'go' : /[aeiou]$/i.test(b) ? 'ko' : 'ko') + ' Udala';
};

// Nombres oficiales en euskera de los departamentos (Decreto 18/2024) y de los organismos vascos
const DEPTOS_EU = {
  lehendakaritza: 'Lehendakaritza', gobernanza: 'Gobernantza, Administrazio Digitaleko eta Autogobernuko Saila',
  economia: 'Ekonomia, Lan eta Enplegu Saila', hacienda: 'Ogasun eta Finantza Saila', educacion: 'Hezkuntza Saila', seguridad: 'Segurtasun Saila',
  industria: 'Industria, Trantsizio Energetiko eta Jasangarritasun Saila', vivienda: 'Etxebizitza eta Hiri Agendako Saila', salud: 'Osasun Saila',
  bienestar: 'Ongizate, Gazteria eta Erronka Demografikoko Saila', movilidad: 'Mugikortasun Jasangarriko Saila', cultura: 'Kultura eta Hizkuntza Politika Saila',
  ciencia: 'Zientzia, Unibertsitate eta Berrikuntza Saila', turismo: 'Turismo, Merkataritza eta Kontsumo Saila',
  alimentacion: 'Elikadura, Landa Garapen, Nekazaritza eta Arrantza Saila', justicia: 'Justizia eta Giza Eskubideen Saila',
};
const PROPIOS_EU = {
  lanbide: 'Lanbide - Euskal Enplegu Zerbitzua', spri: 'SPRI - Enpresa Garapenerako Euskal Agentzia', eve: 'EEE - Energiaren Euskal Erakundea',
  emakunde: 'Emakunde - Emakumearen Euskal Erakundea', osalan: 'Osalan - Laneko Segurtasun eta Osasunerako Euskal Erakundea',
  elankidetza: 'eLankidetza - Garapenerako Lankidetzaren Euskal Agentzia', etxepare: 'Etxepare Euskal Institutua',
  habe: 'HABE - Helduen Alfabetatze eta Berreuskalduntzerako Erakundea', hazi: 'HAZI Fundazioa', ihobe: 'Ihobe - Ingurumen Jarduketarako Sozietate Publikoa',
  basquetour: 'Basquetour - Turismoaren Euskal Agentzia', gogora: 'Gogora - Oroimenaren, Bizikidetzaren eta Giza Eskubideen Institutua',
  bioef: 'BIOEF - Osasun Berrikuntza eta Ikerketarako Euskal Fundazioa', kontsumobide: 'Kontsumobide - Kontsumoko Euskal Institutua',
  ivap: 'HAEE - Herri Arduralaritzaren Euskal Erakundea', etxebide: 'Etxebide - Etxebizitzaren Euskal Zerbitzua', ikerbasque: 'Ikerbasque - Zientziaren Euskal Fundazioa',
  osakidetza: 'Osakidetza - Euskal Osasun Zerbitzua', ue: 'Europar Batasuna', 'bilbao-ekintza': 'Bilboko Udala - Bilbao Ekintza', 'bilbao-kirolak': 'Bilboko Udala - Bilbao Kirolak',
  surbisa: 'Bilboko Udala - Surbisa', 'fomento-ss': 'Donostiako Udala - Donostia Sustapena', 'donostia-kultura': 'Donostiako Udala - Donostia Kultura',
  inguralde: 'Inguralde - Tokiko Garapen Agentzia', behargintza: 'Behargintza - Tokiko Garapen Agentzia', 'upv-ehu': 'Euskal Herriko Unibertsitatea (UPV/EHU)',
  eit: 'Europar Batasuna - Berrikuntza eta Teknologiako Europako Institutua (EIT)',
};

export const CATALOGO = [
  { id: 'gv', corto: GV, completo: GV, eu: 'Eusko Jaurlaritza', completoEu: 'Eusko Jaurlaritza', alias: ['gobierno vasco', 'eusko jaurlaritza', 'administracion general de la comunidad autonoma'] },
  ...DEPTOS.map(([id, nombre, alias]) => ({ id: 'gv-' + id, corto: GV, completo: `${GV} - ${nombre}`, eu: 'Eusko Jaurlaritza', completoEu: 'Eusko Jaurlaritza - ' + DEPTOS_EU[id], alias })),
  ...FORALES.map(([id, corto, eu, alias]) => ({ id, corto, completo: corto, eu, completoEu: eu, alias })),
  ...MUNIS.map(([n]) => ({ id: 'ayto-' + norm(n).replace(/[^a-z0-9]+/g, '-'), corto: `Ayuntamiento de ${n}`, completo: `Ayuntamiento de ${n}`, eu: udala(n), completoEu: udala(n), alias: [norm(n)] })),
  ...PROPIOS.map(([id, corto, completo, eu, alias]) => ({ id, corto, completo, eu, completoEu: PROPIOS_EU[id] || eu, alias })),
  ...FUNDACIONES.map(([id, corto, completo, eu, alias]) => ({ id, corto, completo, eu, completoEu: eu, alias, privada: true })),
  ...ESTATALES.map(([id, completo, alias]) => ({ id, corto: 'Gobierno de España', completo, eu: 'Espainiako Gobernua', completoEu: completo.replace(/^Gobierno de España/, 'Espainiako Gobernua'), alias })),
  // Convocantes de otras comunidades, entidades locales de fuera y otros abiertos a toda España que llegan por la BDNS
  // (index.js, normalizaOrganismo): no tienen entrada propia, y la ayuda conserva el nombre que trae la fuente
  // («Diputación de Alicante», «Ayuntamiento de Calahorra»). conservaFuente: aplicar() no lo sustituye por el de la tabla.
  { id: 'fuera-euskadi', corto: 'Otras administraciones', completo: 'Otras administraciones de fuera de Euskadi', eu: 'Beste administrazio batzuk', completoEu: 'Euskaditik kanpoko beste administrazio batzuk', alias: [], conservaFuente: true },
];
export const POR_ID = Object.fromEntries(CATALOGO.map((o) => [o.id, o]));

// Organismo estatal con entrada propia (ICEX, IDAE, CDTI…) cuyo alias aparece en el texto del convocante; null si no hay.
// Lo usa index.js para las ayudas de ámbito estatal, que si no quedan como «Gobierno de España - <ministerio>».
const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function estatal(texto) {
  const t = norm(texto || '');
  if (!t) return null;
  const e = ESTATALES.find(([id, , alias]) => id !== 'estado' && alias.some((x) => new RegExp(`\\b${escRe(x)}\\b`).test(t)));
  return e ? POR_ID[e[0]] : null;
}

// Fundación u obra social privada (tabla FUNDACIONES) cuyo alias aparece en el texto del convocante; null si no hay.
// Lo usa index.js para las ayudas de ámbito estatal de fundaciones (MAPFRE, SGAE, AECC…), que si no quedarían como
// «Gobierno de España» (tarea mapfre-revisar-salida).
export function fundacion(texto) {
  const t = norm(texto || '');
  if (!t) return null;
  const f = FUNDACIONES.find(([, , , , alias]) => alias.some((x) => new RegExp(`\\b${escRe(x)}\\b`).test(t)));
  return f ? POR_ID[f[0]] : null;
}

// Asigna un registro de la tabla a partir del texto de la fuente y del ámbito de la ayuda.
// Devuelve { id, revisar } — revisar = no se encontró el departamento/organismo exacto.
export function resolver(texto, ambito = {}) {
  const t = norm(texto || '');
  const propio = [...PROPIOS, ...FUNDACIONES].find(([, , , , alias]) => alias.some((x) => new RegExp(`\\b${x}\\b`).test(t)));
  if (propio) return { id: propio[0], revisar: false };
  if (ambito.nivel === 'municipio') {
    const m = MUNIS.find(([n]) => norm(n) === norm(ambito.nombre));
    return { id: m ? 'ayto-' + norm(m[0]).replace(/[^a-z0-9]+/g, '-') : null, revisar: !m };
  }
  if (ambito.nivel === 'territorio') {
    const f = FORALES.find(([, corto]) => norm(corto).includes(norm(String(ambito.nombre).split('/').pop())) || (/alava|araba/.test(norm(ambito.nombre)) && corto.includes('Álava')));
    return { id: f ? f[0] : null, revisar: !f };
  }
  // Gobierno Vasco: el departamento cuyo alias aparece primero en el texto
  let mejor = null;
  for (const [id, nombre, alias] of DEPTOS) {
    for (const a of [norm(nombre).replace(/^departamento de /, ''), ...alias]) {
      const i = t.search(new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`));
      if (i >= 0 && (!mejor || i < mejor.i || (i === mejor.i && a.length > mejor.len))) mejor = { id: 'gv-' + id, i, len: a.length };
    }
  }
  return mejor ? { id: mejor.id, revisar: false } : { id: 'gv', revisar: !!t && !/^gobierno vasco$/.test(t) };
}
