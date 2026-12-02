# OT Consulting | Google persistente (cuenta compartida de demostración)

## Antes de empezar
Este parche parte del ZIP OTC_Cerrar_Sesion y conserva el servidor, agente, formularios, datos y render.yaml existentes. No instala dependencias. Requiere que el parche de cierre de sesión esté instalado. Utiliza **únicamente una cuenta Gmail dedicada a datos ficticios**: cualquiera que conozca DEMO_PASSWORD tendrá acceso a los eventos y archivos autorizados de esa cuenta mediante la plataforma. No es una solución de permisos individuales ni es apropiada para una cuenta personal o información corporativa real.

## 1. Crear almacenamiento
1. En https://supabase.com/dashboard crea un proyecto Free nuevo, exclusivo para esta demostración (por ejemplo, `ot-consulting-demo`). Guarda la contraseña de PostgreSQL por separado; la app no la necesita.
2. En SQL Editor > New query, pega el contenido de `supabase-google.sql` y presiona Run. Si el proyecto tiene Data API deshabilitada, habilítala en Settings > Data API; debe exponer el esquema public. La tabla tiene RLS y no concede acceso a anon/authenticated.
3. En Project Settings > API Keys copia la **Secret key** (`sb_secret_…`); no uses la publishable key. También copia Project URL desde Connect o Data API. La clave secreta es privilegiada y no debe usarse en el navegador. No me envíes ninguna clave.
4. Agrega la cuenta Gmail de demostración a Usuarios de prueba de Google Auth Platform (Público). Los permisos existentes se mantienen; este modo también solicita `openid` y `email` para verificar la identidad autorizada.

## 2. Instalar localmente
Respalda tus archivos fuera del repositorio. Extrae este ZIP dentro de `Plataforma HR - Prototipo`. Reemplaza `google-workspace.cjs`, `workspace.js`, `workspace.html`, `workspace-nav.js`; agrega `google-token-store.cjs`, `google-persistence.test.cjs`, `supabase-google.sql` y este README. No reemplaces server.cjs ni elimines tu .env.

Genera una clave de cifrado aleatoria desde la terminal:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Agrega estas cinco variables a tu `.env`, con valores reales y sin comillas. Los valores siguientes son placeholders; conserva las variables Gemini y OAuth que ya existen.

```dotenv
GOOGLE_SHARED_MODE=true
GOOGLE_SHARED_ACCOUNT_EMAIL=correo-demo@gmail.com
SUPABASE_URL=https://tu-proyecto.supabase.co
SUPABASE_SECRET_KEY=TU_SECRET_KEY
GOOGLE_TOKEN_ENCRYPTION_KEY=TU_CLAVE_ALEATORIA
```

Mantén la clave de cifrado original de forma segura: cambiarla sin migrar la fila hace imposible descifrarla. No compartas `.env`, la clave Supabase ni los JSON OAuth. Si `GOOGLE_SHARED_MODE` falta o es false, se conserva el comportamiento por sesión anterior. Si es true pero Supabase falla, el acceso a Google falla de manera segura (no se sustituye por una sesión personal ni se borran datos). El resto de la aplicación permanece disponible.

## 3. Probar
```powershell
node --test google-persistence.test.cjs workspace.test.cjs agent-actions.test.cjs logout.test.cjs
npm start
```
Abre http://127.0.0.1:3000. Conecta ambas APIs usando la cuenta Gmail configurada. Las cuentas distintas se rechazan antes de guardar sus tokens. Cierra sesión e inicia de nuevo; deben permanecer conectadas. Reinicia Node y verifica otra vez. Desconecta manualmente Calendar: debe desaparecer para todos, sin eliminar Drive. Vuelve a conectarlo. Comprueba también Gemini. La prueba real de Google y Supabase debes realizarla en tu entorno.

## 4. Render
Solo después de verificar localmente, sube los ocho archivos de este parche con git add explícito (no .env ni respaldos). No necesitas crear un Blueprint nuevo ni modificar render.yaml. Añade las mismas cinco variables en Environment del servicio de Render, conservando sus credenciales OAuth y la URI HTTPS real. Guarda y despliega. Conecta Google una vez desde Render: los tokens locales y de producción se guardan por separado (se incluye la URI de redirección en el identificador de almacenamiento). Prueba cierre de sesión, reinicio y desconexión manual.

## Seguridad y limitaciones
- AES-256-GCM con IV aleatorio y autenticación del cifrado; la clave solo reside en el servidor. Los tokens se almacenan cifrados en Supabase, jamás en localStorage o Gemini. Se verifica el correo Gmail con Google UserInfo y email_verified. Los permisos se mantienen separados por servicio. Las actualizaciones incluyen control de versión para evitar sobrescribir una modificación concurrente.
- El botón Cerrar sesión mantiene la invalidación de sesión y cookie que ya existía. El almacenamiento persistente es independiente. Una operación ya enviada a Google podría finalizar aunque se cierre sesión.
- Desconectar un servicio elimina su vínculo del almacenamiento para todos; no revoca el consentimiento en Google. Para revocar los permisos visita https://myaccount.google.com/connections (puede afectar ambos servicios). Los eventos y archivos existentes no se borran.
- En OAuth externo En pruebas, los tokens de renovación de Calendar/Drive normalmente caducan a los siete días; revocaciones y cambios de seguridad también pueden obligar a reconectar. Supabase Free puede pausar proyectos de baja actividad durante siete días. Si se pausa, restaura el proyecto desde su panel. Si Render reinicia se debe volver a iniciar sesión en HR, pero no autorizar Google de nuevo mientras el token sea válido.
- No se centraliza la base de datos de recursos humanos. No hay roles individuales ni acceso corporativo de producción. La aplicación es de demostración con contraseña compartida. Los enlaces directos a Google siguen sujetos a las cuentas y permisos de Google del navegador.
- Pruebas automatizadas con respuestas controladas de Google y Supabase, no conexiones reales. Base local reconstruida con los últimos ZIP disponibles; no se consultó GitHub remoto.
