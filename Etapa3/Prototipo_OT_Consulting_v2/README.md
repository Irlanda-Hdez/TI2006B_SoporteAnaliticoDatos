# Prototipo v2 – OT Consulting (base de datos enriquecida)

Este dashboard muestra la capacidad, los costos y los escenarios por proyecto. Usa la base `OT_Consulting_Base_Datos_Enriquecida.xlsx`.

## Archivos
- `dashboard_OT_Consulting_v2.html`: el prototipo. Se abre con doble clic en cualquier navegador.
- `generar_datos_v2.py`: lee la base enriquecida y vuelve a generar el dashboard. La base no se modifica.
- `plantilla_dashboard_v2.html`: el diseño del dashboard, sin datos.

## Cómo actualizarlo
1. Pon `OT_Consulting_Base_Datos_Enriquecida.xlsx` y `Catalogo_Habilidades.xlsx` en esta carpeta.
2. Ejecuta `python generar_datos_v2.py`.

## Qué hace
- **Parámetros movibles:** horas mensuales, carga administrativa, dedicaciones, ocupación facturable y margen objetivo. Todo lo marcado como SIM se recalcula con las mismas fórmulas del Excel, y se verificó que con los valores originales da los mismos resultados.
- **Original vs. SIM:** azul = dato original del caso; naranja = escenario simulado (no es un dato confirmado).
- **Sin datos personales:** solo se muestra el ID de cada colaborador.
