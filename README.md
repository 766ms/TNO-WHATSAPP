# TNOCOLOMBIA – Envío de mensajes por WhatsApp (Distribución)

Paquete compilado en modo carpeta (`--onedir`) listo para instalar dentro de **`Forms\`** en equipos con **Windows 10 / 11 o Windows Server 2016–2022 (64 bits)**.

## Contenido del paquete

- **`TnocolombiaWhatsApp/`**:
  - `TnocolombiaWhatsApp.exe` — ejecutable principal (con icono personalizado `TNO.ico` integrado).
  - `_internal/` — librerías, interfaz web, icono y certificados SSL (`certifi`). **Debe ir siempre junto al `.exe`.**
- **`TnocolombiaWhatsApp.zip`** — versión comprimida lista para descargar y descomprimir en otros PCs.

> Este repositorio contiene **únicamente** la distribución compilada (sin código fuente ni credenciales). La configuración de cada equipo se guarda cifrada localmente en `%APPDATA%\TnocolombiaWhatsApp\db_config.bin`.

## Instalación en un PC de producción (`Forms\`)

1. Descarga `TnocolombiaWhatsApp.zip` (o clona este repositorio) y extrae la carpeta **`TnocolombiaWhatsApp`** dentro de **`Forms\`**.
   - **Opción recomendada:** `Forms\TnocolombiaWhatsApp\TnocolombiaWhatsApp.exe` (junto a `Forms\TnocolombiaWhatsApp\_internal\`).
   - **Si tu sistema exige el `.exe` directo en `Forms\`:** copia `TnocolombiaWhatsApp.exe` y `_internal\` juntos directamente dentro de `Forms\`.
2. Verifica que exista la carpeta `C:\RECIBOS` (donde el sistema de facturación guarda los PDFs).
3. Abre `TnocolombiaWhatsApp.exe` por primera vez:
   - Si Windows SmartScreen muestra un aviso la primera vez, pulsa **Más información → Ejecutar de todas formas**.
   - En la ventana de **Configurar conexión SQL Server y Webhook** (`⚙️`):
     - Configura **Modo ODBC** (local) o **Modo Manual** (`IP + Puerto 1433` en red), usuario SQL, contraseña y base de datos (`TNOCOLOMBIA`).
     - Escribe el **Nombre del negocio** y pulsa **Sincronizar Webhook** y **Diagnosticar conexión**.
     - Pulsa **Guardar y conectar**.

## Modos de ejecución

- **Ventana visual (por defecto):**
  ```bat
  TnocolombiaWhatsApp.exe
  ```
  Abre la interfaz con vista previa del mensaje y del PDF; nunca envía sin confirmación manual.

- **Envío automático sin ventana (para invocar desde el ERP / sistema externo):**
  ```bat
  TnocolombiaWhatsApp.exe --auto
  ```
  También admite `--enviar` y `--archivo "C:\ruta\al\documento.pdf"`. Lee el último registro de `dbo.Mae_sucursal WITH (NOLOCK)`, envía el último PDF de `C:\RECIBOS`, registra el resultado en `dbo.mensajes` y `diagnostico.log`, y termina con código `0` (éxito) o `1` (error).

## Requisitos del equipo destino

- Windows 10 / 11 o Windows Server 2016+ (**64 bits / x64**).
- **Microsoft Edge WebView2 Runtime (x64)** (preinstalado en Windows 10/11 modernos).
- Acceso a SQL Server (`TNOCOLOMBIA`, Autenticación Mixta y TCP/IP `1433`) y salida HTTPS (`443`) hacia el Webhook en Vercel.

## Diagnóstico y soporte

El registro técnico (sin contraseñas ni tokens) se crea automáticamente en `diagnostico.log` junto a `TnocolombiaWhatsApp.exe` (o en `%APPDATA%\TnocolombiaWhatsApp\diagnostico.log` si `Forms\` es de solo lectura).
