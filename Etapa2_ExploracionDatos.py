# Exploración de Datos

# ============================================================================
# 00 | Librerías del análisis inicial
import pandas as pd
import matplotlib.pyplot as plt

# ============================================================================
# 01 | Carga del catálogo de colaboradores y vista previa
# Cargar el archivo de Excel
df = pd.read_excel('Catalogo_Colaboradores.xlsx')

# Mostrar las primeras 5 filas
display(df.head())



# ============================================================================
# 02 | Inspección de estructura y valores nulos
# Obtener información general de los tipos de datos y valores no nulos
print("=== Información general de las columnas ===")
df.info()

# Mostrar el total de nulos por columna ordenados de mayor a menor
print("\n=== Cantidad de valores nulos por columna ===")
nulos_por_columna = df.isnull().sum()
display(nulos_por_columna[nulos_por_columna > 0])

# ============================================================================
# 03 | Distribución de estatus, nómina, departamento y puesto
#Distribución de variables
excluir_en_descriptivos = {"", "PENDIENTE", "NO APLICA", "N/A", "NA", "NAN", "NONE"}

def distribucion_definida(columna, max_categorias=20):
    if columna not in df.columns:
        print(f"No se encontró '{columna}'")
        return
    serie = df[columna].astype("string").str.strip()
    serie = serie[serie.notna() & ~serie.str.upper().isin(excluir_en_descriptivos)]
    print(f"\n{columna} — distribución de categorías registradas:")
    display(serie.value_counts().head(max_categorias).rename_axis(columna)
            .reset_index(name="Colaboradores"))

for variable in ["Estatus", "Tipo Nómina", "Departamento", "Puesto"]:
    distribucion_definida(variable, max_categorias=15)

#  ============================================================================
# 04 | Incorporaciones registradas por año
# La fecha de incorporación permite observar la evolución de incorporaciones registradas,
# y los montos agregados permiten describir su distribución. No se publican salarios individuales
# ni cruces que puedan identificar fácilmente a personas.

if "Fecha Incorporación" in df.columns:
    fechas = pd.to_datetime(df["Fecha Incorporación"], errors="coerce")
    incorporaciones = fechas.dt.year.dropna().astype(int).value_counts().sort_index()
    display(incorporaciones.rename_axis("Año de incorporación").reset_index(name="Registros"))
    if not incorporaciones.empty:
        incorporaciones.plot(kind="bar", figsize=(9, 4), title="Incorporaciones registradas por año")
        plt.ylabel("Número de registros")
        plt.xlabel("Año")
        plt.tight_layout()
        plt.show()

# ============================================================================
# 05 | Resumen agregado de salarios
# Inicialización de montos con las columnas del DataFrame original
columnas_monetarias = ["Sueldo Neto Total", "Sueldo Total Integrado"]
montos = pd.DataFrame(index=df.index)
for columna in columnas_monetarias:
    if columna in df.columns:
        montos[columna] = df[columna]

if all(c in montos.columns for c in ["Sueldo Neto Total", "Sueldo Total Integrado"]):
    print("\nResumen agregado de los dos importes registrados:")
    display(montos[["Sueldo Neto Total", "Sueldo Total Integrado"]]
            .describe().loc[["count", "mean", "50%", "min", "max"]].round(2))
    ambos = montos[["Sueldo Neto Total", "Sueldo Total Integrado"]].dropna()
    if not ambos.empty:
        diferencia = ambos["Sueldo Total Integrado"] - ambos["Sueldo Neto Total"]
        print(f"Diferencia registrada entre total integrado y neto: "
              f"mediana ${diferencia.median():,.2f}; promedio ${diferencia.mean():,.2f}")
        print("Nota: la diferencia de estas dos columnas no representa necesariamente "
              "todos los costos administrativos de la empresa.")

# ============================================================================
# 06 | Notas y hallazgos de la exploración inicial
# Incorporaciones por año:

# Se observa un crecimiento en las incorporaciones desde el año 2003, alcanzando picos importantes de registros entre los años 2024 (20 colaboradores), 2025 (20 colaboradores) y 2026 (15 colaboradores).
# La gráfica de barras muestra visualmente esta tendencia de contratación.
# Resumen de importes salariales (Sueldo Neto Total vs. Sueldo Total Integrado):

# Sueldo Neto Total: La media de los sueldos netos es de 35,048.82, con una mediana (50%) de 35,048.82, con una mediana (50%) de 38,500.00.
# Sueldo Total Integrado: La media del sueldo integrado asciende a $42,004.55, con una mediana de 42,004.55, con una mediana de 45,742.87.
# Diferencia entre ambos importes: La mediana de la diferencia es de 5,734.57 y la diferencia promedio es de 5,734.57 y la diferencia promedio es de 6,955.73.

# ============================================================================
# 07 | Importación y revisión del resto de archivos Excel
import pandas as pd
import os

archivos_adicionales = [
    'Catalogo_Clientes.xlsx',
    'Matriz_Habilidades.xlsx',
    'Sueldos_Salarios_OTC.xlsx',
    'Catalogo_Departamentos.xlsx',
    'Inversion_Activos_OTC.xlsx',
    'Catalogo_Roles.xlsx',
    'Catalogo_Habilidades.xlsx',
    'Catalogo_Activos.xlsx',
    'Asignaciones_Colaboradores.xlsx'
]

diccionario_dfs = {}

for archivo in archivos_adicionales:
    ruta = f'/content/{archivo}'
    if os.path.exists(ruta):
        try:
            df_temp = pd.read_excel(ruta)
            diccionario_dfs[archivo] = df_temp
            print(f"\n{'='*50}")
            print(f"Archivo: {archivo}")
            print(f"Dimensiones: {df_temp.shape[0]} filas, {df_temp.shape[1]} columnas")
            print(f"Columnas: {list(df_temp.columns)}")
            print(f"{'='*50}")
            display(df_temp.head(3))
        except Exception as e:
            print(f"Error al leer {archivo}: {e}")
    else:
        print(f"No se encontró el archivo: {archivo}")

# ============================================================================
#  Análisis de Correlación entre Habilidades y Salarios

# ============================================================================
# 09 | Correlación entre habilidades y salarios
import pandas as pd
import numpy as np
import seaborn as sns
import matplotlib.pyplot as plt

# 1. Cargar las fuentes necesarias
df_habilidades = pd.read_excel('Matriz_Habilidades.xlsx')
# Usamos Catalogo_Colaboradores por tener el set completo y limpio de salarios
df_salarios = pd.read_excel('Catalogo_Colaboradores.xlsx')[['ID', 'Sueldo Neto Total', 'Sueldo Total Integrado']]

# 2. Homologar llaves de cruce y unir dataframes
df_habilidades = df_habilidades.rename(columns={'ID Colaborador': 'ID'})
df_fusion = pd.merge(df_habilidades, df_salarios, on='ID', how='inner')

# 3. Mapear niveles jerárquicos de habilidad a valores numéricos
mapeo_niveles = {
    'Básico': 1,
    'Intermedio': 2,
    'Avanzado': 3,
    'Experto': 4
}

# Identificar columnas de habilidades (comienzan con H o S seguido de dígitos)
columnas_habilidades = [col for col in df_habilidades.columns if col.startswith('H0') or col.startswith('S0')]

# Crear una copia para manipulación numérica
df_numerico = df_fusion.copy()
for col in columnas_habilidades:
    df_numerico[col] = df_numerico[col].map(mapeo_niveles).fillna(0)

# 4. Calcular la correlación de Pearson entre habilidades y salarios
correlaciones_neto = {}
correlaciones_integrado = {}

for col in columnas_habilidades:
    # Solo calculamos si hay variación en la habilidad (no todos ceros)
    if df_numerico[col].std() > 0:
        corr_neto = df_numerico[col].corr(df_numerico['Sueldo Neto Total'])
        corr_int = df_numerico[col].corr(df_numerico['Sueldo Total Integrado'])
        correlaciones_neto[col] = corr_neto
        correlaciones_integrado[col] = corr_int

# Convertir a DataFrame para facilitar la visualización
df_corr = pd.DataFrame({
    'Habilidad': correlaciones_neto.keys(),
    'Corr_Sueldo_Neto': correlaciones_neto.values(),
    'Corr_Sueldo_Integrado': correlaciones_integrado.values()
})

# Obtener las 15 habilidades con mayor correlación positiva con el Sueldo Neto
top_correlaciones = df_corr.sort_values(by='Corr_Sueldo_Neto', ascending=False).head(15)

print("=== Top 15 Habilidades con mayor correlación con el Sueldo Neto Total ===")
display(top_correlaciones)

# 5. Visualización gráfica de las correlaciones más significativas
plt.figure(figsize=(10, 6))
sns.barplot(
    data=top_correlaciones,
    y='Habilidad',
    x='Corr_Sueldo_Neto',
    palette='viridis',
    hue='Habilidad',
    legend=False
)
plt.title('Top 15 Habilidades Asociadas a Mayores Niveles Salariales (Correlación)')
plt.xlabel('Coeficiente de Correlación de Pearson')
plt.ylabel('Código de Habilidad')
plt.grid(axis='x', linestyle='--', alpha=0.7)
plt.tight_layout()
plt.show()

# ============================================================================
# 10 | Interpretación de correlaciones 
# Gestión de Proyectos (H0029 - PRJ): Es la habilidad técnica con la correlación más alta con el salario, con un coeficiente de 0.28 en Sueldo Neto y 0.31 en Sueldo Total Integrado. Esto indica que los roles de gestión o con competencias en dirección de proyectos son los mejor remunerados en la organización.

# Habilidades Financieras Especializadas (H0003 - FSG, H0002 - GL, H0005 - CE, H0006 - FA): Módulos de Oracle como Financial Statement Generator (FSG) (0.26), General Ledger (GL) (0.17) y Cash Management (CE) (~0.15) muestran una correlación positiva moderada, lo que demuestra un alto valor de mercado para los consultores financieros de Oracle.

# Certificaciones y Soft Skills (S0002 - CERTIFICADO ORACLE, S0001 - NIVEL DE INGLES):

# Contar con un Certificado Oracle presenta una correlación destacada de 0.18 en Sueldo Neto y 0.21 en Sueldo Total Integrado.
# El Nivel de Inglés se asocia también positivamente con el salario (~0.15).
# Módulos Operativos de Soporte: Módulos como Receivables (AR), Oracle EBS general y Payables (AP) tienen relaciones positivas más sutiles (de 0.08 a 0.11), indicando que aportan valor al perfil pero tienen un peso ligeramente menor que el liderazgo técnico o de proyectos.

# ============================================================================
# 11 | Distribución de colaboradores por proyecto
import pandas as pd
import matplotlib.pyplot as plt
import seaborn as sns
import os

ruta_asignaciones = 'Asignaciones_Colaboradores.xlsx'

if os.path.exists(ruta_asignaciones):
    # Cargar datos de asignaciones
    df_asig = pd.read_excel(ruta_asignaciones)

    # Encontrar las columnas adecuadas para Colaborador y Proyecto
    # Buscamos columnas que contengan 'Proyecto' y 'Colaborador' o 'ID'
    col_proyecto = [c for c in df_asig.columns if 'proy' in c.lower() or 'nombre' in c.lower() and 'proy' in c.lower()]
    col_colab = [c for c in df_asig.columns if 'colab' in c.lower() or 'id' in c.lower()]

    # Ajuste automático según las columnas reales del archivo detectadas previamente
    # Columnas observadas en el log del sistema para este archivo:
    # ['ID Colaborador', 'Nombre Colaborador', 'Proyecto', 'Estatus', 'Fecha Inicio', ...]
    p_col = 'Proyecto' if 'Proyecto' in df_asig.columns else (col_proyecto[0] if col_proyecto else df_asig.columns[2])
    c_col = 'ID Colaborador' if 'ID Colaborador' in df_asig.columns else (col_colab[0] if col_colab else df_asig.columns[0])

    # Contar colaboradores únicos por proyecto
    colab_por_proyecto = df_asig.groupby(p_col)[c_col].nunique().sort_values(ascending=False).reset_index()
    colab_por_proyecto.columns = ['Proyecto', 'Colaboradores Únicos']

    print("=== Distribución de Colaboradores Únicos por Proyecto ===")
    display(colab_por_proyecto)

    # Generar la gráfica de distribución
    plt.figure(figsize=(12, 6))
    sns.barplot(
        data=colab_por_proyecto,
        x='Colaboradores Únicos',
        y='Proyecto',
        palette='mako',
        hue='Proyecto',
        legend=False
    )
    plt.title('Número de Colaboradores Únicos Asignados por Proyecto')
    plt.xlabel('Cantidad de Colaboradores')
    plt.ylabel('Proyecto')
    plt.grid(axis='x', linestyle='--', alpha=0.7)
    plt.tight_layout()
    plt.show()
else:
    print(f"No se encontró el archivo {ruta_asignaciones} en la ruta actual.")

# ============================================================================
# 12 | Filtrado de proyectos por fechas de inicio y fin
import pandas as pd

ruta_clientes = 'Catalogo_Clientes.xlsx'

if os.path.exists(ruta_clientes):
    df_clientes = pd.read_excel(ruta_clientes)

    # Asegurar la conversión de las columnas de fechas
    df_clientes['Fecha Inicio'] = pd.to_datetime(df_clientes['Fecha Inicio'], errors='coerce')
    df_clientes['Fecha Fin'] = pd.to_datetime(df_clientes['Fecha Fin'], errors='coerce')

    # Seleccionar columnas relevantes para el análisis de vigencia
    columnas_interes = ['Cliente', 'Proyecto', 'Fecha Inicio', 'Fecha Fin', 'Estatus Proyecto', 'PM OTC']
    df_proyectos_fechas = df_clientes[columnas_interes].copy()

    # Ordenar por fecha de inicio para mejor visualización
    df_proyectos_fechas = df_proyectos_fechas.sort_values(by='Fecha Inicio', ascending=True)

    print("=== Catálogo de Proyectos con su Rango de Fechas ===")
    display(df_proyectos_fechas)

    # Filtrar proyectos que están vigentes actualmente (considerando la fecha actual de ejecución)
    hoy = pd.Timestamp.now()
    proyectos_activos_hoy = df_proyectos_fechas[
        (df_proyectos_fechas['Fecha Inicio'] <= hoy) &
        ((df_proyectos_fechas['Fecha Fin'] >= hoy) | (df_proyectos_fechas['Fecha Fin'].isna()))
    ]

    print(f"\n=== Proyectos Activos Hoy ({hoy.strftime('%Y-%m-%d')}) ===")
    display(proyectos_activos_hoy)
else:
    print(f"No se encontró el archivo {ruta_clientes}.")

# ============================================================================
# 14 | Notas sobre proyectos y costos 
# Soporte DBA (Fanosa): Activo desde el 01-01-2021 (sin fecha de fin registrada).
# Hosting eBS (Novocast): Registrado desde el 01-01-2023.
# Soporte Oracle Cloud (CITI): Vigente desde el 01-06-2025.
# Migración eBs (Allegion): Iniciado el 13-10-2026 y proyectado hasta el 30-10-2028.
# Existen varios proyectos que no tienen asignadas fechas explícitas de inicio o fin en el catálogo maestro (por ejemplo, AMS Manufactura, Asignación indefinida, etc.).

# ============================================================================
# 15 | Cálculo del costo de nómina por proyecto
import pandas as pd
import matplotlib.pyplot as plt
import seaborn as sns
import os

ruta_asig = 'Asignaciones_Colaboradores.xlsx'
ruta_colab = 'Catalogo_Colaboradores.xlsx'

if os.path.exists(ruta_asig) and os.path.exists(ruta_colab):
    df_asig = pd.read_excel(ruta_asig)
    df_colab = pd.read_excel(ruta_colab)[['ID', 'Sueldo Neto Total', 'Sueldo Total Integrado']]

    # Renombrar para asegurar el cruce exacto
    df_asig_renamed = df_asig.rename(columns={'ID Colaborador': 'ID'})

    # Unir asignaciones con salarios
    df_costos_asig = pd.merge(df_asig_renamed, df_colab, on='ID', how='inner')

    # Agrupar por Proyecto y sumar los sueldos
    resumen_costos = df_costos_asig.groupby('Proyecto')[['Sueldo Neto Total', 'Sueldo Total Integrado']].sum().reset_index()
    resumen_costos = resumen_costos.sort_values(by='Sueldo Total Integrado', ascending=False)

    print("=== Costo Mensual de Nómina por Proyecto ===")
    display(resumen_costos.style.format({
        'Sueldo Neto Total': '${:,.2f}',
        'Sueldo Total Integrado': '${:,.2f}'
    }))

    # Visualizar distribución de costos integrados por proyecto
    plt.figure(figsize=(12, 6))
    sns.barplot(
        data=resumen_costos,
        x='Sueldo Total Integrado',
        y='Proyecto',
        palette='crest',
        hue='Proyecto',
        legend=False
    )
    plt.title('Costo Mensual de Nómina (Sueldo Total Integrado) por Proyecto')
    plt.xlabel('Costo Total Integrado Mensual (MXN)')
    plt.ylabel('Proyecto')
    plt.grid(axis='x', linestyle='--', alpha=0.7)
    plt.tight_layout()
    plt.show()
else:
    print("No se encontraron los archivos necesarios para realizar el cruce de costos.")

# ============================================================================
# 16 | Interpretación del costo de nómina por proyecto 
# Resumen de Costos de Nómina por Proyecto
# De los colaboradores cruzados con asignaciones activas, la inversión mensual (en MXN) se distribuye de la siguiente forma:

# Asignación Indefinida:
# Sueldo Neto Total: $1,025,337.57 * **Sueldo Total Integrado:** **$$1,025,337.57 * **Sueldo Total Integrado:** **$1,319,330.43**
# Nota: Representa el costo más alto debido al volumen de colaboradores asignados de forma general.
# Soporte AMS Manufacta:
# Sueldo Neto Total: $282,388.56 * **Sueldo Total Integrado:** **$$282,388.56 * **Sueldo Total Integrado:** **$318,535.35**
# Marazzi:
# Sueldo Neto Total: $168,677.76 * **Sueldo Total Integrado:** **$$168,677.76 * **Sueldo Total Integrado:** **$222,848.98**
# Migración eBs:
# Sueldo Neto Total: $150,049.34 * **Sueldo Total Integrado:** **$$150,049.34 * **Sueldo Total Integrado:** **$164,929.26**
# Observaciones Clave
# Impacto de la Carga Social e Impuestos: Al comparar el Sueldo Neto Total contra el Sueldo Total Integrado, observamos con claridad el incremento que representan los costos patronales e impuestos asociados (como las cuotas IMSS o comisiones de nómina) por cada frente de trabajo.
# La gráfica de barras generada en el cuaderno ilustra visualmente la magnitud de este gasto mensual por proyecto, lo cual es útil para comparaciones de presupuesto.
