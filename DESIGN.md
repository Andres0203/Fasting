# Ritmo — Sistema de diseño

Versión 1.0 · 2026-12-17 · Dirección visual aprobada (bloque 0.5).
Repositorio: Fasting. Nombre de producto provisional: Ritmo. Este documento es la fuente de verdad visual; README.md conserva alcance y decisiones técnicas. Los prototipos de Stitch y el código deben respetarlo. No acredita implementación ni auditoría de accesibilidad.

## Identidad

Editorial Premium + Liquid Glass: minimalismo orgánico, sofisticado y tranquilo, inspirado en cristal translúcido y diseño editorial. Evitar estética clínica, deportiva agresiva, saturación cromática, tarjetas blancas opacas generalizadas y decoraciones que compitan con el contenido.
- Wordmark: Ritmo en Sacramento Regular 400 (manuscrita conectada) sobre RITMO en Jost Regular 400, mayúsculas espaciadas y de baja opacidad. El fondo tipográfico es decorativo; proporcionar nombre accesible único. Para cabeceras pequeñas usar versión simplificada manuscrita si la superposición perjudica legibilidad. Descriptor opcional: «Nutrición · hábitos · bienestar».
- No adoptar como fuente la imagen generada de referencia: es concepto de composición, no activo vectorial final ni identificación exacta de una tipografía. Crear logo e icono definitivos tras prueba visual. No cambiar nombre del repositorio.
- Interfaz completa: Jost; Sacramento exclusivamente marca. Fuentes de licencia abierta OFL; verificar versión/licencia y autoalojar WOFF2 con atribuciones pertinentes, cobertura español, fallback sans-serif local y caché offline. No distribuir fuentes comerciales de Futura. Probar carga y sustitución.

## Paleta y tokens

Paleta mineral neutra aprobada. Valores claro de referencia y equivalentes oscuro del prototipo; ajustar únicamente por contraste o pruebas y documentar cambios. No reutilizar colores de la exploración azul/verde anterior como identidad principal.

| Token | Claro | Oscuro |
|---|---|---|
| background | #F7F5EF | #1C201E |
| background-secondary | #E9E7DF | #333831 |
| ambient-sand | #D1C4B4 | #51483D |
| ambient-mineral | #C7C8BD | #62675C |
| accent | #686E63 | #C2C8B8 |
| text-primary | #292B28 | #F0EEE7 |
| text-secondary (referencia) | #65645E | #C3BEB3 |

Degradados ambientales marfil/perla con arena y mineral; oscuro carbón, piedra y tierra. Usar colores semánticos desaturados solo cuando aporten significado: información/hidratación, advertencia, error, éxito y categorías de gráfica; seleccionar valores tras pruebas de contraste. No usar rojo/verde para calificar moralmente alimentos ni estado corporal. Etiquetas e iconos acompañan color. No depender del color para distinguir estimado, confirmado, pendiente o error.

## Tipografía y jerarquía

| Elemento | Familia | Peso | Tamaño inicial CSS px |
|---|---|---|---|
| Wordmark manuscrito | Sacramento | 400 | 44–59 |
| Wordmark de fondo | Jost | 400 | 36–48 |
| Título principal | Jost | 500 | 28–32 |
| Título de sección | Jost | 500 | 20–24 |
| Cronómetro | Jost | 500 | 44–56 |
| Métrica | Jost | 500 | 24–32 |
| Texto normal | Jost | 400 | 16 |
| Botón | Jost | 500 | 15–16 |
| Etiqueta/caption | Jost | 400 | 12–14 |

Tamaños orientativos, escalables con zoom y preferencias. Evitar pesos finos en superficies de cristal. Números tabulares cuando la fuente los soporte; comprobar que el cronómetro no salte de ancho. Texto en español (Colombia); unidades claras, fechas/horas locales, números localizados. No usar imágenes para texto funcional.

## Cristal y composición

- Transparencia visual de referencia 65% (equivalente a una capa de superficie al 35% de opacidad, no opacity: .65 sobre toda la tarjeta). En modo oscuro ajustar el tinte para conservar profundidad y contraste; prototipo usa blanco alrededor de 9–13% de alfa sobre fondo carbón. No reducir opacidad de textos, iconos ni controles junto con la superficie.
- Backdrop blur de referencia 24 px (rango explorado 20–32 px), bordes finos luminosos semitransparentes, degradados ambientales suaves, reflejo interior sutil y sombras difusas. Evitar filtros de pantalla completa y capas de blur anidadas que degraden rendimiento.
- Tarjetas 16–24 px de radio (hero hasta 28 px), separación 8–16 px, márgenes de pantalla 16–20 px, escala de espaciado base 4 px. Jerarquía de tarjeta hero, tarjetas de métricas y acciones.
- Navegación flotante tipo isla con cristal, estado activo inequívoco y cinco destinos; reservar espacio inferior y safe area. No superponer contenidos o teclado. Botones principales tintados/alto contraste; formularios, diálogos, textos largos y avisos críticos con mayor opacidad si es preciso.
- Claro, oscuro y automático según sistema; controles para reducir transparencia y movimiento, fallback sólido si backdrop-filter no es compatible o el rendimiento/contraste lo exige. Usar CSS web, no efectos nativos exclusivos ni reproducción literal de una interfaz de Apple.
- Objetivo WCAG 2.2 AA: contraste de texto normal 4.5:1, grande 3:1, controles relevantes 3:1; evaluar sobre fondos compuestos reales. Áreas táctiles preferentemente 44 x 44 CSS px, foco visible, semántica, nombres accesibles, VoiceOver, navegación por teclado, zoom, reflow, respeto a prefers-reduced-motion. Probar Safari/PWA instalada en iPhone real; no declarar conformidad sin pruebas.

## Navegación y arquitectura visual

Cinco destinos fijos: Hoy (ayuno, hidratación, nutrición diaria y acciones rápidas), Comidas (registro, cámara, planificación, Mi cocina, recetas y compras), Progreso (peso, medidas, actividad, balance e informes), Bienestar (digestión, hambre, ansiedad, sueño), Perfil (configuración, conexiones, IA, privacidad). Cámara desde Hoy y Comidas, sin sexta pestaña. Iconos Lucide de trazo uniforme, siempre con etiqueta en navegación. Mobile-first y adaptable a otras anchuras. No introducir datos personales reales en diseños.

## Componentes y estados

Header de marca/fecha/notificaciones; tarjeta hero de ayuno; indicador circular con tiempo transcurrido y objetivo editable; inicio/fin previsto; acción de iniciar/finalizar y ajuste; tarjetas de hidratación, nutrición, actividad, descanso; accesos a comida, menú, bebida, digestión; acciones secundarias de peso y bienestar sin saturar Hoy. Tarjeta agua distingue agua simple y total bebidas; cantidad rápida configurable. Nutrición/energía con estimación y cobertura; omitir si usuario desactiva métricas. No usar metas obligatorias, rachas punitivas o color de fracaso.
Estados: sin ayuno, ayuno activo, alimentación, objetivo editable, sin datos (no cero), carga, offline, cambios locales pendientes, sincronizado, error/conflicto, permisos no concedidos, estimaciones con intervalos y confirmación. Acciones de IA requieren conexión y tienen alternativa manual. Estados de foco, pulsado, deshabilitado y error; formularios con etiquetas, mensajes claros y confirmación para acciones destructivas. Las demos no representan datos reales ni integración existente.

## Entregas Stitch y traspaso

Primera entrega: tres variantes coherentes de Hoy dentro de la misma identidad (solo jerarquía y composición, no reabrir marca), y versión oscura correspondiente de la variante recomendada; navegación flotante y componentes reutilizables. Mostrar estados de ayuno activo/sin ayuno, datos ausentes y offline al menos como mini variantes o especificación. No diseñar todos los módulos ni generar implementación final. Usar datos ficticios. Revisar legibilidad y contraste en iPhone, acciones primarias alcanzables, espacios seguros, transparencia y consistencia. Guardar propuesta aprobada y exportaciones disponibles en repo; Codex implementa y prueba, Claude audita. No tratar código exportado como listo para producción.
Secuencia posterior: bienvenida/perfil; ayuno/historial; alimentación/hidratación; inventario/recetas; cámara/IA; bienestar/digestión; progreso/conexiones; privacidad/IA/respaldo. Reutilizar tokens, componentes y patrón de navegación en futuro Recetario sin compartir información de salud ni diseñar esa segunda app ahora.

## Brief definitivo para Google Stitch — entrega 01

Design the first mobile-first visual delivery for Ritmo, a personal nutrition, habits and wellbeing PWA installed on iPhone via Safari. The repository is Fasting. Use the approved DESIGN.md as the visual source of truth. Do not redesign the brand, build the entire app, or generate production-ready implementation.

Brand: Editorial Premium + Liquid Glass, organic minimalism, sophisticated and calm. Wordmark: Sacramento Regular handwritten “Ritmo” layered over widely tracked, low-opacity uppercase “RITMO” in Jost Regular. Use Jost throughout UI (400 body, 500 headings, metrics and controls). Use a simplified wordmark when space is constrained. All UI copy in Spanish (Colombia).

Light palette: ivory #F7F5EF, pearl #E9E7DF, sand #D1C4B4, mineral #C7C8BD, stone #686E63, charcoal #292B28; secondary text #65645E. Dark: #1C201E, #333831, #51483D, #62675C, #C2C8B8, #F0EEE7, secondary #C3BEB3. Use subtle ambient gradients, prominent translucent glass cards (65% transparency reference, 35% surface opacity in light mode; adapt tint in dark), 24px backdrop blur, thin luminous edges, soft shadows, rounded 16–24px cards, spacious editorial hierarchy. Never fade text with the surface. Use subdued semantic colors only where useful, not as the primary brand. High-contrast primary controls and readable forms; support solid/reduced-transparency fallback, reduced motion and automatic theme. WCAG 2.2 AA target, preferably 44px touch targets, accessible labels and safe-area-aware layout. Lucide outline icons.

Design Hoy: brand/date/notifications; flexible fasting hero with elapsed time, editable duration, start and planned end, start/end actions and schedule adjustment; water and total beverages with quick add; nutrition estimates and protein; activity steps and last sleep; quick actions Comida (photo/manual), Menú (restaurant scan), Bebida, Digestión; secondary access to hunger/anxiety and weight. Distinguish confirmed records, estimates and unavailable data. No guilt, mandatory fasting goals or punitive streaks. Allow metrics to be hidden. Bottom floating glass navigation: Hoy, Comidas, Progreso, Bienestar, Perfil. Camera also accessible from Comidas. No sixth tab.

Produce three polished variations of Hoy within this SAME visual system (vary layout and hierarchy only), and a dark-mode counterpart of the recommended variation. Include reusable component examples and semantic design tokens; show active fasting, no active fasting, missing health data and offline/pending sync states as compact state examples. Use fictional Spanish data only. Do not imply live health sync or exact photo-based calories. Preserve mobile scroll and safe-area spacing. Provide the design rationale and exportable design/specification artifacts if supported. Stop after this first delivery for review.
