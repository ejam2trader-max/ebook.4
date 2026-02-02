Lectura PWA (MVP)
- Importa EPUB y PDF desde tu equipo.
- Guarda libros localmente en IndexedDB.
- PWA instalable (manifest + service worker).
- EPUB: paginado con epub.js.
- PDF: render con pdf.js.
- Progreso: se guarda automáticamente.
- Voz: SpeechSynthesis (EPUB lee el texto visible; PDF es limitado en este MVP).

Cómo correr en local
1) Usa un servidor estático (recomendado):
   - Python: python3 -m http.server 8080
   - Node: npx serve
2) Abre http://localhost:8080

Notas
- Primera carga requiere internet para cachear epub.js y pdf.js desde CDN. Luego funcionará offline.
- Para offline 100% desde el primer uso, “vende” (incluye) las librerías dentro del proyecto.
