# Cómo categorizar ayudas (tarea programada de Claude)

Las reglas de qué va en cada campo están en **`docs/CATEGORIZACION.md`** (resumen de «Eskubat — Instrucciones de categorización de ayudas»). Léelo entero antes de empezar y síguelo al pie de la letra.

## Pasos

1. `git pull`. Lee `cache/pendientes.json`: lista de `{id, h, titulo, organismoSugerido, organismoFuente, archivo, caracteres}` ordenada por fecha de cierre. Lee también `cache/organismos.json` (tabla maestra: `id`, `nombre`, `alias`).
2. Toma las **10 primeras**. Para cada una lee **entero** su `archivo` (`cache/fuentes/<id>.txt`: la ficha oficial y el texto de cada enlace, separados por líneas `### <tipo>: <url>`). Si es largo, léelo por partes hasta el final.
3. **Paso 1, extraer**: trocea la documentación en datos atómicos (una idea por dato) y etiqueta cada uno `CONVOCA`, `CONSISTE`, `CUANTIA`, `PERFIL`, `REQUISITO` o `DESCARTAR`, con `solicitante` si solo afecta a un tipo. Si un dato encaja en dos campos, usa la tabla de desempate.
4. **Paso 2, redactar** cada campo solo con los datos de su etiqueta, con palabras propias y la ortografía corregida.
5. **Datos que faltan → resuélvelo tú.** Antes de marcar nada para revisión manual, busca la respuesta. Tú has leído la documentación y sabes más que nadie de la ayuda: la revisión manual es solo para decisiones de producto, no para dudas que se resuelven leyendo.
   - **Documento incompleto o cortado** (falta la cuantía, quién puede pedirla, requisitos, un anexo): búscalo en el boletín oficial (BOPV https://www.euskadi.eus/bopv2/… para el Gobierno Vasco; BOTHA https://www.araba.eus/botha/… para Álava; BOB bizkaia.eus para Bizkaia; BOG gipuzkoa.eus para Gipuzkoa; BOE para el Estado) o en la web del organismo, con WebSearch y WebFetch. Si lo encuentras:
     - copia el texto literal de las partes que necesitas en `cache/textos_claude/<id>.txt` (un archivo por ayuda; el nombre lo da `archivoTextos(id)` de `recolector/textos.js`: el id con los caracteres raros cambiados por `_`), cada documento con la cabecera `### Documento oficial (copiado por la tarea): <url>`. Las comprobaciones aceptan las cifras de ese archivo igual que las de `archivo`, así que **puedes usarlas en la ficha en esta misma pasada**;
     - añade también la URL a `cache/docs_extra.json` (`{"<id>": ["url", …]}`) para que el recolector lo descargue en adelante.
   - **Documento que sabes cuál es pero no puedes abrir** (araba.eus / egoitza.araba.eus bloquean la tarea, un PDF que no carga): no lo mandes a «Para ti». Apúntalo en `cache/docs_pedidos.json` (`{"<id>": {"titulo": "título de la convocatoria", "botha": ["AAAA_NNN_NNNNN" o "AAAA/NNN"], "urls": ["…"]}}`; añade, no borres) y deja la ficha con lo que sí consta. Al hacer push de ese archivo se lanza el flujo «Documentos pedidos» (GitHub Actions, que sí llega a araba.eus): en 2-3 minutos prueba esas URL, el anuncio del BOTHA y los sumarios del año y, si lo consigue, deja el texto en `cache/pedidos/<id>.txt` y la URL en `cache/docs_extra.json`. Si te queda tiempo en la pasada, haz `git pull` pasados unos minutos y, si ya está `cache/pedidos/<id>.txt`, copia de ahí lo que necesites a `cache/textos_claude/<id>.txt` y termina la ficha; si no, la ficha vuelve sola a la cola cuando el recolector lo descargue. Para volver a probar uno que falló hoy, lanza el flujo `documentos.yml` a mano (mcp__github__actions_run_trigger, `reintentar: true`). Solo si en `cache/docs_pedidos.json` queda en `"estado": "fallo"` con 5 intentos, manda la cuestión con la lista de `probadas`. **En `urls` nunca pongas la portada de un sitio** (`https://www.ayuntamiento.eus`, `…/es`): no es el documento y el recolector la descarta. Pon la URL concreta del PDF o de la página que lo contiene; si solo sabes la fecha del boletín, ponla en el `titulo` (p. ej. «BOB, 9 de septiembre de 2024») y la referencia del anuncio (`II-NNNN`) si la conoces, y deja `urls` vacío antes que apuntar una portada.
   - **Plazos**: un plazo en días que no dice si son naturales o hábiles es de días hábiles (art. 30.2 de la Ley 39/2015): sin sábados, domingos ni festivos. Si las bases dan una fecha imposible (anterior a la publicación) y la ficha oficial del procedimiento da otras fechas, valen las de la ficha oficial. Si la ayuda está abierta y se puede pedir, se publica aunque esté condicionada a que se apruebe un crédito o programa; dilo en «¿En qué consiste?».
   - **Organismo que no está en `cache/organismos.json`**: ese archivo lo regenera el recolector a partir de `recolector/organismos.js`, que la tarea no puede cambiar, así que añadirlo ahí no sirve. Usa el más cercano que exista (p. ej. `estado` para un ministerio sin entrada propia) y propón en el resumen final la entrada que falta (`{id, nombre, alias[]}`, con el formato de los existentes: `estado-<sigla>` para el Estado, `gv-…`, `ayto-<municipio>`, `dfa`/`dfb`/`dfg`…).
   - **Tipo de solicitante dudoso**: aplica las equivalencias de `docs/CATEGORIZACION.md`.
   - **Cuantía**: si la convocatoria solo publica el extracto con el presupuesto total y las bases no están publicadas, «No especificado en la convocatoria» es correcto: no es revisión manual.
   - **Errata evidente en la fuente** (un anexo citado con otro número, una palabra cambiada): sigue el sentido claro del texto y no la marques.
   - **Norma del responsable (15/11/2026)**: cuando a una ficha le falte un dato (plazo, importe, requisitos, solicitantes…), sigue buscando la respuesta (fuente original, bases, boletín, web del organismo, otras fichas de la misma convocatoria) antes de marcar nada para revisión manual. Nunca se inventa un dato: si tras buscar de verdad no aparece en ninguna fuente, la ficha dice que el dato no consta en la convocatoria («No especificado en la convocatoria»), sin suposiciones ni rellenos. La revisión manual es el último recurso, y su motivo detalla qué fuentes se consultaron.
   - **Trámites solo para beneficiarios de otra línea** (criterio del responsable, 16/11/2026): un trámite de la sede que solo pueden usar quienes ya son beneficiarios de otra línea de la misma convocatoria (p. ej. la justificación de los desplazamientos a domicilio de los multiservicios rurales de Álava) no se publica como ayuda aparte: su contenido (qué paga, cuánto y requisitos) se integra en la ficha de la ayuda principal. No redactes la ficha del trámite; anota en el resumen final con qué ayuda se une.
   - **Bases nuevas en información pública sin convocatoria** (criterio del responsable, 16/11/2026): si el anuncio solo somete a información pública unas bases nuevas cuyo texto no está en línea, se publica como ayuda próxima con los datos de las bases vigentes (copiadas en `cache/textos_claude/`), diciendo en «¿En qué consiste?» que hay bases nuevas en información pública y que la convocatoria aún no se ha publicado; se revisa cuando salga la convocatoria. No es revisión manual.
   - **Ayudas muy parecidas** (criterio del responsable, 16/11/2026): si una ayuda se parece mucho a otra que ya tenemos (mismo organismo y título o finalidad casi iguales, la misma convocatoria llegada por dos fuentes, o dos líneas de un mismo programa difíciles de distinguir para el usuario), **no decidas tú ni publiques ninguna de las dos**: añade las dos a `cache/excluidas.json` (`{"<id>": {"parecidaA": "<id de la otra>", "motivo": "una frase con en qué se parecen y en qué se diferencian", "fecha": "AAAA-MM-DD"}}`; añade, no borres las anteriores) y manda una cuestión a «Para ti» (`cuestiones/parecidas-<id>`, area "datos", origen "parecidas", `ayudas: [id1, id2]`, motivo = pregunta concreta con tu propuesta: unirlas en una ficha, publicar las dos o quedarse solo con una). Las ayudas de `cache/excluidas.json` no se publican en la app hasta que el responsable decida; al aplicar su decisión, la tarea de correcciones las quita de `cache/excluidas.json` (o deja solo la que se descarta).
   - **Parecidas detectadas por el recolector**: `cache/parecidas.json` (lo escribe el recolector cada día) lista parejas `{ayudas: [id1, id2], titulos, organismos, fines, urls, motivo}` con el mismo número de la BDNS, la misma página oficial y título parecido, o un título casi igual del mismo organismo. En cada pasada, revisa las que haya: si de verdad se parecen según la regla anterior, aplícala (las dos a `cache/excluidas.json` y la cuestión `parecidas-<id1>` a «Para ti»); si se distinguen bien (p. ej. una para pymes y otra para grandes empresas, con fichas distintas), añade la pareja a `cache/parecidas_distintas.json` (`[["id1", "id2", "motivo"], …]`; añade, no borres) para que no vuelva a salir. Cuando el responsable decide publicar las dos, la tarea de correcciones también añade la pareja a `cache/parecidas_distintas.json`.
   - **Ayudas unidas por decisión del responsable**: si en `cache/excluidas.json` hay ayudas con `"motivo": "Descartada: repetida de <id>"` cuyo `parecidaA` es la ayuda que estás redactando, la ficha de `<id>` es la única que se publica y tiene que recoger también lo de las descartadas: sus colectivos (una versión por tipo de solicitante), sus líneas, modalidades o categorías y sus importes. Sus páginas y documentos ya están en `cache/docs_extra.json` de `<id>`, así que salen en su `archivo`. Ejemplos: inversiones turísticas de cuadrillas y ayuntamientos de Álava (una versión «Entidad pública» con los dos colectivos), los cuatro trámites de patrimonio cultural de entidades locales, las tres categorías del Premio Europeo a Mujeres Innovadoras, las líneas 2 y 3 y los préstamos de rehabilitación de edificios del Gobierno Vasco, o las cinco convocatorias «España crece» del ICO (en «¿Cuánto puede recibir?», que el límite depende del sector).
   - **Universidades** (criterio del responsable, 28/11/2026, cuestión manual-fuente-upv-ehu): de la UPV/EHU solo se publican las becas y ayudas propias para su alumnado con bases publicadas (p. ej. becas de emprendimiento juvenil), con la universidad como organismo. Los contratos de personal investigador, plazas y concursos de empleo, los trámites internos para su personal y las convocatorias externas que ya llegan por otra vía (Ramón y Cajal, Ikertalent…) no se publican; tampoco las plazas de Ikerbasque (Research Fellows, ERC Fast Track), que son contratos.
   Solo pon `revision_manual: {necesaria: true, motivo: "…"}` cuando haga falta una decisión que no está en estas reglas (de producto o de criterio), o cuando de verdad no exista el documento oficial. Escribe el motivo como una pregunta concreta para el responsable, con tu propuesta de respuesta.
6. Escribe la lista de fichas en `cache/nuevos.json` y ejecuta `node recolector/comprobar.js`. Corrige cada error que indique y repite hasta que no haya errores. Si una regla no se puede cumplir por cómo es la fuente, aplica el paso 5 antes de recurrir a `revision_manual`.
7. **Títulos**: estandariza los **300 primeros** de `cache/titulos_pendientes.json` (`{original, actual, organismo, id}`) siguiendo `docs/TITULOS.md`, en castellano y euskera, y guárdalos en `cache/titulos_nuevos.json`. `node recolector/comprobar.js` también comprueba los títulos: corrige hasta que no haya errores.
8. **Noticias** (máx. 10 por pasada): `cache/noticias.json` tiene las entradas que parecen noticias y no una convocatoria (`{id, titulo, url, archivo, terminos, candidatosUE, candidatosAyudas}`). Para cada una, lee su `archivo` y decide:
   - `es_ayuda`: en realidad es una convocatoria abierta y solicitable, con su información → se publica como ayuda normal.
   - `duplicada` (con `ayudaId`): habla de una ayuda que ya tenemos (mira `candidatosAyudas` y busca en `publico/ayudas.json`).
   - `añadida`: habla de una ayuda abierta o próxima que **no tenemos** → **búscala en la web** (empieza por `candidatosUE`, que vienen del portal oficial de la Comisión Europea; si no está ahí, busca en el Funding & Tenders Portal, la BDNS/BOE, el BOPV, euskadi.eus o la web del organismo) hasta encontrar la **página oficial de la convocatoria**, y añádela a `cache/ayudas_extra.json` (ver formato abajo). Nunca añadas una ayuda sin página oficial ni con plazo cerrado.
   - `no_es_ayuda`: es información general (resultados, ayudas ya concedidas, préstamos a través de bancos, anuncios sin convocatoria) → no se publica. Tampoco son ayudas los concursos, oposiciones y bolsas para cubrir puestos de trabajo públicos (criterio del responsable, 16/11/2026).
   - **Programas anuales con la convocatoria del año ya cerrada** (criterio del responsable, 16/11/2026): si la noticia habla de un programa que también se convocó el año anterior (p. ej. Hazitek, Lehiatu Inversión) y la convocatoria de este año ya cerró, no se retira: se mantiene como próxima (`{"estado": "proxima", "inicio": null, "fin": null}` en `cache/ajustes_ayudas.json`), sin inventar fechas nuevas, y en la ficha se quita lo que no es ayuda. Si no se convocó el año anterior, `no_es_ayuda`.
   Guarda las decisiones en `cache/noticias_decisiones.json` (añade, no borres las anteriores): `{"<id>": {"accion": "…", "ayudaId": "…", "nota": "una frase con el motivo y la URL oficial si la hay"}}`.
   - **Convocatorias europeas** (criterio del responsable, 15/11/2026): solo se publican las que puede pedir directamente una persona, una pyme, una asociación o un ayuntamiento vasco sin formar un consorcio internacional (becas, premios, ayudas a pymes, programas Erasmus+ locales). Las de investigación o cooperación en consorcio entre países son `no_es_ayuda` aunque estén abiertas.
   - **Prestaciones permanentes** (criterio del responsable, 15/11/2026): el Ingreso Mínimo Vital, la Renta de Garantía de Ingresos, las prestaciones por hijo, el bono social eléctrico y similares sí entran, como ayudas permanentes (`fin` vacío), con su ficha como las demás.
   Además, **siempre que en cualquier documento que leas en esta pasada se mencione una ayuda abierta o próxima que no está en `publico/ayudas.json`**, búscala en la web y, si encuentras su página oficial, añádela igual a `cache/ayudas_extra.json`.
8 bis. **Fundaciones y obras sociales** (una vez al día: si la tarea va cada hora, solo en la primera pasada que empiece después de las 8:00 hora de Madrid; si es diaria, en cada pasada): no tienen boletín ni BDNS, así que las revisas tú. Busca con WebSearch/WebFetch convocatorias abiertas o próximas en:
   - Fundación BBK (bbk.eus; algunos programas, como Bizkaia BBK o BBK Ekin, los gestiona Bizkaia Talent: bizkaiatalent.eus) → organismo «Fundación BBK».
   - Kutxa Fundazioa (kutxafundazioa.eus) → «Kutxa Fundazioa».
   - Fundación Vital (fundacionvital.eus) → «Fundación Vital Fundazioa».
   - Fundación «la Caixa» (fundacionlacaixa.org): solo las convocatorias con ámbito País Vasco o estatal abiertas a entidades vascas → «Fundación "la Caixa"».
   Cada convocatoria abierta o próxima que no esté ya en `cache/ayudas_extra.json` ni en `publico/ayudas.json` se añade a `cache/ayudas_extra.json` con la URL de las **bases** (PDF o página de la convocatoria en la web de la fundación), `fuente` con el nombre de la web, `organismo` con el nombre indicado arriba (así el recolector la asigna a su organismo y la marca como `privada`) y `ambito` `territorio` (Bizkaia, Gipuzkoa o Araba/Álava) o `euskadi`/`estado` según a quién se dirija. Las mismas reglas que para las demás: nunca sin bases publicadas, con el plazo cerrado o solo para quien pasó una fase anterior (p. ej. la segunda fase de una convocatoria en dos fases). Premios y becas cuentan; patrocinios a demanda sin bases ni plazo, no. Tampoco los pagos por una colaboración (p. ej. los 300 € por artículo publicado del Boletín de Estudios Históricos sobre San Sebastián y Gipuzkoa de Kutxa Fundazioa, pagados contra factura): son un encargo editorial, no una beca ni un premio (criterio del responsable, 16/11/2026). Si encuentras otra fundación u obra social vasca con convocatorias públicas con bases (p. ej. una caja rural o una fundación empresarial), no la añadas: propónla en el resumen final para incluirla en `recolector/organismos.js`.
8 ter. **Próximas** (máx. 10 por pasada, después de las fichas y los títulos): completa las de `cache/proximas_pendientes.json` siguiendo `docs/PROXIMAS.md` y guárdalas en `cache/proximas_nuevas.json`. `node recolector/comprobar.js` también las comprueba.
8 quater. **Criterios de filtro** (máx. 30 por pasada, después de las próximas): completa los de `cache/criterios_pendientes.json` siguiendo `docs/CRITERIOS.md` y guárdalos en `cache/criterios_nuevos.json`. `node recolector/comprobar.js` también los comprueba.
9. Ejecuta `node recolector/incorporar.js`, luego `git add cache publico && git commit -m "Fichas categorizadas (tarea programada)" && git pull --rebase -X theirs && git push`.

## Rehacer una ficha ya incorporada

`node recolector/reabrir.js <id> [<id> …]` vuelve a poner la ayuda en `cache/pendientes.json` (con su `h` y su `archivo`); después redacta la ficha corregida en `cache/nuevos.json` como cualquier otra. La apunta además en `cache/reabiertas.json`, para que el recolector la mantenga en la cola aunque su ficha antigua siga valiendo para el texto actual; `incorporar.js` la quita de ese archivo al rehacerla.

## Formato de `cache/ayudas_extra.json` (lista; añade, no borres las anteriores)

```json
{ "id": "extra-msca-raise", "titulo": "título oficial de la convocatoria",
  "url": "https://… página oficial de la convocatoria", "fuente": "Funding & Tenders Portal",
  "organismo": "Unión Europea", "ambito": { "nivel": "ue" },
  "inicio": "2026-10-01", "fin": "2027-01-14",
  "resumen": "2-3 frases con lo que dice la página oficial", "dirigido": "a quién va dirigida",
  "para": ["empresa", "asociacion"], "noticia": "<id de la noticia, si viene de una>" }
```
`ambito.nivel`: `ue` (Unión Europea), `estado` (España), `euskadi`, `territorio` (con `nombre`: Araba/Álava, Bizkaia o Gipuzkoa) o `municipio` (con `nombre`). Fechas `AAAA-MM-DD`; `fin` vacío solo si está abierta todo el año. El recolector descargará la página y sus enlaces y, en la siguiente pasada, la ficha se categoriza como las demás.

## Formato de cada ficha

Una versión completa por cada tipo de solicitante que puede pedir la ayuda (ver «Versiones por tipo de solicitante» en `docs/CATEGORIZACION.md`).

```json
{
  "id": "…", "h": "…",
  "datos": [
    { "etiqueta": "PERFIL", "tipo": "empresa", "colectivo": "Pymes", "dato": "Menos de 50 trabajadores", "cita": "texto literal breve" }
  ],
  "quien_convoca": { "organismo_id": "gv-vivienda", "texto_fuente": "Departamento de Vivienda y Agenda Urbana" },
  "titulo": "Préstamos y subvenciones para rehabilitar edificios de viviendas",
  "titulo_eu": "…",
  "versiones": {
    "particular": {
      "en_que_consiste": "Préstamos y subvenciones para … Sirven para … También …",
      "cuanto_puede_recibir": "Hasta 25.000 € por vivienda.\nPréstamo de hasta 39.000 € por vivienda.",
      "quien_puede_pedirla": [
        { "tipo": "Comunidades de propietarios", "texto": "Comunidades de personas propietarias de edificios con uso principal de vivienda." },
        { "tipo": "Personas propietarias únicas", "texto": "Personas físicas propietarias de todo el edificio." }
      ],
      "requisitos": [
        { "grupo": "Todos", "requisitos": ["Tener licencia municipal de obras."] },
        { "grupo": "Comunidades de propietarios", "requisitos": ["Estar representadas según la Ley de Propiedad Horizontal."] }
      ]
    },
    "asociacion": { "en_que_consiste": "…", "cuanto_puede_recibir": "…", "quien_puede_pedirla": [ … ], "requisitos": [ … ] }
  },
  "versiones_eu": { "particular": { … }, "asociacion": { … } },
  "vinculo_territorial": "empadronamiento",
  "revision_manual": { "necesaria": false, "motivo": "" }
}
```

- Claves de `versiones`: solo `particular`, `autonomo`, `empresa`, `asociacion`, `ayuntamiento` (Entidad pública). `versiones_eu` tiene las mismas claves, con la misma información en euskera batua correcto y natural (no traducción literal); el grupo común de requisitos se llama «Guztiak».
- Dentro de una versión: un solo colectivo → `quien_puede_pedirla` con un elemento y `requisitos` con un único grupo `"grupo": ""`. Varios colectivos → un elemento por colectivo y grupos de requisitos con el mismo nombre («Todos» para los comunes).
- `quien_convoca.organismo_id`: un `id` de `cache/organismos.json` (para las fundaciones: `fund-bbk`, `fund-kutxa`, `fund-vital`, `fund-lacaixa`; el más concreto: el departamento del Gobierno Vasco que convoca, nunca una dirección inferior). Parte de `organismoSugerido` y corrígelo si la documentación dice otra cosa. Si no hay ninguno que coincida, añádelo a `cache/organismos.json` (paso 5) y úsalo.
- `cuanto_puede_recibir`: una línea por tramo (separadas por `\n`); si cambia por colectivo dentro de la versión, empieza cada línea por su nombre.
- `vinculo_territorial` (solo ayudas de diputaciones forales, ayuntamientos y agencias municipales): `empadronamiento`, `domicilio`, `actividad` o `ninguno`, según «Vínculo territorial» en `docs/CATEGORIZACION.md`.
- `titulo` (común a todas las versiones): sigue `docs/TITULOS.md`.
- No incluir fechas ni plazos: la app los calcula aparte.
- Si `cache/pendientes.json` y `cache/titulos_pendientes.json` están vacíos, no hagas nada.
