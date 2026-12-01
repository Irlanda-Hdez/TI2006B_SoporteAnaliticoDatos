# OT Consulting · HR Management
**Prototipo funcional de Lumina Consulting | v2.0 | Sandbox**

## Inicio rápido

**Para presentar:** abre `OT_Consulting_Prototipo.html` en Chrome o Edge. Es un archivo autónomo que contiene la interfaz, lógica y datos iniciales; no requiere dependencias ni internet. Si el navegador restringe archivos locales, utiliza el servidor local indicado abajo.

**Para editar:** abre la carpeta completa en Visual Studio Code. Desde la terminal, situada en esa carpeta, ejecuta:

```bash
python -m http.server 8000
```

En Windows también puedes usar `py -m http.server 8000` si `python` no se reconoce. Abre http://localhost:8000/ en el navegador. La versión modular lee `data.json` al iniciar, por lo que requiere un servidor HTTP local (también sirve Live Server de VS Code).

## Archivos

| Archivo | Función |
|---|---|
| index.html | Estructura HTML de la aplicación modular |
| styles.css | Tema claro, rojo corporativo, diseño responsivo |
| app.js | Navegación, vistas, tablas, KPIs y manejo del estado local |
| calculations.js | Motor de cálculo de capacidad, cobertura, nómina y rentabilidad |
| validations.js | Validaciones de asignaciones, horas y referencias de respaldos JSON |
| forms.js | Formularios, acciones, aprobaciones, importación CSV de horas y respaldos |
| bootstrap.js | Carga ordenada del JSON y los módulos JavaScript |
| data.json | Dataset ficticio inicial, editable |
| build.py | Regenera el HTML autónomo a partir de los archivos anteriores |
| OT_Consulting_Prototipo.html | Versión autónoma para presentar |
| test_engine.cjs | Pruebas automatizadas de lógica, opcionales con Node.js 18+ |
| README.md | Manual técnico y de uso |

## Datos y respaldos
La aplicación guarda los cambios en localStorage del navegador. Los datos de `data.json` solo son los datos iniciales: editar ese archivo no cambia automáticamente una sesión guardada. En Configuración > Restaurar JSON selecciona el archivo editado, o restablece los datos demo. La versión autónoma tiene los datos iniciales incrustados; para actualizarla tras editar código o datos ejecuta `python build.py`. La persistencia depende del navegador y del origen: las dos versiones pueden tener almacenamientos diferentes. Para mover cambios usa Configuración > Descargar JSON y Restaurar JSON. El JSON conserva registros operativos, no genera tablas analíticas.

Se eliminó completamente el módulo Exportación BI, incluyendo la interfaz y los generadores de Excel/CSV dimensionales. Se conserva la importación CSV de horas y su plantilla, que no forman parte de la exportación dimensional. No se ha modificado la lógica principal de los indicadores. El nuevo validador de respaldo verifica la estructura, IDs únicos, referencias, fechas y ciertos campos numéricos; no sustituye validación integral de producción.

## Guion de presentación
1. Resumen directivo: explica los siete KPIs y las alertas; cambia el mes.
2. Planeador: selecciona un proyecto, revisa sus requerimientos registrados y elige para cada consultor un subconjunto de habilidades y nivel mínimo; compara candidatos y confirma una asignación compatible. La asignación conserva esa selección; la cobertura del proyecto se calcula colectivamente entre el equipo.
3. Proyectos: registra requerimientos, condiciones comerciales y pronósticos.
4. Registro de horas: captura o importa CSV y aprueba registros.
5. Colaboradores y habilidades: registra una evaluación, revisa perfiles y costos con vigencia. Para ausencias, consulta Planeador > Capacidad y liberaciones.
6. Configuración: guarda o restaura un respaldo JSON.

## Alcance y reglas
- Los 7 KPIs aprobados se calculan desde el estado operativo. El resumen incluye también horas libres como contexto accionable.
- Cobertura: la estimación de plazas vigentes/futuras conserva las validaciones de rol, vigencia, disponibilidad diaria y capacidad; las habilidades se seleccionan por consultor desde los requisitos existentes del proyecto. La cobertura técnica real se calcula por habilidad entre el equipo asignado y distingue requisitos cubiertos, parcialmente cubiertos y sin cobertura. La cobertura de plazas es una estimación conservadora, no un optimizador global. La política inicial permite múltiples proyectos a gerentes, no a otros perfiles, salvo excepción documentada.
- Disponibilidad: personal elegible activo al corte con capacidad mensual libre y política de simultaneidad compatible; el planeador valida las fechas específicas. La distribución visual de estados muestra carga de trabajo mensual, no elegibilidad para simultaneidad. Las liberaciones son estimaciones de compromisos y no garantías.
- Capacidad: horas mensuales individuales repartidas entre los días hábiles del mes, menos ausencias/actividades internas registradas. Calendario lunes a viernes y festivos editables. Las horas planeadas mensuales se prorratean en el intervalo de cada asignación. Un modelo de turnos exactos queda para producción.
- Nómina: costo salarial sin overhead, prorrateado por vigencia y días hábiles; asignado como horas de proyecto hasta el límite de capacidad salarial diaria. La nómina no asignada incluye ausencias y actividades internas, no equivale a desperdicio. No se descuenta dos veces la carga indirecta.
- Costos: costo mensual integrado / horas de referencia individuales; overhead por vigencia. Se eligió 20% inicial conforme a las etapas 3 y 4 y al kick-off. Es editable (25% reproduce el supuesto de la versión Power BI). 176 horas mensuales como referencia inicial.
- Proyección de utilidad y margen: ingresos netos del contrato menos costos laborales integrados planeados y gastos directos. Precio fijo/paquete distribuido por meses del contrato; recurrente prorrateado por días hábiles; por hora según horas facturables planificadas y tarifa. No es utilidad contable ni ingreso reconocido/facturado. MXN únicamente en esta versión. Margen agregado ponderado por ingresos. El pronóstico mensual opcional suma costo laboral aprobado más gasto directo incurrido y estimación restante, con confirmación de cobertura de horas por el usuario. La desviación utiliza este pronóstico cuando existe; de lo contrario el plan. No hay verificación externa de la integridad de los partes de horas.
- Evaluaciones sin registro o vencidas no se consideran habilidad validada. Los hallazgos son del estado demo actual, no los 431 hallazgos de la base original.
- El periodo financiero inicial es noviembre de 2026. Corte operativo inicial 29/11/2026. El horizonte de planeación se inicia en octubre de 2026 y es configurable hacia adelante. Los resultados no tienen que coincidir con Power BI porque se usa un dataset ficticio independiente de 24 colaboradores.

## Pruebas y límites
Ejecuta `node test_engine.cjs` para comprobar sintaxis, validación de respaldo, nómina, precio fijo, costos históricos, cobertura, margen ponderado, disponibilidad, selección parcial de habilidades y cobertura colectiva del equipo. Estas pruebas usan los datos iniciales y casos focalizados del planeador. Se recorrieron las doce pantallas del HTML autónomo en Chromium mediante carga de su contenido y se verificó la descarga/restauración JSON. El entorno de pruebas bloqueó navegación directa a archivos locales y localhost, por lo que no se verificó la carga HTTP modular de extremo a extremo ni la persistencia entre sesiones en ese entorno. No se realizó una regresión exhaustiva de todos los formularios.

Es un prototipo funcional frontend de un solo usuario, no un sistema productivo ni una modificación directa del sistema existente. Los controles de aprobación son demostrativos y no representan autenticación o RBAC real. No hay backend, auditoría inviolable, sincronización multiusuario, migración de datos reales, API, integración Google Workspace, facturación contable, módulo de activos, ni importación nativa XLSX de horas (sí CSV). Para producción se requieren un backend con base relacional, permisos efectivos, cifrado, control de concurrencia, auditoría y pruebas de aceptación del socio formador. No se deben introducir datos personales o salarios reales. Los cálculos son aproximaciones que deberán ser aprobadas por dirección. Los datos demo incluyen algunas evaluaciones vencidas y brechas para mostrar las alertas. El color corporativo se propuso en rojo #B91C1C (no se dispone del design system original).
