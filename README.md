# Lectura PWA (EPUB/PDF) — GitHub Pages Ready

Una PWA ligera para leer **EPUB** y **PDF** con:
- Biblioteca local (IndexedDB)
- Progreso guardado (EPUB CFI / PDF página)
- Instalación como app (manifest + service worker)
- Lectura en voz (SpeechSynthesis): **EPUB** lee el contenido visible (MVP)

## Publicar en GitHub Pages (sin build)
1) Sube el contenido de esta carpeta al **root** del repo (recomendado).
2) En GitHub: **Settings → Pages**
   - Source: Deploy from a branch
   - Branch: `main`
   - Folder: `/ (root)`
3) Abre:
`https://TUUSUARIO.github.io/TU_REPO/`

> Incluye `.nojekyll` y `404.html` para compatibilidad y fallback.

## Publicar con GitHub Actions (pro)
Este repo incluye un workflow en `.github/workflows/pages.yml`.
Solo debes:
- Settings → Pages → Source: **GitHub Actions**

## Desarrollo local
Sirve la carpeta con un servidor estático (no abras el HTML directo):

```bash
python3 -m http.server 8080
```

Luego abre:
`http://localhost:8080`

## Notas técnicas
- Este MVP usa **epub.js** y **pdf.js** desde CDN. La primera carga requiere internet; luego queda cacheado por el Service Worker.
- Para “offline total desde el primer uso”, añade las librerías al repo y cambia los `<script src=...>` del `index.html` a rutas locales.

## Estructura
- `index.html` UI
- `styles.css` estilos
- `app.js` lógica (IndexedDB, EPUB/PDF, progreso, TTS)
- `sw.js` service worker (cache + offline)
- `manifest.json` PWA
- `icons/` íconos
