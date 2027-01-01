# Eskubat · datos

Recolector diario de ayudas y subvenciones de Euskadi para la app Eskubat. Se ejecuta cada día con GitHub Actions y publica `publico/ayudas.json` (lo que descarga la app) y `publico/estado.json` (resumen por fuente).

## Fuentes

| Fuente | Qué aporta | Cómo se lee |
|---|---|---|
| Open Data Euskadi (`ds_ayudas_subvenciones`) | Procedimientos de ayuda del Gobierno Vasco y sus organismos, con fechas | JSON de datos abiertos (licencia CC BY 4.0) |
| Catálogo de trámites de euskadi.eus | Ayudas con plazo abierto (primera página) y ficha de cada ayuda: objeto, cuantía, destinatarios | HTML |
| Sede electrónica de Gipuzkoa | Líneas de ayuda de la Diputación Foral de Gipuzkoa con plazo | HTML |
| web.araba.eus · Ayudas en vigor | Ayudas destacadas de la Diputación Foral de Álava | HTML |
| BDNS (infosubvenciones.es) | Diputación Foral de Bizkaia, ayuntamientos y resto de convocatorias de Euskadi | API pública |
| Boletines oficiales (BOPV, BOB, BOG, BOTHA) | Convocatorias de los últimos 45 días que no llegan por las otras fuentes (BOPV: Gobierno Vasco y su sector público) | Sumarios en PDF/HTML y texto de cada convocatoria |
| Fundaciones privadas en el BOE (sección V) | Becas, premios y ayudas de fundaciones estatales (Ramón Areces, Amancio Ortega, Universia…) con plazo abierto | Sumario diario de datos abiertos del BOE (JSON) de 60 días, con caché, y texto de cada anuncio |
| Prestaciones permanentes (`cache/prestaciones.json`) | Bono social eléctrico, pensiones no contributivas y otras prestaciones que se piden todo el año, publicadas sin fecha de cierre | Lista de páginas oficiales; se descarga cada página |

Se descartan las subvenciones que no puede solicitar cualquiera (nominativas, directas, convenios con una entidad concreta).

## Acceso a euskadi.eus

Los servidores de euskadi.eus y Open Data Euskadi devuelven "no encontrado" a los clientes que se identifican como robot, también en los archivos de datos abiertos. Mientras Open Data Euskadi responde a nuestra solicitud de acceso, el recolector usa la cabecera de un navegador estándar solo para esos servidores, con un volumen bajo (unas pocas descargas al día). El resto de fuentes se consultan identificándose como `EskubatBot`.

## Registro por fuente

En cada pasada, `publico/estado.json` guarda por fuente `leidos`, `nuevas` (fichas publicadas con esa fuente como origen), `duplicadas` (ya estaban por otra fuente), `unidas` (se suman como fuente a otra ficha), `descargas`, `bytes` y `segundos`. Las mismas cifras se acumulan en `cache/historial_fuentes.json` (una línea por fuente y día, 400 días) para la revisión mensual. Cada línea lleva además `fichasNuevas` (ids publicados por primera vez ese día con esa fuente como origen), `fichasCambiadas` (mismo id con otras fechas, enlaces o fuentes que en la publicación anterior, sumando las pasadas del día) y `pasadas`. `cache/primera_vez.json` guarda por ficha el día en que se vio por primera vez (`primera`; `antes: true` si ya estaba publicada cuando empezó el registro, el 1/1/2027), la última (`ultima`), su `origen` y, en `fuentes`, el día en que la trajo cada fuente de `fuentes[]`: así se ve qué fuente llega antes.

## Plan de mejoras (`panel/tareas.json`)

- El archivo va siempre con sangría de 1 espacio y salto final: `node scripts/panel.js` lo reescribe así en cada ejecución (con `scripts/tareas.js`), de modo que ninguna sesión tiene que corregir la sangría a mano.
- Cada tarea puede llevar `noAntes` (AAAA-MM-DD): hasta ese día no se elige. Se rellena solo con el último «No hacer antes del …» de la nota.
- `node scripts/tareas.js siguiente [ids en revisión…]` dice qué tarea toca (la `en_curso` de Claude o la `pendiente` de prioridad más baja que no esté esperando).
- Vigilancias («…-vigilar», «publicar … cuando abra») revisadas sin novedad: `node scripts/tareas.js posponer <id> <AAAA-MM-DD|días> "<nota>"` las deja en `pendiente` con la próxima mirada como pronto mañana, en vez de revisarlas otra vez a la hora siguiente.
