# 📖 Visualizador PDF tipo Flipbook

Visor de archivos PDF con presentación de **libro animado (flipbook)**: las
páginas se voltean con una animación realista acompañada de **sonido de hoja**,
sobre un diseño limpio con herramientas básicas.

## ✨ Características

- **Animación de paso de página** realista (StPageFlip).
- **Sonido de hoja** sintetizado en el navegador (Web Audio API, sin archivos
  externos) que se puede silenciar.
- **Herramientas básicas**: anterior/siguiente, ir a página, acercar/alejar,
  pantalla completa y abrir archivo.
- **Arrastrar y soltar** el PDF, o seleccionarlo con un clic.
- **Atajos de teclado**: ← / → para pasar página, `+` / `-` para el zoom.
- Diseño **responsivo** y limpio.
- 100% en el navegador: el PDF **no se sube a ningún servidor**.

## 🚀 Uso

Al ser una página estática, basta con servir la carpeta con cualquier servidor
web (necesario para que el *worker* de PDF.js funcione correctamente):

```bash
# Opción 1: Python
python3 -m http.server 8000

# Opción 2: Node
npx serve .
```

Luego abre `http://localhost:8000` en el navegador y carga un PDF.

> Abrir `index.html` directamente con `file://` puede fallar por las políticas
> de seguridad del navegador; se recomienda usar un servidor local.

## 🧩 Tecnologías

| Pieza        | Uso                                            |
|--------------|------------------------------------------------|
| [PDF.js](https://mozilla.github.io/pdf.js/)        | Renderizado de las páginas del PDF a imagen |
| [StPageFlip](https://nodlik.github.io/StPageFlip/) | Animación del libro / paso de página        |
| Web Audio API | Generación del sonido de hoja                 |

## 📁 Estructura

```
.
├── index.html        # Estructura y barra de herramientas
├── css/styles.css    # Diseño limpio y responsivo
└── js/app.js         # Lógica: carga del PDF, flipbook, sonido y controles
```

## ⚙️ Notas

- Las librerías se cargan desde CDN, por lo que la primera carga requiere
  conexión a Internet.
- Las páginas se renderizan a ~1100 px de ancho para un buen equilibrio entre
  nitidez y rendimiento; puedes ajustar `targetWidth` en `js/app.js`.
