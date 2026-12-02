# OT Consulting — Agente operativo y colaborativo

Parche para la versión con Google Workspace instalada (OTC_Google_Workspace_Integracion.zip). No reemplaza app.js, forms.js, assistant.js, index.html, styles.css, data.json, las integraciones de Workspace ni sus credenciales.

## Instalación local

1. En la carpeta `Plataforma HR - Prototipo`, conserva una copia de tu `server.cjs` anterior (fuera del repositorio) y realiza un respaldo de los datos desde Configuración.
2. Detén el servidor (`Ctrl+C`). Copia `server.cjs` (reemplazar), `agent-actions.cjs`, `agent-actions.js`, `agent-actions.css`, `agent-actions.test.cjs` y este documento (nuevos) a la raíz de la carpeta del prototipo. No borres ningún otro archivo. El módulo `google-workspace.cjs` debe estar presente, instalado con el parche anterior.
3. No cambies `.env`: el agente usa `GEMINI_API_KEY` y las conexiones OAuth existentes. No agregues nuevas credenciales a Git.
4. Ejecuta `node --test agent-actions.test.cjs workspace.test.cjs`. Si tienes `test_engine.cjs`, ejecuta `node test_engine.cjs`. Para la suite original, ejecuta también `npm test` si `server.test.cjs` está disponible.
5. Ejecuta `npm start`, abre `http://127.0.0.1:3000` e inicia sesión. Actualiza con Ctrl+F5. Aparecerá **Acciones con IA** en el menú lateral; el asistente de análisis existente permanece intacto. Reconecta Calendar y Drive desde Integraciones si es necesario después del reinicio.

## Pruebas reales sugeridas

- Habilidades: «Registra PL/SQL para el consultor 5, nivel avanzado, con fecha 2026-12-02». Revisa el ID, la habilidad, nivel y fecha. Completa el responsable; guarda como Pendiente. Verifica el historial de habilidades y la bitácora. Si Python existe en tu catálogo actual, usa Python en lugar de PL/SQL. Si no existe, primero agrégala desde Catálogos. El agente no crea habilidades de catálogo ni valida certificaciones automáticamente.
- Horas: «Registra 2 horas de capacitación para consultor 5 el 2 de diciembre de 2026, 0 facturables». Revisa y guarda pendiente; el formulario original valida el registro y posibles duplicados.
- Asignación: «Prepara un borrador de asignación del consultor 5 al proyecto Hosting eBS». Completa rol, fechas, horas, tarifa y demás datos necesarios. No se confirma automáticamente; valida disponibilidad y requisitos en el Planeador antes de aprobar.
- Calendar: «¿Qué reuniones tengo esta semana?» (solo próximos 30 días, hasta 50 resultados). «¿Estoy disponible mañana de 10 a 11?» Consulta el calendario principal; otros calendarios requieren correos y acceso autorizado. «Crea una reunión de prueba mañana de 10 a 11, sin invitados». Revisa los datos y confirma; verifica en Google Calendar. Si agregas correos se enviarán invitaciones.
- Drive: «¿Qué documentos tiene Hosting eBS?» o «Crea la carpeta de Hosting eBS». Selecciona el proyecto si falta. Confirma creación; verifica en Google Drive. Usa «Sube una evidencia de la evaluación de PL/SQL del consultor 5» y selecciona la evaluación exacta y un archivo permitido de hasta 2 MB; la evidencia se asocia por ID de evaluación en Drive.

## Diseño y seguridad

Gemini propone una sola acción estructurada por solicitud mediante la API real. El servidor valida los tipos e IDs; no ejecuta herramientas de escritura en la fase de propuesta. El usuario revisa y guarda desde los formularios originales o confirma las operaciones de Google. Los formularios existentes conservan la validación y bitácora. Las consultas de Calendar y Drive se presentan como resultados directos de sus APIs, sin enviar su contenido a Gemini. El agente recibe solo la instrucción y un catálogo de demostración reducido; no incluye salarios, nombres personales de empleados, archivos, tokens OAuth ni credenciales. No introducir datos reales en esta demo. Una instrucción puede incluir datos que el usuario teclee; la pantalla solicita autorización y advierte al respecto. El endpoint comparte el límite de consultas del chat analítico. No hay permisos corporativos por usuario, base central, ni historial conversacional para esta modalidad; completa los datos faltantes en el formulario o formula otra instrucción completa. Los tokens OAuth se conservan solo durante la sesión según la arquitectura existente. El almacenamiento de HR sigue siendo local al navegador. El registro de evaluación pendiente no cuenta automáticamente como habilidad validada. Las acciones de Google necesitan permisos y confirmación; no borran archivos ni comparten documentos. Los resultados de Google no se resumen con otra llamada a Gemini, para ahorrar cuota y evitar transferir datos externos.

## Verificación realizada

- Node.js: 3 casos nuevos de agente y 3 casos de Workspace aprobados con respuestas de API controladas (6/6). Incluyen validación de propuestas, sesión, origen, cuotas, privacidad, OAuth, Calendar, Drive y chat analítico.
- Motor original: `node test_engine.cjs` aprobado sobre la versión base disponible.
- Sintaxis del nuevo JavaScript comprobada con `node --check`. El navegador automatizado no pudo navegar a localhost por una restricción del entorno; la prueba visual y de formularios queda pendiente en tu computadora. No se probaron llamadas reales a Google/Gemini con tus claves. El archivo original `server.test.cjs` de tu repositorio no estaba disponible para ejecutar sus pruebas.

## Publicar cuando las pruebas funcionen

No se requiere cambiar el Blueprint, configurar otra API ni modificar las variables de Render. Revisa `git status`, verifica que no se incluyan secretos o respaldos, y agrega exclusivamente los archivos del parche:

```
git add server.cjs agent-actions.cjs agent-actions.js agent-actions.css agent-actions.test.cjs LEEME-AGENTE.md
git commit -m "Add confirmed AI operational and Workspace actions"
git push
```

Si todavía no subiste el parche de Workspace anterior, también debes agregar sus archivos y la configuración `render.yaml` sin secretos. Comprueba que el despliegue esté Live y vuelve a conectar Google desde el dominio de Render. No compartas claves ni archivos OAuth.
