# Korda

Reproductor de música de escritorio y móvil con estética de reproductor MP3 clásico, rueda de control circular, vista cassette con vúmetros estéreo y ecualizador de 5 bandas.

[![Release](https://img.shields.io/github/v/release/Fabricio-Cocconi/korda-music-player?display_name=tag)](https://github.com/Fabricio-Cocconi/korda-music-player/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
![Windows x64](https://img.shields.io/badge/Windows-x64-0078d4)
![Android 8.0+](https://img.shields.io/badge/Android-8.0%2B-3ddc84)

[Página oficial y descargas](https://korda-music-player.vercel.app) · [Descargar Windows (.zip)](https://github.com/Fabricio-Cocconi/korda-music-player/releases/latest) · [Descargar Android (.apk)](https://github.com/Fabricio-Cocconi/korda-music-player/releases/latest) · [Cafecito](https://cafecito.app/fabriciococconi)

![Interfaz de Korda](./docs/preview.png)

## Características

- **Rueda circular de 360°**: desplazamiento continuo por menús, control de volumen y bobinado de pista con respuesta sonora por Web Audio API y vibración háptica en Android.
- **Vista cassette y vúmetros estéreo L/R**: medición analógica en tiempo real de ambos canales, giro de carretes sincronizado y bobinado rápido desde el botón central (`T`).
- **Ecualizador de 5 bandas y espacialidad**: ajuste en 60 Hz, 230 Hz, 910 Hz, 3.6 kHz y 14 kHz con atenuación automática de pre-ganancia, limitador dinámico y modos `Studio`, `Hall` y `Orbit 8D`.
- **Reproducción online y local sin cuentas**: búsqueda directa de canciones, artistas y álbumes junto con radios 24/7, historial, listas de reproducción y biblioteca local en PC o teléfono (`FLAC`, `MP3`, `WAV`, `M4A`, `OGG`, `OPUS`).
- **Letras sincronizadas**: consulta automática en LRCLIB y lectura de etiquetas LRC embebidas.
- **Modos de ventana y personalización**: vista handheld vertical, vista expandida en escritorio, widget flotante **Mini-Deck** (`Ctrl+M`) y 7 acabados de chasis.
- **Aviso de actualizaciones**: comprobación contra GitHub Releases al iniciar (`.zip` en Windows y `.apk` en Android).

## Descarga e instalación

Puedes descargar las últimas compilaciones desde la [página web oficial](https://korda-music-player.vercel.app) o directamente en la sección de [Releases](https://github.com/Fabricio-Cocconi/korda-music-player/releases/latest):

- **Windows (x64):** descarga `Korda-Windows-x64.zip`, descomprímelo y ejecuta `Korda.exe`.
- **Android (8.0 o superior):** descarga `Korda-Android.apk` en tu teléfono y ábrelo para instalar.

## Atajos de teclado (Windows)

| Atajo | Acción |
| --- | --- |
| `↑` / `↓` / Rueda | Desplazar cursor, volumen o bobinado |
| `Enter` / `→` | Botón central (aceptar o alternar bobinado) |
| `Esc` / `←` / `Backspace` | `MENU` (volver atrás) |
| `Espacio` | Reproducir / Pausar |
| `[` / `]` | Pista anterior / siguiente |
| `T` | Abrir o cerrar vista Cassette |
| `Ctrl + M` | Alternar modo Mini-Deck flotante |
| `/` o `Ctrl + F` | Buscar música |

## Desarrollo y compilación

Requisitos: Node.js 20+ y, para generar el APK en local, Android SDK (API 36) con JDK 17+.

```bash
npm install
npm run dev           # Modo desarrollo (Vite + Electron)
npm test              # Pruebas automatizadas (Vitest)
npm run dist:win      # Empaquetado portable para Windows en release/Korda-win32-x64
npm run dist:android  # Compilación y firma del APK en release/Korda-Android.apk
```

## Estructura

```text
├── electron/   # Proceso principal, proxy HTTP de audio, catálogo y almacenamiento local
├── src/        # Interfaz React, motor Web Audio DSP, skins y puente para Android
├── android/    # Wrapper Android WebView + servidor local loopback y selector de archivos
├── shared/     # Tipos e interfaces compartidas
├── website/    # Landing page estática (publicada en Vercel)
└── tests/      # Suite de pruebas con Vitest
```

## Autor

**Fabricio Cocconi**  
Estudiante de Desarrollo de Software, Ciencia de Datos e Inteligencia Artificial.

- GitHub: [github.com/Fabricio-Cocconi](https://github.com/Fabricio-Cocconi)
- Contacto: `fabriciococconidev@gmail.com`
- Apoyo al proyecto: [cafecito.app/fabriciococconi](https://cafecito.app/fabriciococconi)

## Licencia

Distribuido bajo la licencia [MIT](./LICENSE). Las tipografías incluidas cuentan con su respectiva licencia SIL Open Font License 1.1 en [`licenses/`](./licenses).
