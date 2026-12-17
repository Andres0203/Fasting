# Ritmo — Sistema de diseño

Versión 1.2 · 2026-12-17 · Dirección visual (0.5), Editorial Calm 2.0 y entrega 02.1 de perfil/configuración aprobadas.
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

## Entrega 01 — Editorial Calm 2.0 (composición aprobada)

Aprobación expresa del propietario, 2026-12-17: «Apruebo Editorial Calm 2.0 como composición principal de Ritmo. Conserva los ajustes pendientes y continúa con la validación de componentes y documentación». Se cierra exploración de composición; no se reabre módulo 0. La aprobación visual de dirección no equivale a prueba de renderizado, accesibilidad ni código funcional. Se conserva el brief original como registro histórico.

### Referencia de Stitch

Segunda exportación: `stitch_ritmo_pwa_mobile_interface(1).zip` (9 archivos, 7 HTML y 2 Markdown). Referencias aprobadas: `hoy_editorial_calm_2.0.html` (claro), `hoy_editorial_calm_2.0_modo_oscuro.html` (oscuro), `estados_compactos_y_tokens_sem_nticos.html` (estados). Las tres variaciones originales y el modo oscuro anterior son exploraciones, no especificaciones vigentes. Los Markdown exportados por Stitch siguen siendo referencias de la primera iteración; este DESIGN.md prevalece. Datos ficticios. Copia de los originales en repo pendiente: conservar ZIP y exportaciones sin editarlas bajo docs/design/stitch/entrega-01/ cuando se disponga de transferencia de archivos; no afirmar que ya se subieron.

SHA-256 de referencias originales verificadas localmente:
- Claro: 2c08503b51d2734d35405789411692a73fddd6789378efc98486d5a490f5b442
- Oscuro: 0b0451cc3835169fdcf9f611f711504089b33c84ad81a566ccbaa838367bf0c6
- Estados: dae8927bb47c81097f1106322fff6f8d75d8fff5116b372051c4774940c9f3aa

### Composición definitiva de Hoy

Cabecera (marca, fecha, visibilidad de métricas, notificaciones) → hero de ayuno compacto con indicador circular, inicio y fin previstos, duración editable, finalizar/iniciar, ajustar e historial → cuatro accesos rápidos Comida, Menú, Bebida y Digestión → próxima comida planificada (no consumida hasta confirmar) → hidratación y nutrición en dos columnas cuando haya espacio → actividad y descanso → accesos separados de hambre/ansiedad y peso. Scroll vertical; isla fija de cinco destinos Hoy, Comidas, Progreso, Bienestar y Perfil, sin sexta pestaña. Adaptar columnas a una en anchos estrechos o texto ampliado. Preservar controles manuales aunque las cifras estén ocultas.

### Contrato de componentes (especificación, no código)

| Componente | Contenido y comportamiento esperado |
|---|---|
| GlassCard | Superficie al 35% de opacidad en claro, blur 24 px, radios y bordes aprobados; tintes por tema; fallback sólido, sin filtros anidados. |
| FastingHero / CircularProgress | Estado ayuno activo, ventana de alimentación o sin plan; tiempo real a partir de marcas temporales, inicio, fin previsto, duración editable; porcentaje descriptivo limitado visualmente, sin premio/castigo ni cierre automático. Finalizar siempre disponible; historial y correcciones. |
| QuickAction | Icono Lucide y etiqueta; Comida (foto/manual), Menú (escaneo/manual), Bebida, Digestión; alternativa manual si IA no disponible. |
| NextMealCard | Próxima comida planificada, hora si existe, acción de registro con confirmación; sin plan: opción de planificar; no contabilizar hasta confirmar consumo. |
| MetricCard / HydrationCard | Agua simple separada del total de bebidas, unidades, registro rápido configurable y opción manual; meta opcional. |
| NutritionCard | Energía, proteína y balance estimados con cobertura e intervalos cuando proceda; ocultar si desactivado; sin datos no equivale a cero. |
| ActivityCard | Pasos y último sueño, procedencia y ausencia de datos; no afirmar conexión activa sin evidencia. |
| WellbeingCard | Hambre y ansiedad con acciones separadas, peso editable e independiente; lenguaje neutral. |
| FloatingNavigation | Cinco destinos fijos, icono y texto, enlace de ruta con aria-current="page" en activo; foco visible, safe area, espacio inferior y teclado; sin cámara como sexta pestaña. |
| MetricVisibility | Control con nombre accesible y estado persistente; ocultar cifras de peso, nutrición, balance, actividad y otras métricas según preferencias, incluidas cifras de próxima comida; mantener acciones. No equivale a seguridad de datos. |
| PrimaryButton / SecondaryButton | Acción explícita, estados normal/pulsado/foco/deshabilitado/carga; área táctil 44 x 44 px preferente; no depender solo de color. |
| StatusIndicator / EmptyState | Confirmado, estimado, no disponible, pendiente, error, conflicto, offline, sin permisos; etiqueta + icono; ofrecer corrección o alternativa manual; sin inventar datos. |

Nombres propuestos de componentes React, no contratos de datos definitivos ni librería implementada. Evitar duplicar lógica de dominio en UI. Los ejemplos compactos incluyen ayuno activo, alimentación, sin plan, Salud sin datos y registros locales pendientes. Añadir carga, error/conflicto, permisos, controles deshabilitados, foco y confirmaciones antes de producción.

### Revisión estática y ajustes obligatorios para Codex

Revisión de HTML/CSS: 21 botones en cada pantalla Hoy declaran altura mínima 44 px o 60 px; cinco destinos y estado seleccionado; mecanismo JS de ocultar métricas presente, sin persistencia; paleta y familias aprobadas; superficie clara 35%, blur 24 px, navegación clara 65% de opacidad; oscuro usa tinte mineral al 42% y navegación 76% de opacidad. Estados usan 38% de opacidad clara. No hay prueba de renderizado/VoiceOver/iPhone ni funcionalidad real de negocio.

- Recuperar jerarquía de tokens aprobada: cronómetro 44–56 px preferente, adaptable desde 36 px solo si la composición lo exige y documentar; texto normal 16 px, etiquetas 12–14 px, botones 15–16 px; wordmark simplificado si espacio insuficiente. Comprobar que la ampliación no produce desbordamiento.
- Probar cristal oscuro blanco alfa 9–13% según referencia original; conservar 65% de transparencia clara como referencia, incluidos ejemplos de estados; navegación y avisos pueden ser más opacos por legibilidad. Ajustar solo con pruebas.
- Balance = gasto menos consumo, mostrar «Déficit estimado: …» o «Superávit estimado: …», con intervalo y cobertura o «Datos insuficientes». No convertir automáticamente −310 kcal en déficit sin conocer la convención de la demo; fixture coherente con README. No mostrar calorías de comida planificada como consumidas.
- Offline: sustituir promesa de sincronización automática por «Guardado en este dispositivo. Pendiente de sincronizar cuando Ritmo esté abierto y tenga conexión». IA con alternativa manual; no prometer ejecución en segundo plano.
- Sustituir tablist incompleto por navegación semántica de rutas, con enlaces, aria-current y teclado; todos los controles accesibles, nombres diferenciados (p. ej. registrar próxima comida vs registrar consumo), foco visible en ambos temas y estado de cambios anunciado sin ruido.
- Mantener visibilidad de métricas persistente y coherente en claro/oscuro, incluir próxima comida; estado de cifras ocultas distinto de sin datos. Ajustes granulares según módulo Perfil.
- Autoalojar fuentes OFL WOFF2 verificadas, instalar dependencias Tailwind/Lucide localmente; no usar CDN ni @latest del prototipo; probar sin conexión. Añadir fallback @supports y control de transparencia/movimiento.
- Confirmar altura y anchura táctil, scroll, safe areas, teclado, tema automático, contraste real sobre composiciones, zoom, reflow y rendimiento en Safari e iPhone instalado. Probar 320/375/390/430 CSS px como matriz propuesta y ampliación 200%; VoiceOver y navegación teclado. No declarar WCAG AA hasta comprobarlo.

Contraste estático sRGB sobre sólidos: #292B28/#F7F5EF 13,10:1; #65645E/#F7F5EF 5,44:1; #686E63/#F7F5EF 4,82:1; #F0EEE7/#1C201E 14,19:1; #C3BEB3/#333831 6,48:1; #65645E/#D1C4B4 3,47:1 (insuficiente para texto normal). Verificar superficies realmente compuestas; usar texto primario o ajuste local de contraste sin cambiar identidad.

### Cierre y siguiente paso

Exploración cerrada, composición aprobada y componentes revisados estáticamente. Pendientes: transferencia de originales, ajustes menores, prueba de diseño renderizado y accesibilidad en dispositivo, logo/icono definitivo; no hay implementación ni pruebas funcionales acreditadas. Siguiente entrega: brief de bienvenida/perfil/configuración (módulo 1) basado en este sistema y README; después tarea acotada a Codex para base PWA y perfil, seguida de ayuno/Hoy (módulo 2). No iniciar otros módulos ni generar toda la app. Claude audita cuando exista implementación.

## Brief definitivo para Google Stitch — entrega 01 (histórico)

Design the first mobile-first visual delivery for Ritmo, a personal nutrition, habits and wellbeing PWA installed on iPhone via Safari. The repository is Fasting. Use the approved DESIGN.md as the visual source of truth. Do not redesign the brand, build the entire app, or generate production-ready implementation.

Brand: Editorial Premium + Liquid Glass, organic minimalism, sophisticated and calm. Wordmark: Sacramento Regular handwritten “Ritmo” layered over widely tracked, low-opacity uppercase “RITMO” in Jost Regular. Use Jost throughout UI (400 body, 500 headings, metrics and controls). Use a simplified wordmark when space is constrained. All UI copy in Spanish (Colombia).

Light palette: ivory #F7F5EF, pearl #E9E7DF, sand #D1C4B4, mineral #C7C8BD, stone #686E63, charcoal #292B28; secondary text #65645E. Dark: #1C201E, #333831, #51483D, #62675C, #C2C8B8, #F0EEE7, secondary #C3BEB3. Use subtle ambient gradients, prominent translucent glass cards (65% transparency reference, 35% surface opacity in light mode; adapt tint in dark), 24px backdrop blur, thin luminous edges, soft shadows, rounded 16–24px cards, spacious editorial hierarchy. Never fade text with the surface. Use subdued semantic colors only where useful, not as the primary brand. High-contrast primary controls and readable forms; support solid/reduced-transparency fallback, reduced motion and automatic theme. WCAG 2.2 AA target, preferably 44px touch targets, accessible labels and safe-area-aware layout. Lucide outline icons.

Design Hoy: brand/date/notifications; flexible fasting hero with elapsed time, editable duration, start and planned end, start/end actions and schedule adjustment; water and total beverages with quick add; nutrition estimates and protein; activity steps and last sleep; quick actions Comida (photo/manual), Menú (restaurant scan), Bebida, Digestión; secondary access to hunger/anxiety and weight. Distinguish confirmed records, estimates and unavailable data. No guilt, mandatory fasting goals or punitive streaks. Allow metrics to be hidden. Bottom floating glass navigation: Hoy, Comidas, Progreso, Bienestar, Perfil. Camera also accessible from Comidas. No sixth tab.

Produce three polished variations of Hoy within this SAME visual system (vary layout and hierarchy only), and a dark-mode counterpart of the recommended variation. Include reusable component examples and semantic design tokens; show active fasting, no active fasting, missing health data and offline/pending sync states as compact state examples. Use fictional Spanish data only. Do not imply live health sync or exact photo-based calories. Preserve mobile scroll and safe-area spacing. Provide the design rationale and exportable design/specification artifacts if supported. Stop after this first delivery for review.


## Entrega 02.1 — Módulo 1: bienvenida, perfil y configuración (aprobada)

Aprobación expresa del propietario, 2026-12-17: «Apruebo la entrega visual 02.1 y el cierre del bloque 1.3 de Ritmo. Conserva todas las correcciones pendientes, actualiza README.md y DESIGN.md a v1.2, verifica los commits y prepara la tarea 1.4A para Codex». Exploración visual cerrada; Editorial Calm 2.0, identidad, tokens, navegación y componentes anteriores inalterados. Aprobación de referencia visual, no de código ni accesibilidad probada.

### Referencias

[Brief original](docs/design/stitch/entrega-02/BRIEF.md). Primera exportación: `stitch_ritmo_pwa_mobile_interface 2(1).zip`; referencia vigente: `stitch_ritmo_pwa_mobile_interface(2).zip`, SHA-256 `2c81a4fb18f229d7d3a29d28d83189c75e5b99a6b9b99365450359f8cf96e799`. 28 archivos (26 HTML, 2 Markdown), 19 HTML del módulo 1. Tres huellas de Editorial Calm 2.0 registradas en v1.1 verificadas nuevamente, idénticas. Markdown de Stitch histórico; prevalece este documento. Datos ficticios. Archivar ZIP originales y exportaciones sin modificar en docs/design/stitch/entrega-01/ y entrega-02/ cuando sea posible; no constan subidos. Adjuntar ZIP vigente a Codex si no está en su entorno.

| Referencia | Archivo HTML |
|---|---|
| Bienvenida | 01_bienvenida.html y 01_bienvenida_modo_oscuro.html |
| Objetivos | 02_tus_objetivos.html |
| Datos iniciales | 03_sobre_ti.html |
| Tu ritmo | 04_tu_ritmo.html y 04_tu_ritmo_modo_oscuro.html |
| Privacidad inicial | 05_privacidad_y_consentimiento.html |
| Resumen | 06_todo_listo.html |
| Perfil | 07_perfil_principal.html y 07_perfil_principal_modo_oscuro.html |
| Edición | 08a_editar_datos_personales.html, 08b_editar_objetivos.html |
| Horarios | 09_ayuno_y_horarios.html |
| Alimentación | 10_preferencias_alimentarias.html |
| Salud | 11_salud_y_bienestar.html |
| Apariencia | 12_apariencia_y_accesibilidad.html |
| Métricas | 13_visibilidad_de_m_tricas.html |
| Consentimiento | 14_privacidad_y_consentimiento.html |
| Componentes | m_dulo_1_componentes_y_estados.html |

### Contrato UX aprobado

- Seis pantallas: Bienvenida → Objetivos (1/4) → Sobre ti (2/4) → Tu ritmo (3/4) → Privacidad (4/4) → Todo listo. Guardado progresivo, omitir opcionales, regresar, revisar, retomar. Después de finalizar, ir a Hoy; isla solo dentro de la app. Configuración local sin sesión obligatoria, Google para acceso remoto cuando disponible.
- Objetivos múltiples y opcionales, sin preselección; aclarar conflictos de peso mediante elección explícita, incluso decidir después. Ocho objetivos del brief en ambas vistas.
- Perfil por categorías Personalización, Experiencia, Cuenta y datos; rutas secundarias, Guardar/Cancelar y aviso de cambios sin guardar (guardar, descartar, seguir editando). Salud opcional privada, editable fuera del onboarding; separar gustos de alergias, intolerancias y asociaciones digestivas. Actualizar peso crea registro histórico; cambios de metas/horarios no alteran registros pasados.
- Modalidades flexible, habitual y sin ayuno; duración editable, 16:8 referencia no obligatoria, presets 12:12 y 14:10. Flexible sin horario fijo; habitual permite cruce de medianoche; desactivado oculta duración y horarios. Configuración no inicia sesiones. No promover ayunos prolongados o compensatorios. Rango personalizado 10–18 h del HTML NO aprobado; definir límites/protecciones antes de validación funcional.
- Apariencia claro/oscuro/automático, reducción de transparencia y movimiento, preferencias del sistema. Visibilidad granular y control general coherente con Hoy: peso/medidas, calorías, balance, proteína/macros, actividad, hidratación, sueño, rachas (apagadas inicialmente). Cambios inmediatos y persistentes; ocultar no borra ni impide registrar.
- Consentimientos independientes desactivados inicialmente: sincronización salud/cocina (2), respaldo salud/cocina (2), contexto IA culinario/digestivo (2), conservación fotos comidas/recetas/recibos/progreso (4). Distinguir preferencia local, autorización efectiva, disponibilidad, transferencia, revocación; revocar impide nuevas transferencias cuando exista servicio. No simular integraciones. Diez categorías iniciales no autorizan otros tratamientos.

### Componentes adicionales (especificación, no implementación)

OnboardingLayout, StepIndicator, SettingsGroup, SettingsRow, FormField, SelectionCard, ToggleRow, TimeRangePicker, ConsentCard, ProfileSummary, ConfirmationDialog. Reutilizar GlassCard, PrimaryButton, SecondaryButton, StatusIndicator, EmptyState, MetricVisibility, FloatingNavigation. Estados normal, foco, pulsado, seleccionado, carga, deshabilitado, error, vacío, cambios sin guardar, consentimiento revocado, offline y servicios no disponibles. Semántica HTML, labels persistentes, mensajes accesibles, áreas táctiles preferentes 44×44 CSS px, icono+texto para estado; formularios extensos en ruta propia.

### Correcciones obligatorias de implementación

- P0: eliminar Google Drive de respaldo en 14_privacidad_y_consentimiento.html. Google solo autenticación; Cloudflare R2 privado para respaldos autorizados. Apple Salud vía Atajos y API segura (no acceso HealthKit directo). No mostrar IA autorizada ni servicios conectados sin evidencia. Diez consentimientos iniciales idénticos en onboarding y Perfil; separar dominios, no enviar datos ni guardar fotos por defecto. Servicios no disponibles: estado informativo.
- P1: fuente única de datos/reglas entre onboarding, resumen y Perfil (Dexie/Zod en 1.4B). Todo listo sin horario fijo en flexible. Calcular fin habitual y día siguiente coherentemente; sin ayuno oculta controles. Duración personalizada requiere definición previa; no adoptar 10–18 h de Stitch. Paridad clara/oscura.
- P1: 08A recuperar campos omitidos del onboarding (sexo para estimaciones con explicación, fecha de peso y descanso); 08B ocho objetivos y aclaración de incompatibilidades; 09 ocultar horas fijas en flexible; 10 completar opciones y edición de listas, estilo personalizado/vegano y distinguir sin datos de sin alergias declaradas; 11 añadir dificultades de alimentación, frecuencia/horario de hambre y campos opcionales. Eliminar defaults ficticios; sin definir cuando proceda.
- P1: 14 completar diez permisos, finalidad/destino real, revocación y disponibilidad. No prometer sincronización offline/segundo plano ni respaldo inexistente. Salud aislada de cocina. Perfil muestra recordatorios, conexiones, IA y respaldo no disponibles cuando corresponda.
- Base visual: conservar transparencia clara 65%, blur 24 px, oscuro blanco alfa 9–13% (referencia 10%), formularios más opacos cuando contraste lo exija (prototipo 52%). Todos los ajustes de Hoy v1.1 vigentes. Sustituir CDN, @latest y fuentes externas por dependencias locales fijadas y OFL WOFF2 verificadas. Sustituir tablist por nav semántica y aria-current. Fallback sólido, reducción global de movimiento/transparencia, safe area, teclado, foco, scroll y contraste real. Probar 320/375/390/430 CSS px, zoom 200%, Safari/iPhone instalado y VoiceOver; no declarar conformidad por inspección estática.

### Validación y traspaso

Revisión estática; no pruebas de renderizado en iPhone, interacción, persistencia, seguridad ni accesibilidad acreditadas. No importar HTML como código de producción. Bloque 1.3 cerrado por aprobación visual; implementación pendiente. Orden: [1.4A base técnica PWA](docs/tasks/1.4A-base-pwa.md); 1.4B modelo y persistencia; 1.4C onboarding; 1.4D Perfil/configuración; 1.5 pruebas/auditoría. No iniciar fases posteriores automáticamente.
