# Thumbnail Tracker · Mis miniaturas

Registro privado de miniaturas por diseñador, con panel de pagos para el encargado, publicado en **Cloudflare Workers + D1**.

**Página:** https://thumbnail-tracker.ray-ofici4l.workers.dev/

- **Diseñador:** crea, consulta, edita y elimina únicamente sus propias miniaturas. Esto también se aplica al diseñador administrador: no puede consultar las de otro diseñador.
- **Encargado (Cris):** elige un diseñador para consultar sus minis y configura **Precio por cliente**. Solo Cris establece importes y tarifas.
- **Diseñador:** sube imágenes, cliente, título, fecha, etapa (SKETCH, IMAGEN, A MEDIAS o FULL) y notas opcionales. Consulta su importe y confirma que recibió el pago. La confirmación de Cris ya no es necesaria.
- Ambos consultan totales, buscan, filtran por cliente, pago o mes y exportan CSV. Al entrar, tanto los diseñadores como Cris comienzan con **Este mes**. El periodo ofrece Todos los meses, Este mes, Mes anterior y Elegir mes (mes y año). Los totales y el CSV usan los registros filtrados por la fecha de la miniatura, no la del pago.
- Las tres cuentas ya están creadas. Cada persona puede cambiar su contraseña desde su sesión.

## Entrar

Abre la página y escribe tu **usuario y contraseña**. No se necesita correo, registro ni código de configuración. La sesión se conserva durante 30 días o hasta pulsar **Salir**.

| Usuario | Rol |
| --- | --- |
| `papayeroray` | Diseñador y administrador |
| `icrisyt` | Encargado de pagos |
| `mattz` | Diseñador |

Las contraseñas no están en este repositorio: la base guarda únicamente los hashes y sales. No existe registro público ni una ruta de configuración inicial. Las cuentas se aprovisionan de forma privada por el propietario de Cloudflare. Si se pierde el acceso, el propietario debe restablecerlo.

## Versiones de una miniatura

Cada miniatura admite de 1 a 10 imágenes. En **Nueva miniatura** o **Editar miniatura**, selecciona varios archivos o pega imágenes con Ctrl+V para añadir versiones. Las vistas previas permiten quitar una versión o usarla como portada. Los cambios solo se guardan al pulsar **Guardar**.

Un botón con un ojo y el número de versiones aparece sobre la portada en la lista. Abre una galería independiente con imagen amplia, contador y selector de versiones; también admite las flechas del teclado. Al abrir la miniatura hay una galería con flechas y vistas pequeñas para elegir la versión. Todas las imágenes mantienen los permisos del diseñador propietario y el encargado.

Las versiones comparten un único registro, fecha, monto y confirmaciones de pago. No aumentan el total de minis ni duplican pagos. Las miniaturas anteriores conservan su portada como primera versión. Añadir o quitar imágenes tampoco cambia el monto ni las confirmaciones ya registradas.

## Perfiles y privacidad

Al entrar, Cris ve botones con las fotos y nombres de los diseñadores. Al elegir uno se muestran únicamente sus registros; **Equipo** vuelve a la selección. La selección no se guarda al recargar, para comenzar siempre en la pantalla de perfiles.

Los diseñadores entran directamente a su propia lista. La API verifica al propietario también al acceder a imágenes, editar, borrar y confirmar pagos. Los totales, búsquedas, filtros y CSV se limitan al diseñador seleccionado. Los permisos de administrador no permiten consultar ni confirmar las minis de otro diseñador.

Cada cuenta cambia su foto desde el círculo **Mi perfil** de la barra superior. Se guarda una copia cuadrada de 256 × 256 píxeles para mostrarla como círculo. El servidor solo permite cambiar la foto de la propia sesión. Las fotos pueden verlas su propietario y el encargado; no son públicas. Se almacenan por separado de las miniaturas.

La ruta administrativa `POST /api/designers` permite aprovisionar cuentas de diseñador con contraseñas derivadas en el servidor; exige una cuenta administradora y nunca asigna permisos de administrador a la cuenta nueva. No hay registro público.

## Precios por cliente y etapas

Cris configura para cada cliente un precio base en MXN y los porcentajes SKETCH, IMAGEN, A MEDIAS y FULL. Cada porcentaje representa el total que recibe el diseñador en esa etapa: **precio base × porcentaje / 100**, redondeado a dos decimales. Las etapas no se suman. Los campos sin configurar dejan el importe pendiente; 0 es un precio válido.

Los clientes existentes se agrupan por variantes conocidas del nombre y se ordenan alfabéticamente. Los diseñadores eligen el cliente al subir la mini y pueden registrar uno con **Otro cliente**, sin perder el formulario ni las imágenes. Todas las cuentas pueden registrar clientes en la lista compartida. Los nombres repetidos (sin distinguir mayúsculas y con espacios normalizados) reutilizan el registro existente. Solo Cris puede cambiar tarifas; los nuevos clientes quedan sin precio hasta que las configure. El diseñador nunca envía el importe calculado al servidor.

Una tarifa modificada actualiza las minis automáticas pendientes de ese cliente, respetando importes manuales y pagos recibidos. Cambiar la etapa o cliente de una mini automática recalcula su importe; si cambia el monto, se retira la confirmación anterior. Cambiar solo título, fecha, notas o imágenes no recalcula el precio.

Las minis anteriores conservan sus precios como importes manuales y no se les inventa una etapa. Cris puede abrir una mini y elegir **Automático por etapa** para incorporarla al cálculo, o establecer un importe manual excepcional. Los importes manuales sugieren el último día del mes actual como fecha de pago editable.

## Confirmación de pago

Solo el diseñador propietario confirma que recibió el pago. El monto amarillo indica que está asignado y pendiente; verde indica recibido. El botón verde aparece únicamente cuando hay monto, incluido $0. El detalle del diseñador permite consultar su importe, editar sus propios datos o retirar su confirmación, sin controles de precio de Cris.

**Confirmar pagos rápido**, al final de la lista del diseñador, permite confirmar varias minis del filtro actual. El servidor comprueba todas las versiones antes de aplicar un lote. Cambiar el monto o la fecha de pago invalida la confirmación y las selecciones obsoletas se rechazan.

Los listados se actualizan cada 15 segundos y al volver a la pestaña, salvo mientras hay un diálogo abierto. Los totales y CSV respetan el periodo, cliente y estado seleccionados. La migración mantiene las confirmaciones del diseñador que ya existían, sin inferir recibos a partir de una confirmación exclusiva de Cris.

## Datos e imágenes

### Copia privada para consultas en ChatGPT

`integrations/github-sync/` contiene el sincronizador y la plantilla del repositorio privado **nicoovargas/Thumbnail-Tracker-Datos**. GitHub Actions consulta `GET /api/integrations/github/export` cada hora y genera `datos.json`, `resumen.md` y `miniaturas.md`. El endpoint es de solo lectura: valida con GitHub el token temporal de Actions y exige el repositorio privado de ID 1509402355. No requiere claves permanentes ni exporta credenciales, sesiones o imágenes. El sincronizador también verifica que el repositorio siga siendo privado antes de consultar la página. La fecha de cada copia permite detectar datos desactualizados; editar la copia no modifica la página.

La API y la página se sirven en el mismo Worker. Los datos e imágenes se guardan en la base D1 `thumbnail-tracker-db`, con permisos revisados por el servidor. Las imágenes requieren una sesión; conocer su enlace no concede acceso.

Se guardan **copias optimizadas** de las imágenes: hasta 1280 píxeles de lado y 700 KB por imagen (WebP cuando el navegador lo admite). No es un archivo de originales. Esta configuración permite usar la página sin activar R2. Para archivar imágenes originales o aumentar el volumen, conviene trasladar los archivos a R2 y mantener los registros en D1.

La sesión usa una cookie Secure, HttpOnly y SameSite=Strict. Las contraseñas se derivan con PBKDF2-SHA-256, sal aleatoria y un secreto adicional guardado en Cloudflare. El código limita los intentos de acceso y protege las operaciones contra peticiones de otros sitios. Cambiar una contraseña invalida las sesiones anteriores de esa cuenta.

## Desarrollo y publicación

Requiere Node.js 22.13 o posterior. No necesita paquetes externos.

```sh
npm test
npm run build
```

Las pruebas ejecutan el Worker compilado contra SQLite en memoria con una adaptación de D1. Cubren acceso con usuario, ausencia de registro público, permisos, sesiones, imágenes, validación y pagos. Son pruebas de integración de la aplicación; no sustituyen la comprobación del runtime de Cloudflare.

`npm run build` genera `build/worker.mjs` con los archivos públicos incorporados. La aplicación solo sirve esos archivos; no expone el SQL, las pruebas ni el código del servidor.

El despliegue ya tiene su base creada, su esquema aplicado y `AUTH_PEPPER` configurado como secreto de Worker. Para actualizarlo:

1. Define `CLOUDFLARE_API_TOKEN` en tu entorno con permiso Workers Scripts Write para la cuenta.
2. Ejecuta `npm run deploy`.

El script usa la API oficial de Cloudflare, conserva los secretos existentes y habilita registros y trazas. `cloudflare-deployment.json` contiene únicamente identificadores y configuración pública. Nunca subas el token de Cloudflare ni `AUTH_PEPPER` a GitHub. No cambies `AUTH_PEPPER` sin un plan para restablecer las contraseñas, porque las cuentas existentes dependen de él.

`schema.sql` contiene el esquema sin cuentas ni credenciales. `migrations/0002-username-login.sql` documenta el acceso con usuario y `migrations/0003-payment-confirmations.sql` añade las confirmaciones y versiones de pago a la base existente. `migrations/0004-designer-profiles.sql` añade las fotos de perfil y un índice por propietario. `migrations/0005-thumbnail-versions.sql` agrupa las imágenes por miniatura y conserva las portadas existentes como versión inicial. `migrations/0006-client-pricing.sql` añade las tarifas y etapas, agrupa clientes existentes y adopta la confirmación exclusiva del diseñador. Aplícala una sola vez antes de desplegar esta versión sobre una base existente. Los cambios futuros del esquema requieren una migración separada: publicar código no modifica la base automáticamente.

La copia abierta desde GitHub Pages redirige a la página oficial de Cloudflare para que las sesiones y las imágenes funcionen en el mismo dominio. Las actualizaciones en GitHub no se publican automáticamente: ejecuta el despliegue después de cambiar el código.


La migración `0007-half-finished-stage.sql` añade A MEDIAS (casi terminada), con un porcentaje independiente por cliente. La tarifa queda sin configurar hasta que Cris la elija.

