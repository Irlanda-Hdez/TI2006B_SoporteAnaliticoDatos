# OT Consulting — Integración Calendar y Drive

## Instalar

1. Guarda un respaldo de tu `server.cjs` actual (fuera del repositorio) y revisa `git status`.
2. Extrae los archivos de este ZIP directamente en `Plataforma HR - Prototipo`, junto a `package.json`. Reemplaza `server.cjs` y `render.yaml`; conserva el resto de tu aplicación, incluyendo `assistant.js`, `index.html`, `app.js`, `styles.css`, `data.json` y `.env`. No hay nuevas dependencias npm.
3. Confirma que tu `.env` existente contiene `GEMINI_API_KEY`, `DEMO_PASSWORD`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI=http://127.0.0.1:3000/api/google/callback`. Nunca publiques estos valores ni archivos JSON de credenciales.
4. Ejecuta `node --test workspace.test.cjs` y `npm test` (si el repositorio contiene las pruebas originales). Después `npm start` y abre http://127.0.0.1:3000. No uses el HTML autónomo mediante file:// para OAuth.
5. Inicia sesión con la contraseña del prototipo. Abre Integraciones en el menú (o http://127.0.0.1:3000/workspace). Conecta Calendar y Drive por separado, con una cuenta agregada como usuario de prueba en Google Auth Platform. Acepta únicamente si reconoces la aplicación que configuraste. Prueba primero con datos y cuentas de demostración.
6. Calendar: consulta eventos, comprueba tu propia disponibilidad, crea una reunión de prueba sin invitados y comprueba que aparece en Google Calendar. Después prueba con un invitado de prueba que haya aceptado participar. Los calendarios no accesibles se muestran como desconocidos.
7. Drive: elige un proyecto, crea/abre su carpeta, vuelve a pulsar para verificar que se reutiliza y carga un archivo de prueba de hasta 2 MB. Consulta archivos. También puedes cargar y consultar evidencias por evaluación de habilidad.
8. Comprueba que Gemini sigue respondiendo consultas de negocio y que el resto de la plataforma funciona. Solo después sube los cambios a GitHub.

## Despliegue

El `render.yaml` mantiene el plan `free`. Verifica en Render que los tres valores OAuth estén configurados y que `GOOGLE_REDIRECT_URI` use tu dominio real seguido de `/api/google/callback`. La misma URI debe estar autorizada en el cliente OAuth de Google. No añadas secretos al YAML. Verifica también que `.env` y cualquier JSON de credenciales no se incluyan en Git. Desde la carpeta del prototipo, prepara explícitamente los archivos del parche:

```powershell
git add server.cjs google-workspace.cjs workspace.html workspace.js workspace-nav.js workspace.css workspace.test.cjs render.yaml LEEME-INTEGRACION.md
git status
git commit -m "Integrate Google Calendar and Drive via OAuth"
git push
```

Comprueba el estado Live y prueba desde el enlace de Render.

## Alcance y limitaciones

- Basado en el `server.cjs` corregido que ya se entregó y en la estructura de la versión HR v2 disponible. No se ha inspeccionado el repositorio remoto actual. El servidor inyecta un script pequeño en el HTML principal para añadir la navegación; no reemplaza los archivos originales de interfaz ni los cálculos.
- OAuth server-side, state de un solo uso, PKCE y tokens aislados por sesión. Los tokens solo permanecen en memoria durante la sesión de la aplicación. No se almacenan en el navegador ni se proporcionan a Gemini. Reinicios de Render y vencimiento de sesión obligan a reconectar; los archivos y eventos que ya existen en Google no se borran. Desconectar borra la conexión en la sesión, no revoca globalmente los permisos de Google. Revócalos desde la cuenta de Google si lo necesitas.
- Calendar usa `calendar.events` y `calendar.events.freebusy`; Drive usa `drive.file`. No hay acceso indiscriminado a archivos existentes, ni Google Picker en esta entrega. Los archivos se asocian por IDs en propiedades de Drive y no modifican los registros originales de HR. Las fechas de asignación se precargan; la creación de eventos y el envío de invitaciones se confirman manualmente. No se sincronizan automáticamente cambios de asignación.
- Las comprobaciones de duplicados reducen el riesgo, no garantizan unicidad global entre instancias o cuentas distintas. No se comparten archivos ni se cambian permisos automáticamente. Cada usuario autoriza sus propios recursos, que pueden diferir de los de sus compañeros.
- Gemini mantiene sus funciones existentes; no puede leer ni escribir en Calendar o Drive directamente en esta entrega. La ampliación del agente se realizará tras validar OAuth real y definir los permisos explícitos para transferir datos a Gemini.
- Se ejecutaron tres pruebas automatizadas con API simuladas, incluyendo regresión de Gemini, y las pruebas del motor de cálculo de HR v2. No se ejecutó `npm test` completo porque el archivo `server.test.cjs` del repositorio no estaba disponible; tampoco se verificó OAuth real, navegador o Render. Los endpoints sí utilizan las APIs reales en producción.
