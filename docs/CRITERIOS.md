# Criterios de filtro de cada ayuda

La bienvenida de la app hace preguntas extra según el tipo de solicitante y los temas: hijos, familia numerosa o monoparental, para qué es la vivienda, sector de actividad e ingresos del hogar. Para que esas respuestas filtren, cada ayuda necesita estos **criterios** como datos. También se asignan aquí los **temas** de todas las ayudas (sustituyen a los sacados por palabras clave del título). La tarea programada los saca de la documentación.

La app filtra **en suave**: solo oculta una ayuda cuando la persona ha contestado y queda claro que no la cumple. Ante la duda, el criterio se deja en su valor neutro (`false`, `"no"`, `[]`, `null`) y la ayuda se muestra a todos.

## Entrada

`cache/criterios_pendientes.json`: lista de `{id, h, titulo, para, temas, archivo, revisar}`, las abiertas primero. `archivo` es la documentación completa (la misma de la ficha). `revisar: true` quiere decir que ya tenía criterios pero la documentación ha cambiado: compruébalos.

## Pasos (máx. 30 por pasada)

1. Lee la documentación y la ficha publicada de la ayuda.
2. Rellena los criterios **solo con lo que diga la convocatoria**, nunca por intuición.
3. Guárdalos en `cache/criterios_nuevos.json` (lista). Ejecuta `node recolector/comprobar.js` y corrige hasta que no haya errores. `node recolector/incorporar.js` los aplica.

## Formato

```json
{
  "id": "…",
  "temas": ["vivienda", "social"],
  "hijos": { "exige": true, "edad_max": 14, "minimo": null },
  "familia_numerosa": "no",
  "monoparental": "mas",
  "vivienda": ["alquiler"],
  "sectores": [],
  "ingresos_max": 31000,
  "discapacidad": "no",
  "edad_min": 18,
  "edad_max": 35,
  "situacion": [],
  "estudios": [],
  "energia": [],
  "entidad": [],
  "antiguedad_max": null,
  "plantilla_max": null,
  "habitantes_max": null,
  "idi": "no",
  "pasos": [{ "k": "contrato_alquiler" }, { "k": "empadronamiento", "anos": 2 }, { "k": "declaracion_renta" }]
}
```

- **temas**: de 1 a 3 temas de la ayuda, el principal primero, según **para qué es el dinero** (no por palabras sueltas del título). La app los usa para «¿Qué te interesa?» y para agrupar. Valores:
  - `vivienda`: alquiler, compra, rehabilitación, accesibilidad de edificios, comunidades de propietarios.
  - `empleo`: contratar personas, inserción laboral, desempleados, conciliación en el trabajo.
  - `cultura`: artes, música, teatro, libros, cine, patrimonio, fiestas, euskera.
  - `estudios`: becas, estudios, formación, investigación, doctorados, idiomas.
  - `digitalizacion`: digitalización, tecnología, I+D+i, ciberseguridad.
  - `familia`: hijos, natalidad, infancia, personas mayores, dependencia y cuidados.
  - `energia`: medio ambiente, energía, renovables, eficiencia, movilidad sostenible, residuos.
  - `comercio`: comercio, hostelería, consumo, bonos de compra.
  - `emprendimiento`: crear o hacer crecer empresas, autónomos, industria, internacionalización.
  - `educacion`: centros educativos, AMPAS, actividades escolares.
  - `deporte`: clubes, deportistas, competiciones, instalaciones deportivas.
  - `social`: inclusión, ingresos mínimos, discapacidad, igualdad, cooperación, voluntariado, juventud, emergencias sociales.
  - `rural`: agricultura, ganadería, forestal, pesca, caseríos, desarrollo rural.
- **hijos.exige**: `true` solo si para pedirla hay que tener hijos o menores a cargo (o esperar uno, adoptar o acoger). `edad_max`: edad máxima del hijo que da derecho (menores de 14 → 13; «menores de edad» → 17; «hasta los 25 que conviven» → 25). `minimo`: número mínimo de hijos si lo exige (ayuda por tercer hijo → 3). Si no exige hijos, `false` y los dos a `null`.
- **familia_numerosa** y **monoparental**: `"exige"` si es requisito tenerlo (con título o reconocimiento); `"mas"` si solo da más dinero, más puntos o un límite de ingresos mayor; `"no"` si no influye.
- **vivienda**: solo en ayudas de vivienda; para qué uso es, uno o varios:
  - `alquiler`: pagar el alquiler de tu casa o buscar piso de alquiler (inquilinos, emancipación).
  - `comprar`: comprar la vivienda para vivir en ella.
  - `reformar`: obras en tu casa o en tu edificio (rehabilitación, accesibilidad, ITE, eficiencia, comunidades de propietarios).
  - `arrendar`: alquilar a otros una vivienda que ya tienes: vacía, alquiler social o asequible (Bizigune, Alokaplus, garantías de alquiler).
  - `invertir`: comprar, construir o rehabilitar viviendas para alquilarlas (alquiler protegido).
  Si no es de vivienda, `[]`.
- **sectores**: solo si la ayuda es **exclusiva** de uno o varios sectores (p. ej. solo comercio y hostelería). Si vale para cualquier actividad, `[]`. Valores: `cultura` (artes, audiovisual, música, editorial, diseño), `tecnologia`, `agrario` (agricultura, ganadería, forestal), `comercio`, `industria`, `educacion`, `salud` (también cuidados y servicios sociales), `construccion`, `transporte`, `hosteleria` (también turismo y alojamiento), `pesca`, `alimentacion` (elaboración y transformación de alimentos), `otros`.
- **ingresos_max**: límite de ingresos **anuales del hogar en euros** para poder pedirla. Si depende del número de personas, pon el **más alto** (el de la familia más grande). Si se expresa en IPREM, convierte con el IPREM anual del año de la convocatoria (14 pagas si la convocatoria lo dice). Si no hay límite o no es de una persona física, `null`.

- **discapacidad**: `"exige"` si hace falta que la persona solicitante o alguien de su hogar tenga reconocida discapacidad o dependencia; `"mas"` si solo da más dinero o puntos; `"no"` si no influye.
- **edad_min** y **edad_max**: edad de la persona solicitante para poder pedirla, en años cumplidos («de 18 a 35 años» → 18 y 35; «menores de 30» → null y 29; «65 o más» → 65 y null). Si no hay límite, `null`. Solo de la persona que la pide, no de sus hijos (eso va en `hijos`).
- **situacion**: solo si la ayuda es exclusiva de una situación laboral: `trabajo` (trabaja por cuenta ajena), `paro` (desempleada o inscrita como demandante), `estudio` (estudiante), `jubilado` (jubilada o pensionista). Si vale para cualquiera, `[]`.
- **estudios**: solo en becas y ayudas al estudio, qué estudios cubre: `eso` (ESO o Bachiller), `fp`, `universidad` (grado), `master` (máster o doctorado), `idiomas` (idiomas o euskera), `extranjero` (estudiar fuera de Euskadi). Si no es de estudios o vale para todos, `[]`.
- **energia**: solo en ayudas de energía, qué actuaciones cubre: `placas` (placas solares), `aerotermia` (aerotermia o bomba de calor), `aislamiento` (aislamiento o ventanas), `coche` (coche o moto eléctricos), `recarga` (punto de recarga). Si no, `[]`.
- **entidad**: solo en ayudas para asociaciones, si es exclusiva de un tipo de entidad: `asociacion`, `fundacion`, `club` (club o federación deportiva), `comunidad` (comunidad de propietarios), `cooperativa` (cooperativa de viviendas), `sindicato`, `otra`. Si no, `[]`.
- **antiguedad_max**: para autónomos y empresas, años máximos de actividad («empresas de menos de 3 años» → 3; «nuevas empresas creadas en el último año» → 1). Si no, `null`.
- **plantilla_max**: número máximo de personas trabajadoras de la empresa (pyme → 249; micropyme → 9). Si no, `null`.
- **habitantes_max**: para entidades públicas, población máxima del municipio («municipios de menos de 5.000 habitantes» → 4999). Si no, `null`.
- **idi**: `"exige"` si la ayuda es solo para proyectos de I+D o innovación; si no, `"no"`.
- **pasos**: lo que la persona tiene que **tener o hacer antes** de pedir la ayuda, solo si la convocatoria lo pide expresamente. La app los suma por persona en «Tu caso» y explica cómo se hace cada uno. Lista cerrada:
  - `contrato_alquiler`: contrato de alquiler a su nombre (y, si lo pide, la fianza depositada).
  - `empadronamiento`: estar empadronado en el municipio o en Euskadi; `anos` = años mínimos de empadronamiento si los pide (6 meses → 1).
  - `etxebide`: estar inscrito en Etxebide (Servicio Vasco de Vivienda).
  - `lanbide`: estar inscrito en Lanbide como demandante de empleo.
  - `titulo_familia_numerosa`: tener el título de familia numerosa.
  - `certificado_discapacidad`: tener reconocida la discapacidad.
  - `alta_autonomo`: estar dado de alta como autónomo.
  - `declaracion_renta`: haber presentado la declaración de la renta (o que se usen sus datos).
  - `certificado_digital`: la solicitud solo se puede hacer por internet con BakQ, certificado digital o Cl@ve.
  Cosas que no son un paso (no ser propietario, no superar ingresos, tener cierta edad) van en los otros criterios o en los requisitos de la ficha, no aquí. Si no pide ninguno, `[]`.

Comprobaciones automáticas: valores permitidos, coherencia de `hijos` y un rango razonable para `ingresos_max`.
