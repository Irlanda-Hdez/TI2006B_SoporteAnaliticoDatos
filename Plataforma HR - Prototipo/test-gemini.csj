
async function probarGemini() {
  const respuesta = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY
      },
      body: JSON.stringify({
        contents: [{
          parts: [{
            text: "Preséntate como OT Copilot, asistente estratégico de OT Consulting, en una frase."
          }]
        }]
      })
    }
  );

  const datos = await respuesta.json();

  if (!respuesta.ok) {
    console.error("Error:", datos.error?.message);
    return;
  }

  console.log("Conexión exitosa con Gemini");
  console.log(datos.candidates[0].content.parts
    .map(p => p.text || "").join(""));
}

probarGemini().catch(console.error);
