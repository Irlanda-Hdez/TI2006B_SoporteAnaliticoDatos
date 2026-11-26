import pandas as pd

colaboradores = pd.read_excel("Catalogo_Colaboradores.xlsx")
df = pd.DataFrame(colaboradores)

def crearcolumnas():
    df["SalarioDiario"] = df["Sueldo Neto Total"] / 160
    df["CostoInterno"] = df["Sueldo Neto IMSS"] + df["Sueldo Asimilados/Sindicato"]
    return

def Limpieza():
    df.drop(df.columns[0], axis=1, inplace=True)
    return

def estadisticasreferencia():
    SalarioPromedio = df["SalarioDiario"].mean()
    SueldoPromedio = df["Sueldo Neto IMSS"].mean()
    CompensacionPromedio = df["Sueldo Asimilados/Sindicato"].mean()
    CostoInternoPromedio = df["CostoInterno"].mean()

    return

def actualiza():
    df.to_excel("archivocambiado.xlsx", index=False)
    return

crearcolumnas()
Limpieza()
estadisticasreferencia()
actualiza()
