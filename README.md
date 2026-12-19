# DMExpress

Demo de tienda online de ropa hecha con HTML, CSS, Bootstrap 5.3 y JavaScript ES modules.

## Ejecutar

En Windows, ejecuta `start-local.ps1` desde PowerShell. El script inicia un servidor estático en `http://127.0.0.1:5500` y abre la tienda en el navegador. Este origen coincide con el permitido en CORS de la API. Detén el servidor con `Ctrl+C`.

En Visual Studio Code, abre la carpeta del proyecto y ejecuta la tarea **Iniciar DMExpress** con `Ctrl+Shift+B`. La tarea inicia el servidor y abre la tienda en el navegador; detén el servidor desde la terminal de la tarea con `Ctrl+C`.

Si PowerShell bloquea la ejecución del script por la política de ejecución, usa este comando desde la carpeta del proyecto:

```powershell
powershell -ExecutionPolicy Bypass -File .\start-local.ps1
```

Los módulos ES no funcionan correctamente si se abre el HTML directamente con `file://`.

Para publicar y habilitar CORS en el servidor IIS de la API, sigue [docs/CONFIGURAR-CORS-IIS.md](docs/CONFIGURAR-CORS-IIS.md).

## Catálogo y API

La URL base y el contexto de empresa están en `js/services/api.js`. El catálogo consulta por POST los endpoints `api/Product/store-estab-tipoex` (productos, precios, imágenes y stock) y `api/Category/ListaTotalItem` (categorías). La consulta de productos pagina los resultados con 48 elementos por página.

El carrito se guarda en el navegador bajo la clave `dmexpress-cart` de `localStorage`. El botón de compra muestra un aviso porque todavía no hay un servicio de pagos conectado.
