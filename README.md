# Plan de personal · Bison

Versión compartida en Netlify del plan de personal: planes del día y folio, asistencia, plantilla y vacantes, y el Reporte DG.

- **Captura (Felipe):** arma planes, captura asistencia, carga el archivo de personal. Todo se guarda en el servidor.
- **Dueño (opcional):** todo lo que hace Captura, más la sección **Comité de bono** y cualquier dato privado (claves `pp.own.*`). Solo existe si se define `PP_PASS_OWNER`.
- **Consulta (RH y DG):** ve todo y descarga folios y asistencia en Excel, pero no puede modificar nada. Entra directo al Reporte DG y la página se actualiza sola cada 45 segundos.

La página pública (`public/index.html`) **no contiene datos de personal**. Los nombres, faltas y planes solo llegan desde el servidor después de entrar con contraseña.

## Instalación en Netlify (una sola vez)

1. En Netlify: **Add new site → Import an existing project → GitHub** y elige `samir-aceves/bison-plan-personal`.
   No hace falta comando de compilación: `netlify.toml` ya indica que se publica la carpeta `public` y dónde están las funciones.
2. En **Site configuration → Environment variables** agrega las variables (alcance: *Functions*); `PP_PASS_OWNER` es opcional:

   | Variable | Para qué |
   |---|---|
   | `PP_PASS_EDIT` | Contraseña de captura (solo Felipe y tú) |
   | `PP_PASS_VIEW` | Contraseña de consulta (RH y DG) |
   | `PP_PASS_OWNER` | (Opcional) Contraseña del dueño. Si no está definida, el rol no existe y todo funciona con dos roles |
   | `PP_SECRET` | Texto largo y aleatorio para firmar las sesiones (32 caracteres o más). Nadie lo escribe nunca. |

   **Las tres contraseñas deben ser distintas.** Si dos variables tuvieran el mismo valor, esa contraseña entra con el rol más alto: dueño sobre captura, y captura sobre consulta.

3. **Deploys → Trigger deploy** para que las funciones tomen las variables.
4. Opcional: cambia el nombre del sitio en **Site configuration → Change site name** (por ejemplo `bison-plan-personal.netlify.app`).

Los datos se guardan en **Netlify Blobs** del mismo sitio (almacén `plan-personal`). No hay que activar nada aparte.

## Primer uso: pasar los datos de Felipe

1. En la computadora de Felipe, abre la app (v2.4 o posterior) → **Configuración → Descargar respaldo**. Desde la v2.4 el respaldo incluye la base de personal completa y las vacantes.
2. Entra al sitio de Netlify con la contraseña de **captura** → **Abrir Configuración → Restaurar respaldo** y elige ese archivo.
3. Comparte la dirección del sitio y la contraseña de **consulta** con RH y DG.

Desde ese momento Felipe trabaja en el sitio de Netlify, no en el archivo. Si sigue usando el archivo, sus cambios no llegan a RH ni a DG.

## Operación

- **Cambiar una contraseña:** cambia la variable en Netlify y vuelve a desplegar. Las sesiones de ese rol se cierran solas. Úsalo cuando alguien deja de necesitar acceso.
- **Respaldos automáticos:** antes del primer cambio de cada día el servidor guarda una copia. Felipe los ve en **Configuración → Respaldo de datos** y los puede descargar; para volver a uno, se descarga y se carga con **Restaurar respaldo**.
- **Qué ve cada rol:**

  | | Captura | Consulta | Dueño |
  |---|---|---|---|
  | Ver planes, asistencia, plantilla y Reporte DG | sí | sí | sí |
  | Modificar datos y restaurar respaldos | sí | no | sí |
  | Respaldos automáticos (lista y descarga) | sí, sin datos del dueño | no | sí, completos |
  | Sección **Comité de bono** y claves `pp.own.*` | no las recibe ni puede escribirlas | no | sí |

  El servidor nunca entrega las claves `pp.own.*` a captura ni a consulta, y rechaza con 403 que ellos las guarden o borren. Si captura restaura un respaldo, el servidor conserva las `pp.own.*` que ya existían (y ignora las que traiga el archivo); si el dueño restaura, se reemplaza todo, incluidas sus claves. La sección Comité de bono solo existe para el dueño. En el encabezado, junto a Salir, la página muestra el acceso con el que entraste: Captura, Consulta o Dueño.
- **Lista de gerencia (claves `pp.dir.*`):** todos los roles la leen; solo el dueño la escribe. Si `PP_PASS_OWNER` no está definida, la puede escribir captura (para que no quede bloqueada). Si captura restaura un respaldo, el servidor conserva las `pp.dir.*` existentes. Hoy guarda la lista de personal sin tiempo extra ni bono (`pp.dir.restr`), que se edita en Plantilla y vacantes.
- **Duración de la sesión:** 14 días para captura y dueño, y 30 para consulta.
- **Dos personas capturando a la vez:** cada cambio se guarda por clave (un día de plan, un día de asistencia, la configuración). Si dos capturas tocan el mismo día y a la misma persona, gana la última en guardar. Lo que ya no se pierde son los días: el servidor recalcula las listas de días (`pp.dates`, `pp.asisDates`, `pp.relojDates`) a partir de los datos guardados después de cada cambio, de modo que un día capturado por una persona nunca desaparece de la lista porque otra guardó al mismo tiempo. Cada guardado lleva la versión que la página tenía; si no era la inmediata anterior, el servidor responde `stale:true` y la página descarga el estado completo sin perder lo que aún no sube. Aun así, lo recomendable es que solo Felipe capture.
- **Salir:** el botón Salir sube primero los cambios pendientes; si no se pueden subir pide confirmar, y después borra de este navegador la base y los planes, los pendientes y la sesión. Lo mismo ocurre al mostrar la pantalla de acceso por una sesión vencida o no válida (los pendientes por subir se conservan hasta volver a entrar).
- **Límite de tamaño:** el servidor rechaza cargas de más de 8 MB (error 413). La página envía por separado las claves de un guardado rechazado por tamaño para que una sola no bloquee las demás, y avisa cuál no se guardó.

## Actualizar la app

`public/index.html` se genera desde el archivo de la app local:

```bash
python3 tools/build_server.py "Plan de personal v3.1.html" public/index.html
```

El script quita los datos de personal incluidos, agrega la pantalla de acceso y falla si detecta que quedó algún nombre en la página. Después se sube el cambio a GitHub y Netlify despliega solo.

## Estructura

```
public/index.html            app (sin datos) + pantalla de acceso
netlify/functions/login.mjs  POST /api/login     → token por rol
netlify/functions/state.mjs  GET/POST /api/state → datos compartidos (POST captura y dueño)
netlify/functions/snapshots.mjs  GET /api/snapshots → respaldos diarios (captura y dueño)
netlify/lib/                 firma de sesiones, acceso al almacén y recálculo de índices de días
tools/build_server.py        genera public/index.html desde el archivo local
```
