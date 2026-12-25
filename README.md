# Fasting — Ritmo, PWA de nutrición, hábitos y bienestar

**Documento maestro de continuidad — v1.2 · 2026-12-17**

Estado operativo vigente: [STATUS.md](STATUS.md). Ritmo es el nombre de producto provisional; Fasting es el repositorio. Proyecto independiente de Fechas JAC, Mi Quincena y FarmAnimals. Índice de decisiones: [DECISIONS.md](DECISIONS.md). Continuidad entre agentes: [HANDOFF.md](HANDOFF.md).

## Memoria personal

Cada instalación aprende solo de sus registros: la inferencia se calcula en el teléfono, las suposiciones se confirman y la IA recibe únicamente lo que sirve para cada tarea. [Detalle](docs/tasks/4.0-aprendizaje.md).

## Desarrollo de la base PWA

Desde la raíz del repositorio con Node 24.22.3 (`nvm use` si está disponible):

```bash
npm ci
npm run dev
```

Las cinco rutas muestran estados de preparación. Abre `/demo` para revisar los componentes y probar los temas y las opciones de accesibilidad durante la visita. Para comprobar offline y el manifest, ejecuta `npm run build` y luego `npm run preview`. El service worker se registra con el build servido desde localhost o HTTPS. Consulta las pruebas, las licencias y las limitaciones en [1.4A — Base técnica PWA](docs/tasks/1.4A-base-pwa.md#registro-de-implementación).

## 1. Propósito y alcance confirmado

Aplicación personal para iPhone, instalada desde Safari como PWA. Su objetivo es facilitar una alimentación sostenible, organizar el ayuno, registrar comidas y actividad, estimar el balance energético y detectar patrones de hambre nocturna. Priorizar adherencia, bienestar, flexibilidad y privacidad frente a rachas, restricciones rígidas o falsa precisión.

Requisitos aceptados por el propietario:

- Permanecer **siempre como PWA**. No migrar a Swift, Xcode, Capacitor ni aplicación nativa.
- Ayuno 16:8 como referencia, con horarios y duración editables; no imponer el protocolo cuando no resulte apropiado.
- Temporizador, registro e historial de ayunos.
- Planificador de comidas, recetas y lista de compras.
- Registro de peso, medidas y progreso.
- Registro de hambre, ansiedad e impulsos de comer, especialmente nocturnos.
- Fotografiar menús de restaurantes y obtener recomendaciones personalizadas sobre qué pedir.
- Fotografiar alimentos consumidos y estimar calorías diarias; comparar con gasto energético para estimar déficit.
- Considerar datos de Huawei Health y Apple Salud cuando se puedan obtener de manera compatible con una PWA.
- Inventario de cocina persistente y editable, con ingreso manual, voz, fotos de alimentos, nevera/despensa, etiquetas, códigos de barras, recibos de supermercado y compras frecuentes.
- Recetas basadas en todo el inventario o selección múltiple, con política explícita de ingredientes adicionales.
- Perfil culinario editable que aprende gustos, técnicas, preferencias y valoraciones de preparaciones reales.
- Seguimiento digestivo personalizado: relacionar comidas, ingredientes, cantidades y contexto con síntomas posteriores, sin atribuir causalidad automáticamente.
- Preparar Fasting para un futuro Recetario como segunda PWA independiente, con dominios culinarios compartidos y datos de salud aislados; no construir esa segunda app en la primera versión.
- Hidratación: registrar volumen y tipo de bebida (agua, gaseosa, jugo, café, té y otros), recordatorios configurables, historial e integración nutricional y digestiva.
- Desarrollar gradualmente por módulos con ChatGPT, Google Stitch, Codex y Claude.

## 2. Perfil y personalización

El propietario tiene horarios laborales variables, incluyendo conciertos nocturnos y madrugadas. Evitar asumir que todos los días tienen la misma ventana de alimentación. Preferir preparaciones económicas, fáciles, rápidas, saciadoras y moderadas en carbohidratos; permitir ajustes individuales según tolerancia digestiva, reflujo y episodios de hambre o pérdida de control al comer. No imponer restricciones generalizadas ni etiquetar alimentos como prohibidos sin justificación.

El objetivo inicial discutido fue 95 kg, pero debe ser configurable y revisable. Edad, sexo, estatura, peso, objetivo, horarios, síntomas y preferencias serán datos editables en la aplicación, no constantes del código. No publicar datos clínicos ni medidas personales reales en GitHub; usar perfiles sintéticos durante desarrollo. Los valores personales vigentes deben confirmarse desde el perfil privado, sin recuperar cifras antiguas como si fueran actuales.

La aplicación no diagnostica ni sustituye atención clínica. Si el ayuno incrementa hambre intensa, ansiedad o episodios de pérdida de control, priorizar comer regularmente y recomendar valoración profesional; no sugerir prolongar el ayuno, compensar comidas ni perseguir déficits agresivos. Permitir desactivar calorías, metas, rachas y avisos.

## 3. Experiencia de usuario

Navegación inferior aprobada: Hoy, Comidas, Progreso, Bienestar, Perfil; isla flotante de cristal. Identidad visual y componentes definidos en [DESIGN.md](DESIGN.md), fuente oficial de diseño. Historial de ayuno accesible desde Hoy. Diseño mobile-first, controles grandes, pocos pasos, accesibilidad, contraste y modo offline claramente indicado.

### Hoy

- Mostrar estado actual (ayuno, ventana de alimentación o sin plan activo), temporizador, hora de inicio, duración objetivo y finalización prevista.
- Iniciar/terminar ayuno manualmente, modificar duración y horarios, corregir registros sin perder historial.
- Próxima comida prevista y acciones rápidas para registrar comida, bebida, peso, hambre o ansiedad. Tarjeta de hidratación con agua y total de bebidas, registro rápido y recordatorios configurables.
- Acción de cámara: fotografiar comida, analizar menú, escanear etiqueta, registrar manualmente.
- Resumen del día: duración real de ayuno, comidas, proteína y energía estimadas, actividad disponible, balance probable y registros de bienestar. No presentar métricas de peso o energía si el usuario elige ocultarlas.

### Ayuno

- Protocolo base 16:8 flexible. Duraciones planificadas y reales separadas; edición por día.
- Registro de inicio y fin con fecha, zona horaria y cruce de medianoche. Temporizador calculado a partir de marcas temporales persistidas, no de un contador que dependa de mantener abierta la PWA.
- Historial y calendario, corrección manual, recordatorios opcionales sujetos a capacidades web/iOS. Rachas opcionales sin culpa ni penalización.
- No recomendar compensar comidas ni extender un ayuno como castigo. Permitir finalizarlo en cualquier momento.

### Alimentación

- Plan semanal editable, recetas, porciones, sustituciones, alimentos frecuentes, preparación por lotes y lista de compras automática por categorías.
- Distinguir comida planificada de comida realmente consumida; evitar doble conteo.
- Registro rápido sin pesar obligatoriamente cada alimento; cantidades manuales opcionales y estimaciones de proteína, fibra, carbohidratos, grasas y energía cuando haya evidencia suficiente.
- Considerar gustos, presupuesto, saciedad, tolerancia digestiva y preparación; no garantizar ausencia de síntomas.

### 03A — Mi cocina: inventario persistente

El usuario mantiene un listado guardado entre sesiones, con alta, edición, eliminación, búsqueda, categorías y selección múltiple. Cantidades, unidades y vencimiento opcionales; disponibilidad habitual configurable. Evitar convertirlo en un ERP.

- 03A.1: inventario persistente y editable, utilizable offline.
- 03A.2: selección múltiple mediante casillas.
- 03A.3: política de ingredientes adicionales (ver 03B).
- 03A.4: actualización de existencias y descuento solo después de confirmar preparación; si la cantidad es desconocida, no descontar automáticamente. Permitir revertir movimientos. Preparar y consumir son eventos distintos.
- 03A.5: ingreso por texto (individual o listas) y voz; validar compatibilidad de dictado web en iPhone, con alternativa manual.
- 03A.6: fotografías de productos, compras, nevera y despensa; reconocer lo visible sin inventar cantidades, vencimientos ni productos ocultos.
- 03A.7: fotografías de recibos de supermercado, incluyendo varias imágenes; OCR/IA extrae artículos, cantidades, unidades, precios, fecha, comercio y descuentos si son legibles; normaliza abreviaturas, separa productos no alimentarios y señala datos ambiguos. No asumir que un producto vendido por kg pesa un kg ni confundir precio unitario con total.
- 03A.8: etiquetas y códigos de barras; validar disponibilidad, cobertura, licencias y costos de la fuente de productos. Alternativa manual.
- 03A.9: compras frecuentes e historial de compras y precios.
- 03A.10: costo estimado por receta y porción, reposición y presupuesto alimentario opcional (propuestas de detalle, no aplicación financiera). Diferenciar costo consumido de precio de envases completos; no inventar precios.
- 03A.11: detección de duplicados e importaciones idempotentes.

Flujo de entrada asistida: capturar → analizar → mostrar original y propuesta → corregir nombre, cantidad y precio → seleccionar productos → confirmar → aplicar movimientos. Nunca guardar directamente una inferencia de IA. Detectar recibos repetidos y coincidencias de ingredientes; ofrecer sumar o sustituir cantidades, o mantener separado cuando corresponda. Convertir unidades compatibles únicamente; cantidad desconocida no equivale a cero. No descontar al generar recetas. Excluir datos de pago, identificación o fidelización innecesarios del procesamiento de recibos; no conservar imágenes en servidor por defecto.

### 03B — Recetas inteligentes y perfil culinario

Controles independientes para solicitar recetas:
1. Referencia: inventario completo o selección múltiple de ingredientes.
2. Política de extras: solo ingredientes de referencia; permitir otros ingredientes del inventario (si se seleccionó un subconjunto); permitir hasta un número configurable de ingredientes externos (ejemplo: dos); permitir externos sin límite. No asumir disponibilidad de aceite, sal, especias u otros básicos; incluirlos explícitamente según la modalidad estricta. No es obligatorio utilizar todos los ingredientes de referencia en cada receta; posibilidad de marcar imprescindibles a validar.

Opciones: porciones, tiempo, equipamiento, presupuesto, estilo, instrucciones naturales, saciedad, tolerancia digestiva y aprovechamiento de alimentos próximos a vencerse. No recomendar productos en mal estado. Cada receta contiene cantidades, pasos, sustituciones, tiempo, dificultad, estimación nutricional, costo si hay datos y consideraciones digestivas. Distinguir disponibles, faltantes e inciertos; enviar faltantes a lista de compras previa confirmación. Validar restricciones y disponibilidad con lógica determinista, no solo instrucciones a IA.

- 03B.1: generador según inventario, selección y política de extras.
- 03B.2: recetario personal con originales, generadas, favoritas, pendientes, rápidas, económicas, batch cooking y versiones modificadas.
- 03B.3: perfil culinario persistente, consultable, editable y eliminable: sabores, ingredientes favoritos/rechazados, técnicas, utensilios, complejidad, porciones, presupuesto y rutinas. Enseñanza explícita por texto natural con extracción de preferencias revisables; distinguir inferencias de preferencias declaradas, sin sobrescribir estas últimas.
- 03B.4: valorar sabor (1–5), saciedad, volvería a preparar (sí/con cambios/no), modificaciones y observaciones. Acciones me gusta/no me gusta, más como esta, modificar y evitar ingrediente. Aprender de preparaciones confirmadas, no de recetas meramente generadas.
- 03B.5: integrar nutrición y tolerancia digestiva, manteniendo separadas las preferencias de sabor, saciedad y síntomas.

Preservar versiones de recetas realmente consumidas. No entrenar un modelo propio inicialmente: guardar historial y preferencias estructuradas, recuperar contexto pertinente para la IA y permitir corregir o borrar lo aprendido. Compartir perfil culinario y digestivo con recomendaciones de menú y planificador semanal.

### 03C — Hidratación y registro de bebidas (alcance confirmado)

- Registro rápido y editable desde Hoy: tipo de bebida, volumen en ml, fecha/hora, cantidad efectivamente consumida y notas opcionales. Tipos iniciales: agua, gaseosa (azucarada o sin azúcar), jugo, café, té; permitir otros tipos, agua con gas, bebidas con leche y bebidas deportivas. Presets de 150/250/330/500 ml y cantidad personalizada; recordar vasos y botellas habituales. Registrar también bebidas durante el ayuno sin promover restricción.
- Mostrar por separado agua simple, volumen total de bebidas registradas y distribución por tipo; meta de líquidos personalizable y desactivable. Por decisión del propietario (2026-12-24) la meta inicial es una referencia orientativa derivada de EFSA (2.000 ml en bebidas para hombres, 1.600 ml para mujeres o sin sexo declarado). No presentarla como prescripción clínica ni interpretar el volumen de bebidas como medida exacta del estado de hidratación; el agua de alimentos puede no estar registrada. No sugerir beber en exceso ni compensar déficits de registro de forma brusca.
- Recordatorios de tomar agua configurables: intervalo o horarios, ventana activa según sueño/trabajo, días, pausa y silencio; permitir desactivarlos. Avisos dentro de la app y explorar Web Push para PWA instalada en iPhone, con permiso explícito, programación servidor y pruebas de entrega; no garantizar alarmas exactas ni ejecución en segundo plano. Mantener alternativa de avisos al abrir la app.
- Registrar azúcar, leche, endulzantes, calorías, cafeína y carbonatación cuando sean conocidos y pertinentes; usar etiquetas, productos frecuentes y base nutricional antes de IA. No inventar valores desconocidos; diferenciar jugo, gaseosa azucarada y versiones sin azúcar. Las bebidas energéticas o con alcohol pueden registrarse sin presentarlas como estrategia de hidratación.
- Integración: las calorías de bebidas se incorporan al consumo diario una sola vez, aunque la bebida esté asociada a una comida; no contar dos veces. Registrar bebidas sin calorías igualmente. Diferenciar registro de bebida de reglas del protocolo de ayuno y permitir corregir el estado del ayuno; no terminar o reiniciar automáticamente sin confirmación.
- Salud digestiva: relacionar tipo, volumen, cafeína, gas, acidez, ingredientes, horario y contexto con observaciones posteriores (p. ej., reflujo, distensión o cambios de deposiciones), sin afirmar causalidad ni etiquetar alimentos como prohibidos. Agua, café y té pueden contribuir a la ingesta de líquidos; no excluir automáticamente los que contienen cafeína. Distinguir preferencias, tolerancia y contenido energético.
- Historial por día/semana/mes, volumen por tipo, evolución del registro y asociaciones digestivas cuando haya suficientes datos. Guardado offline, sincronización y privacidad como consumo personal del dominio salud; no compartir historial individual con Recetario por defecto.
- Criterios de aceptación: registro rápido de cinco tipos iniciales y volumen personalizado; edición/eliminación y totales reproducibles; persistencia offline y reintentos sin duplicados; calorías de bebidas sin doble conteo; recordatorios configurables y estado de permisos visible; integración de historial digestivo y exportación. Detalles de metas, intervalos, aspecto visual y avisos sujetos a especificación del módulo, no a prescripciones médicas.

### Cámara e IA: análisis de menú

1. Capturar o cargar una o varias páginas del menú; permitir añadir páginas y corregir texto ilegible.
2. Extraer platos, ingredientes declarados, acompañamientos, bebidas y precios si son visibles.
3. Considerar preferencias, hambre, tolerancias, objetivo nutricional y contexto de alimentación sin impedir comer fuera de la ventana prevista.
4. Mostrar opciones recomendadas, alternativas con modificaciones y opciones con inconvenientes, en lenguaje neutral. Explicar por qué, posibles sustituciones, salsas aparte, acompañamientos y bebida. No inventar ingredientes ni porciones.
5. Si se estima energía/proteína, mostrar intervalos y supuestos; indicar ingredientes no confirmados y pedir aclaraciones cuando sean relevantes.
6. Filtros rápidos: prefiero carne, algo liviano, mucha hambre, darme un gusto, vegetariano, otra página.
7. Permitir registrar lo elegido; solo contabilizar como consumido tras confirmación. No conservar la foto por defecto.

### Cámara e IA: fotografía de comidas

- Capturar foto antes de comer; opcionalmente foto de sobrantes. Detectar componentes y preparación visibles; preguntar por porción, aceite, salsas, bebidas, ingredientes ocultos y cantidad efectivamente consumida.
- Devolver estimaciones por alimento y total, con intervalos, supuestos y nivel de confianza cualitativo; permitir editar cualquier resultado antes de guardarlo.
- Escanear etiquetas nutricionales y ajustar cantidad; guardar alimentos y recetas frecuentes para reducir costos de IA y errores.
- No asumir que una fotografía permite medir peso o calorías con exactitud. No inventar precisión ni resultados cuando la imagen sea insuficiente.
- Registrar estado del análisis (pendiente, completado, error) y permitir alternativa manual. Si no hay internet, conservar el registro local y ofrecer reintentar con autorización.
- No persistir fotografías en servidor por defecto; informar qué datos se envían al proveedor y sus condiciones de retención. El usuario decide si conserva imágenes localmente.

### Bienestar

Registro rápido: hora, hambre física 1–5, ansiedad/impulso 1–5, emoción, contexto, alimentos si se desea, desencadenantes posibles (estrés, fatiga, aburrimiento, restricción, café, alcohol u otros), estrategia utilizada y resultado. Analizar patrones con sueño, horarios y ayuno sin inferir causalidad ni diagnosticar. Usar lenguaje neutral y permitir omitir registros.

### 05B — Salud digestiva y colon irritable

Módulo independiente de primera versión. Objetivo: reconocer asociaciones personalizadas y mejorar decisiones alimentarias; no diagnosticar ni garantizar tolerancia.

- Vincular cada comida confirmada con ingredientes, porciones estimadas, preparación, condimentos, salsas, grasas y hora. Preservar versión histórica incluso si se edita la receta.
- Evaluación posterior editable: sin molestias, leves, moderadas, intensas o pendiente/no evaluada. Permitir múltiples observaciones varias horas después o al día siguiente. Pendiente no equivale a buena tolerancia. Recordatorios opcionales sujetos a capacidades PWA.
- Síntomas multiselección: distensión, gases, dolor abdominal, diarrea, estreñimiento, urgencia intestinal, náuseas y reflujo (distinguir síntoma digestivo superior). Intensidad 0–10, inicio, duración y notas. Permitir síntomas independientes de una comida concreta; deposiciones, frecuencia y escala de Bristol 1–7 opcional.
- Contexto: comidas anteriores, combinaciones, cantidades, preparación, ayuno, sueño, estrés y actividad. No atribuir automáticamente síntomas a la última comida.
- Historial por fecha, comida, ingrediente, preparación y síntoma; tendencias semanales/mensuales de días evaluados, intensidad, frecuencia y datos faltantes. Informe exportable para consulta gastroenterológica; PDF como formato propuesto.
- Motor estadístico reproducible: exposiciones evaluadas, episodios asociados, comparación con exposiciones sin síntomas y periodos comparables, ventanas temporales, cantidades, ingredientes concurrentes y posibles factores de confusión. Mostrar numerador, denominador, cobertura e incertidumbre; con pocos datos indicar evidencia insuficiente. No interpretar asociación como causalidad ni porcentaje como probabilidad clínica.
- IA interpreta resultados estructurados y explica hipótesis (porción, crudo/cocido, combinaciones, sueño, estrés); no sustituye cálculos ni inventa evidencia. Diferenciar tolerancia histórica favorable, asociación observada, evidencia insuficiente e ingrediente desconocido.
- Aplicar historial a recetas, planificación y menús: explicar motivos, alternativas y posibles ingredientes ocultos; no etiquetar alimentos definitivamente como seguros/peligrosos. No eliminar alimentos automáticamente ni recomendar dietas restrictivas, pruebas de reexposición o FODMAP permanentes. Validar fuentes y licencias de información FODMAP, considerando porción. Síntomas persistentes, intensos o señales de alarma requieren valoración médica.
- Datos sensibles: consentimiento, minimización de contexto enviado a IA, exportación y eliminación, sin logs clínicos ni datos reales en GitHub.

### Progreso y balance energético

- Peso, cintura y medidas configurables; fotos de progreso opcionales y privadas; promedio móvil y tendencias semanales/mensuales.
- Consumo estimado = suma de comidas y bebidas confirmadas y sus intervalos, sin duplicar bebidas vinculadas a comidas; indicar registros incompletos.
- Gasto estimado = energía total de fuente válida o estimación basal más actividad según modelo documentado, sin duplicar actividad incluida en una estimación de gasto total. No sumar energía activa a un total que ya la contiene.
- Balance = gasto menos consumo. Para rangos: mínimo = gasto mínimo − consumo máximo; máximo = gasto máximo − consumo mínimo. Ejemplo sintético: consumo 2050–2300 kcal, gasto 2550–2750 kcal, déficit estimado 250–700 kcal.
- Si el intervalo cruza cero, balance indeterminado; si faltan comidas o actividad, declarar cobertura insuficiente. No afirmar déficit real confirmado. Priorizar tendencias de siete días sobre un único día y no sugerir compensaciones.
- Estimar gasto inicialmente desde perfil y actividad manual; validar fórmula, unidades, supuestos y límites antes de implementar. Sueño y frecuencia cardiaca sirven como contexto, no como calorías adicionales arbitrarias.

## 4. Integración de salud — bloque 0.4 aprobado (PWA permanente)

Estrategia aprobada en planificación, con pruebas de dispositivo y autorizaciones aún pendientes. La PWA nunca accederá directamente a HealthKit ni exigirá migración nativa. Todas las integraciones son opcionales; el registro manual seguirá disponible.

### Apple Salud y Atajos (ruta prioritaria)

- Crear un atajo personal denominado Fasting Sync, mediante las acciones de consulta de muestras de Salud y envío de JSON por HTTPS de Atajos de Apple, cuando estén disponibles para cada categoría. No es una aplicación nativa propia. El usuario instala y autoriza el atajo explícitamente.
- Flujo previsto: Apple Salud (incluidos datos Huawei que realmente se hayan sincronizado) → Atajo → API de Cloudflare Workers → normalización y almacenamiento D1 de salud → PWA. Verificar en iPhone real las acciones disponibles, categorías, permisos, fuentes, unidades y comportamiento bloqueado. No asumir que Huawei transmite todas las métricas o que una automatización funciona siempre sin desbloquear.
- Sincronización manual con un toque y automatización por horario opcional, configurada por el usuario en Atajos. Importación incremental con ventana temporal solapada y deduplicación; indicar fecha de última sincronización exitosa, cobertura, errores y datos ausentes. Una ejecución fallida no equivale a cero actividad.
- Endpoint dedicado de escritura/importación, HTTPS y credencial específica, revocable, con alcance limitado a usuario y categorías autorizadas; sin acceso general de lectura, IA o administración. Emitir mediante sesión autenticada, rotar y revocar; no incluir secretos en un atajo público, URL, repositorio o logs. Validar esquema, tamaño, unidades, intervalos, frecuencia, permisos y duplicados. No enviar datos de salud sin consentimiento de sincronización.
- Importación histórica de Apple Salud: exportación desde Salud (perfil → Exportar todos los datos de salud), XML dentro de ZIP o XML compatible. Procesar localmente cuando sea posible, con selección de categorías y períodos, vista previa y confirmación. No cargar todo el archivo al servidor o IA. Limitar tamaño y expansión ZIP, parser seguro sin entidades externas, procesamiento incremental y pruebas con archivos grandes; alternativa manual si el dispositivo no puede procesarlo. Referencias oficiales: https://developer.apple.com/documentation/healthkit/ y https://support.apple.com/guide/shortcuts/welcome/ios.

### Huawei Health

- Primera opción: utilizar los datos de Huawei que realmente estén disponibles en Apple Salud mediante la sincronización autorizada de la app Huawei Health. Verificar permisos de escritura y registros reales por categoría en el dispositivo; no confundir permisos con datos existentes.
- Importación histórica desde copia de datos personales de Huawei (https://privacy.consumer.huawei.com/tool), condicionada a que el formato y contenido de la exportación real sean utilizables. Revisar muestra autorizada o anonimizada, seleccionar períodos/categorías y aplicar las mismas garantías de privacidad que Apple. No prometer exportación completa ni asumir formato fijo.
- API REST Huawei Health Kit con OAuth 2.0 como alternativa secundaria, solo si se obtiene autorización para este proyecto PWA. La documentación indica restricciones para desarrolladores individuales y aplicaciones no publicadas en AppGallery; verificar elegibilidad de cuenta/región, aprobación, scopes, endpoints, cuotas, términos y métricas antes de integrar. No constituir empresa ni crear app nativa solo para sortear restricciones. Referencias de partida: https://developer.huawei.com/consumer/en/doc/HMS-Guides/service_introduction-0000001050071661/ y https://developer.huawei.com/consumer/en/doc/HMSCore-Guides/server-app-auth-example-0000001071757151/.

### Datos, procedencia y conciliación

- Prioridad alta: peso, energía activa y en reposo (o total si está disponible y bien definido), pasos, entrenamientos, duración del sueño. Media: grasa corporal, masa muscular, frecuencia cardiaca, fases del sueño y frecuencia cardiaca en reposo. Baja/opcional: estrés y SpO2; no importarlos por defecto sin utilidad demostrada. Distancia y otras métricas solo si aportan contexto. No asumir que todas se pueden leer con Atajos o están sincronizadas por Huawei.
- Contrato común de importación: identificador interno y externo cuando exista, proveedor de transporte, fuente original/dispositivo, métrica, valor/unidad, inicio/fin, zona horaria, granularidad (muestra o agregado), fecha de importación, cobertura, versión y estado. Conservar procedencia y normalizar unidades sin inventar datos desconocidos.
- Deduplicación idempotente de reimportaciones y conciliación por métrica, intervalo y fuente prioritaria configurable. No sumar agregados diarios con muestras individuales o registros solapados de Apple y Huawei. No sumar energía de entrenamientos a energía activa/total que ya los contiene. Si hay fuentes incompatibles, mostrar discrepancia y permitir revisión; conservar datos originales autorizados. No tratar falta de datos como cero.
- Balance energético: utilizar energía activa + reposo solo si son compatibles, no solapadas y con cobertura suficiente; o total bien definido; si faltan datos, estimación alternativa claramente identificada. Sueño/frecuencia cardiaca son contexto y no calorías adicionales arbitrarias. No afirmar déficit real exacto.
- Centro de conexiones en Perfil: estado de fuentes, categorías autorizadas individualmente, última sincronización, importación de archivos, opción manual, prioridad de fuentes, revocación, exportación y eliminación. Permitir distinguir integrado, pendiente de autorización, no disponible y error. Datos exclusivos del dominio salud, sin acceso por defecto del futuro Recetario; no usar IA para importar o conciliar.

### Implementación y validación

Orden dentro del módulo 07: (1) modelo común y datos sintéticos; (2) registro manual e importador Apple; (3) atajo Fasting Sync y endpoint seguro; (4) sincronización incremental y automatización opcional; (5) integración con progreso/balance/sueño; (6) importador Huawei sujeto a muestra; (7) API directa Huawei solo con permiso. Diseñar contratos antes del módulo 06. Criterios: prueba en iPhone real de permisos, categorías efectivamente disponibles, datos Huawei presentes en Apple, ejecución manual y condiciones de bloqueo; reimportación sin duplicados, conciliación de intervalos, revocación efectiva, ausencia de métricas no autorizadas, importación local segura y alternativa manual. La viabilidad documental no acredita prueba de funcionamiento, permisos ni credenciales obtenidos.

## 5. Arquitectura técnica — bloques 0.1, 0.2 y 0.3 aprobados (integraciones 0.4 en sección 4)

**Decisión aprobada por el propietario el 2026-12-16.** No equivale a implementación ni validación en dispositivo.

| Componente | Tecnología aprobada |
|---|---|
| Lenguaje y frontend | TypeScript + React + Vite |
| Estilos e iconografía | Tailwind CSS + Lucide |
| PWA | Vite PWA + Workbox; manifest y service worker |
| Almacenamiento local | IndexedDB + Dexie.js |
| Backend y hosting | Cloudflare Workers + Workers Static Assets |
| Base remota | Cloudflare D1 (SQLite) |
| Validación de contratos | Zod |
| Pruebas | Vitest + Playwright; pruebas manuales en iPhone real |
| Organización | Arquitectura modular evolutiva hacia monorepo, GitHub como fuente oficial |
| Diseño | Google Stitch |

- Frontend mobile-first, sin Next.js ni dependencia nativa. Un despliegue inicial de frontend y API con Workers Static Assets; validar en iPhone instalación, actualización y almacenamiento offline.
- Local-first: IndexedDB mediante Dexie.js, esquema versionado, migraciones, persistencia de ayuno, perfil y registros; exportación/importación y recuperación frente a borrado de datos del navegador. D1 proporciona persistencia remota conforme a política de datos aprobada en 0.2.
- Organización objetivo: apps/fasting, packages/recipes, ingredients, inventory, culinary-profile, nutrition, shared-ui; backend/api, ai, health, database; docs y tests. Crear directorios y paquetes cuando tengan contenido real. apps/recetario se incorporará en el futuro, no ahora. Separar dominio y UI; contratos reutilizables; validación de entradas en servidor con Zod.
- Funciones offline: temporizador, registros manuales, inventario, recetas ya guardadas, hidratación, síntomas, peso, historial y compras. IA, sincronización Huawei y sincronización entre aplicaciones requieren conexión. No confundir respaldo local con garantía de persistencia.
- Priorizar el nivel gratuito de infraestructura cuando cubra uso personal; verificar límites, condiciones y costos reales antes de desplegar. La API de IA se factura independientemente de ChatGPT; su proveedor y presupuesto están aprobados en 0.3, pendientes de verificación de acceso y costos reales.
- Backend mínimo para solicitudes IA con visión y importaciones de salud y sincronización por Atajos; API Huawei condicionada a autorización; credenciales y tokens protegidos del lado servidor, autenticación y autorización, validación de archivos, límites de tamaño y frecuencia, control de costos. Nunca exponer claves en el frontend o repositorio.
- Mantener datos de salud locales cuando sea posible; enviar solo información necesaria y consentida. Cifrado en tránsito y almacenamiento servidor si se usa, política de retención y borrado, respaldos, sin logs con fotos, datos clínicos ni tokens. Evaluar requisitos legales antes de uso por terceros.
- IA con salida estructurada, esquema validado, separación de instrucciones y texto detectado (los menús, etiquetas, recibos y textos extraídos son datos no confiables), errores controlados, edición humana antes de registrar.
- Offline: funciones básicas y datos guardados; análisis IA y sincronización requieren conexión. No prometer tareas de fondo ni notificaciones fiables con PWA cerrada; comprobar limitaciones de iOS. Actualizaciones mediante estrategia de versiones, aviso y recarga controlada; evitar perder registros.
- Hosting y base de datos remota ya aprobados (Workers Static Assets y D1). Autenticación Google, R2, sincronización y política de respaldo aprobados en 0.2. Proveedor/modelos IA y presupuesto aprobados en 0.3, pendientes de validación técnica; mecanismos concretos de cifrado, sesión y restauración pendientes de especificación y pruebas. No asumir que sus servicios son gratuitos. Evitar implementar infraestructura compleja sin necesidad.

Modelo de datos preliminar: Profile, Preferences, FastSession, MealPlan, Recipe, ShoppingItem, MealEntry, FoodEstimate, MenuAnalysis, WellbeingEntry, Measurement, ActivityRecord, DailyBalance, SyncState, Consent, CulinaryProfile, Ingredient, InventoryItem, InventoryMovement, ReceiptImport, PurchaseLine, RecipeVersion, RecipeFeedback, MealPreparation, DigestiveObservation, BowelMovement, FoodAssociationSummary, BeverageEntry, HydrationPreference y ReminderPreference. Separar inventario, compra, preparación, consumo y observaciones posteriores. Definir campos, relaciones, IDs, unidades, fechas y reglas de eliminación en el módulo correspondiente; no tratar estos nombres como esquema ya aprobado.

### 0.2 — Almacenamiento, sincronización, respaldo y privacidad (aprobado)

Decisión aprobada por el propietario. No equivale a implementación. Los mecanismos concretos de cifrado, autorización y recuperación deben especificarse y probarse antes de introducir datos reales.

1. **Local-first + nube:** IndexedDB/Dexie registra inmediatamente los cambios, incluso offline; API de Workers y D1 sincronizan los datos autorizados cuando la PWA está activa y tiene conexión. Sincronización de salud y cocina configurable por separado, con consentimiento explícito para datos sensibles; no prometer ejecución en segundo plano en iOS.
2. **Separación de dominios:** bases D1 distintas para salud privada y cocina/compras compartibles; configuración general y específica de cada app. Salud incluye ayunos, medidas, consumo personal de comidas y bebidas, hidratación, síntomas, deposiciones, actividad, sueño, bienestar y balance energético. Cocina incluye recetas/versiones, ingredientes, inventario, compras, precios y preferencias culinarias. Identificadores estables, permisos por usuario, aplicación y dominio, comprobados en servidor para cada operación. Una sesión del futuro Recetario no accede a salud por defecto; separar bindings/servicios de acceso cuando corresponda y probar aislamiento. Las asociaciones digestivas no son preferencias culinarias públicas.
3. **Cloudflare R2:** almacenamiento privado de fotografías autorizadas y respaldos versionados; D1 conserva referencias y permisos, no binarios. Menús, recibos, etiquetas, despensa y fotos de análisis son temporales por defecto; conservar resultados confirmados, no la imagen original salvo elección explícita. Fotos de comidas, recetas y progreso opcionales; progreso corporal separado y sin acceso desde Recetario. Comprimir y eliminar metadatos innecesarios antes de enviar; validar tamaño, tipo y permisos; evitar URLs públicas. No prometer borrado inmediato en el proveedor de IA sin verificar su política.
4. **Autenticación:** Google mediante OpenID Connect y flujo estándar de autorización; sesión segura gestionada por backend, identidad estable del proveedor, acceso limitado al propietario inicialmente. No almacenar tokens sensibles en IndexedDB ni confiar en permisos del frontend; validar estado/nonce y PKCE según flujo, cookies seguras, CSRF, cierre/revocación de sesión y separación de permisos por app. Definir comportamiento offline y bloqueo del dispositivo, borrado de datos locales al cerrar sesión cuando proceda, sin perder cambios pendientes sin aviso. No construir contraseñas propias.
5. **Sincronización:** cola transaccional local (outbox), identificadores únicos de operación y entidad, versiones del servidor, reintentos idempotentes, backoff, cursor de cambios y estados visibles (local, pendiente, sincronizado, conflicto/error). No depender únicamente del reloj del cliente ni sobrescribir silenciosamente cambios incompatibles. Resolver ediciones concurrentes mediante revisión/merge explícito; movimientos de inventario independientes y reversibles, eliminaciones propagadas mediante marcas de borrado con política de retención. Pruebas de reintentos, duplicados, desconexión y conflictos. No sincronizar categorías desactivadas.
6. **Respaldos:** copias versionadas diarias en nube para datos autorizados, retención inicial de 30 días, almacenamiento privado en R2, tarea de backend programada, verificación de integridad y restauración ensayada. No confundir sincronización con backup ni asumir que exportar varias bases por separado produce instantánea coherente: definir consistencia, versiones y manifiesto. Datos solo locales requieren exportación manual si no se autorizan respaldos remotos. Los respaldos también respetan el aislamiento de salud y cocina.
7. **Exportar/importar/restaurar:** JSON versionado, validación de esquema, vista previa, protección mediante cifrado con contraseña como opción y mecanismo de recuperación documentado. CSV/PDF para informes específicos cuando corresponda. Restaurar sin duplicar, con opción de revisión y copia previa; advertir si reemplaza datos. Nunca guardar copias reales ni credenciales en GitHub. Definir tratamiento de borrados en copias y expiración de retención.
8. **Conservación de fotos opcional:** consentimiento independiente por clase de imagen; por defecto no conservar fotos de análisis en servidor. Permitir revisar y eliminar imágenes y referencias; la eliminación debe contemplar copias y retención. No confundir foto de receta compartible con foto privada de consumo.
9. **Contexto selectivo para IA:** enviar solo datos pertinentes y autorizados. Recetas: inventario/preferencias; comida: foto y porciones; menú: foto y asociaciones digestivas relevantes si se autoriza; patrones: estadísticas y registros mínimos; recibos: texto/imagen sin datos de pago innecesarios. Cálculos energéticos, estadísticas, restricciones, inventario y sincronización mediante código determinista. No enviar historial completo ni información clínica irrelevante. Validar retención, uso para entrenamiento, subprocesadores y condiciones del proveedor en 0.3.
10. **Controles de privacidad:** consentimiento granular para sincronizar cocina y salud, respaldos, conservar fotos de comida/recibos/progreso y personalización culinaria/digestiva. Opciones para exportar, eliminar, revisar permisos y revocar Huawei. Los datos de salud no se transfieren por defecto al Recetario. Cifrado en tránsito, protección de datos almacenados y secretos de servidor; definir cifrado a nivel de aplicación y gestión de claves para datos sensibles/respaldos antes de producción. No afirmar cifrado de extremo a extremo si el backend necesita leer datos para procesamiento.

Criterios de aceptación: registrar offline y recuperar después de reconexión sin duplicados; cambio de teléfono recupera datos autorizados; restauración real verificada; permisos de Recetario no permiten leer salud; desactivar consentimiento impide nuevas transferencias; reintentos, conflictos, borrados y fotos privadas cubiertos por pruebas. Costos de Workers/D1/R2 y autenticación sujetos a cuotas y condiciones vigentes; objetivo de infraestructura básica cercano a cero para uso personal, no garantía. IA se decide en 0.3.

### 0.3 — Inteligencia artificial y costos (aprobado)

Aprobado por el propietario: OpenAI como proveedor inicial; GPT-6.2 Sol como modelo principal y GPT-5.4 mini como secundario; modo equilibrado predeterminado; presupuesto máximo mensual inicial configurable de USD 10. Esta es una decisión de planificación: confirmar IDs exactos de API, acceso de la cuenta, capacidades, niveles de razonamiento, tarifas y términos vigentes antes de implementar. No se han contratado APIs ni medido costos o precisión reales.

- Motor central en Workers, con interfaz de proveedor y configuración de modelos por operación, sin IDs incrustados en la PWA. Preparar adaptadores futuros para Claude y Gemini, sin contratarlos ni ejecutar solicitudes paralelas por defecto. Los modos y escalamiento respetan presupuesto, consentimiento y calidad validada.
- Modo económico: mini prioritario con escalamiento cuando la tarea lo justifique. Equilibrado: Sol para tareas de interpretación/recomendación y mini para extracción rutinaria. Máxima calidad: Sol con mayor razonamiento en operaciones complejas cuando sea compatible; no usar Astra de forma habitual. No hacer depender funciones básicas de IA.
- Enrutamiento inicial: mini con razonamiento bajo para recibos, etiquetas y clasificación simple de ingredientes; Sol bajo para despensa; Sol bajo/medio para fotos de comidas; Sol medio para menús, recetas, perfil culinario y planificación; Sol medio/alto para interpretación de patrones digestivos y alto para tendencias mensuales. Estos niveles son hipótesis a probar; si un modelo no ofrece un nivel, seleccionar el equivalente admitido. Escalar reconocimiento ambiguo o complejo, no confundir razonamiento alto con certeza.
- IA interpreta imágenes, texto y resultados estadísticos; código determinista calcula nutrientes de alimentos conocidos, balance energético, asociaciones, hidratación, ayuno, costos, inventario, restricciones, sincronización y gráficas. Escaneo de códigos de barras mediante fuentes de productos. Dictado del teclado de iPhone inicialmente, sin API de transcripción obligatoria. Nunca escribir directamente en la base a partir de una inferencia; validar salida estructurada con Zod y reglas del dominio, y solicitar confirmación cuando corresponda.
- Memoria estructurada persistente: culinaria, digestiva, nutricional e inventario; recuperar únicamente contexto pertinente y consentido, mantener editable/eliminable y separar inferencias de preferencias explícitas. No entrenar modelos propios, ni incorporar agentes autónomos o base vectorial en V1 sin necesidad demostrada. Fasting y Recetario comparten servicios culinarios, no historial de salud por defecto.
- Fuentes nutricionales candidatas: ICBF/TCAC para alimentos colombianos, USDA FoodData Central, Open Food Facts, etiquetas y registros personales confirmados. Verificar licencias, cobertura, unidades, versiones y trazabilidad; diferenciar alimentos crudos/cocidos, porciones, densidad y datos desconocidos. No inventar precisión calórica. Guardar resultados confirmados y recalcular sin IA cuando sea posible.
- Optimización: comprimir imágenes sin perjudicar lectura, eliminar EXIF, reutilizar resultados con clave de versión/contexto y permisos, evitar duplicados, limitar entrada/salida y razonamiento, reintentos acotados y medición de uso real. No reutilizar datos de otro usuario ni resultados obsoletos como si fueran actuales.
- Presupuesto: USD 10/mes inicial configurable; no es cuota fija. Panel de consumo por operación/modelo, alertas y límite efectivo en servidor, reserva de costo antes de solicitudes concurrentes, conciliación con tokens facturados, política de reintentos y bloqueo al alcanzar el límite. El límite interno es una protección, no garantía absoluta de factura del proveedor; contemplar solicitudes en curso, impuestos, tarifas cambiantes y diferencias de tokenización. Mantener funciones manuales y offline activas. No confundir suscripción ChatGPT con facturación API.
- Privacidad: claves solo servidor; contexto selectivo de 0.2; no usar modalidades gratuitas que entrenen con datos personales. Revisar políticas de entrenamiento, retención, subprocesadores, transferencias, elegibilidad y restricciones de uso médico antes de enviar información real. Usar Responses API con store:false cuando corresponda, sin afirmar retención cero; consentimiento granular, sin registros sensibles ni fotos en logs. No enviar datos de salud a proveedores alternativos sin validar términos y autorización. No diagnosticar ni ofrecer tratamiento autónomo.
- Validación previa a producción: comparar mini y Sol con conjunto sintético o autorizado de fotos de platos, menús y recibos colombianos, etiquetas, recetas con restricciones y resúmenes digestivos; medir exactitud de extracción, campos desconocidos, cumplimiento de esquema/restricciones, errores, latencia y costo real por tarea. Validar asociaciones con estadísticas reproducibles y no causalidad. Actualizar enrutamiento solo con evidencia. Probar límites de gasto, privacidad y alternativas manuales.

Escenario de referencia, no cotización ni resultado medido: 190 operaciones/mes, margen adicional 50%, estimaciones previas de tarifas y tokens para comparar modelos. Recalcular desde el desglose de operaciones y tarifas verificadas antes de fijar proyecciones; no perpetuar cifras aproximadas del chat como facturación real. Objetivo: calidad suficiente con gasto controlado, no minimizar tokens a costa de exactitud.

### Evolución futura: Recetario como segunda PWA (decisión aprobada)

Construir primero Fasting, sin desarrollar dos aplicaciones en paralelo. A futuro, crear una segunda PWA independiente orientada a gastronomía, con su propia URL, manifest, icono, navegación y despliegue, sin exigir metas de peso, ayuno o evaluación de salud. No mantener productos distintos mediante ramas Git permanentes. Preparar una arquitectura modular evolutiva hacia monorepo, reutilizando servicios y paquetes; no crear infraestructura o carpetas vacías prematuramente.

- Compartir mediante API autenticada una biblioteca canónica de recetas, ingredientes, inventario, listas de compras, perfil culinario, datos nutricionales y servicios IA, según permisos. Evitar duplicar registros y mantener identificadores estables, versiones de recetas, contratos y migraciones compatibles. Las valoraciones culinarias explícitamente autorizadas pueden alimentar el perfil compartido.
- Mantener exclusivos de Fasting los ayunos, peso, actividad, bienestar, síntomas y asociaciones digestivas. Separar dominios y permisos del lado servidor; una sesión de Recetario no debe poder consultar salud por defecto. No enviar contexto de salud al Recetario ni a la IA gastronómica sin autorización específica y minimización. La nutrición de una receta no equivale al historial clínico personal.
- El futuro Recetario permitirá crear y guardar recetas elaboradas con ChatGPT, editar versiones, fotografías, colecciones, escalado de porciones y unidades, modo cocina con temporizadores, costos, compras, exportación/compartición y colaboración con IA. Definir formato estructurado de importación/exportación (p. ej. JSON versionado, con alternativa de texto revisable); no asumir acceso automático a conversaciones de ChatGPT. Fasting podrá consultar la misma receta y registrar consumo de una versión concreta sin duplicar la biblioteca.
- Almacenamiento offline por aplicación: PWA de distintos orígenes no comparte IndexedDB automáticamente. Diseñar sincronización mediante API y almacenamiento canónico con permisos, control de conflictos, idempotencia y exportación; según política aprobada en bloque 0.2. No exponer claves de IA en clientes.
- Organización objetivo aprobada como dirección arquitectónica en 0.1: apps/fasting, apps/recetario (futuro), packages/recipes, ingredients, inventory, culinary-profile, nutrition, ai, shared-ui; backend/ y docs/. Extraer paquetes al existir límites claros de reutilización; no imponer herramientas de monorepo complejas de inicio.
- Etapas: Fasting modular → implementar y validar 03A/03B en uso real → crear segunda PWA → reutilizar servicios/datos con permisos y pruebas de aislamiento. No añadir Recetario al alcance de implementación de la primera versión de Fasting. Criterio de arquitectura inicial: lógica culinaria independiente de la UI y del dominio salud; contratos de recetas/versiones reutilizables; futura separación sin duplicación obligatoria.

### 0.5 — Identidad visual y Google Stitch (aprobado)

Ritmo como nombre provisional del producto; conservar repositorio Fasting. Dirección Editorial Premium + Liquid Glass, minimalismo orgánico y paleta mineral neutra (marfil #F7F5EF, gris perla #E9E7DF, arena #D1C4B4, mineral #C7C8BD, verde piedra #686E63, carbón #292B28). Logotipo Sacramento sobre Jost en mayúsculas de baja opacidad; Jost para toda la interfaz. Transparencia de referencia 65% (superficie al 35% de opacidad en claro, tinte adaptado en oscuro), blur 24 px, bordes redondeados translúcidos, navegación flotante, temas claro/oscuro/automático, iconos Lucide, contraste accesible y fallback sólido/reducción de movimiento. No reutilizar la paleta azul/verde de exploraciones anteriores como identidad principal. Componentes compartibles con futuro Recetario, sin anticipar su implementación.

[DESIGN.md](DESIGN.md) contiene tokens, tipografía, reglas, estados, accesibilidad, navegación y el brief definitivo para Stitch. Primera entrega: tres variantes de composición de Hoy con identidad aprobada y versión oscura de la recomendada; estados y componentes reutilizables, solo datos ficticios. No generar toda la app ni asumir que código de Stitch es apto para producción. Validar propuesta con el propietario antes de pasar a Codex. Logotipo vectorial/icono, contraste real y desempeño en iPhone aún pendientes. Nombre comercial definitivo y disponibilidad legal no verificados.

## 6. Hoja de ruta modular

| Módulo | Alcance | Criterio de salida | Estado inicial |
|---|---|---|---|
| 0 Fundamentos | Alcance, arquitectura, privacidad, costos, integraciones y diseño | Bloques 0.1–0.5 aprobados, README y DESIGN.md actualizados; riesgos técnicos identificados | Cerrado en planificación; implementación pendiente |
| 1 Perfil y configuración | Datos, objetivos, duración editable, horarios, preferencias, consentimiento | Perfil editable persistente; sin datos reales en código | 1.1–1.3 cerrados en diseño; 1.4A implementada, pendiente de revisión |
| 2 Ayuno | Hoy, inicio/fin, temporizador, edición, calendario, avisos | Funciona offline, tras cerrar/reabrir y cruzar medianoche | Pendiente |
| 3 Alimentación | Plan semanal, recetas, registro manual, compras y preparación | Plan editable genera compras; consumo confirmado sin duplicados | Pendiente |
| 03A Inventario | Listado, selección, entradas multimodales, recibos y precios | CRUD offline, revisión antes de importar, deduplicación y movimientos reversibles | Pendiente |
| 03B Recetas y perfil culinario | Generación con restricciones, recetario, preferencias y valoraciones | Validar ingredientes, faltantes visibles, preferencias editables y versiones | Pendiente |
| 03C Hidratación | Bebidas, volúmenes, historial, recordatorios, nutrición y digestión | CRUD offline, totales y calorías sin duplicados, avisos configurables, historial integrado | Pendiente |
| 4 Cámara e IA | Comidas, menú, etiquetas, corrección, rangos | Captura y análisis seguros, editable, errores y alternativa manual | Pendiente |
| 5 Bienestar | Hambre, ansiedad, patrones y estrategias | Registro rápido neutral y revisión de tendencias | Pendiente |
| 05B Salud digestiva | Síntomas, tolerancia, deposiciones, asociaciones y recomendaciones | Evaluación posterior, datos faltantes diferenciados, asociaciones reproducibles sin causalidad, integración con recetas y menús | Pendiente |
| 6 Progreso y déficit | Peso/medidas, gasto, consumo, incertidumbre y tendencias | Cálculos probados, cobertura visible, sin duplicar gasto | Pendiente |
| 7 Integraciones de salud (Huawei y Apple) | Atajos Fasting Sync, importación XML/ZIP, archivos Huawei, API directa condicionada y deduplicación | Prueba real autorizada, permisos y conciliación verificados o alternativa manual documentada | Pendiente |
| 8 Plataforma y seguridad | Backend, almacenamiento, privacidad, respaldos y sincronización | Pruebas de seguridad, restauración y control de costos | Pendiente |
| 9 Publicación y pruebas | iPhone, offline, actualizaciones, auditoría y despliegue | Prueba de instalación y actualización sin pérdida de datos | Pendiente |

El orden es funcional, no una secuencia rígida de dependencias técnicas: la base PWA y almacenamiento se preparan antes del módulo 1; el backend seguro mínimo antes de cualquier IA, incluidos 03A/03B; preparar contratos de ingredientes, recetas y observaciones digestivas desde módulo 3 para preservar historial; el contrato de datos de actividad antes del módulo 6; validar temprano Atajos, categorías Huawei/Apple y formatos de importación para evitar bloquear la arquitectura. El módulo 8 consolida seguridad y plataforma, no pospone la seguridad hasta el final. No desarrollar todos los módulos simultáneamente. Mantener 03A y 03B reutilizables para el futuro Recetario, sin adelantar su desarrollo.

## 7. Organización del proyecto y herramientas

Proyecto ChatGPT: Fasting & Nutrition PWA; nombre visible provisional Ritmo. Chat 00 — Dirección general: decisiones, estado y coordinación. Chats especializados solo cuando se necesiten: 01 Experiencia y diseño, 02 Perfil y objetivos, 03 Ayuno, 04 Alimentación, 05 Cámara e IA, 06 Progreso y déficit, 07 Integraciones de salud (Huawei y Apple), 08 Backend y seguridad, 09 PWA y publicación, 10 Pruebas y auditoría. Bienestar se trata como módulo propio dentro de un chat dedicado si hace falta; esta estructura de chats no sustituye la numeración del roadmap.

- ChatGPT: dirección de producto, reglas, criterios de aceptación, especificaciones, prompts y revisión de entregas. No reiniciar descubrimiento en cada chat.
- Google Stitch: exploración visual, wireframes, variantes y sistema de diseño; entregar brief concreto por pantalla y preservar decisiones aprobadas. No asumir que su código exportado está listo para producción.
- Codex: implementador principal; inspeccionar repositorio, crear cambios acotados, pruebas, commits y despliegue. No declarar una implementación sin evidencia.
- Claude: auditor independiente de arquitectura, UX, lógica, accesibilidad, seguridad y código. Entregar hallazgos reproducibles y severidad. Codex corrige; evitar modificaciones concurrentes de una misma rama.

Ciclo por módulo: (1) leer README y estado del repositorio; (2) cerrar únicamente requisitos faltantes y criterios de aceptación; (3) generar brief visual en ChatGPT; (4) usar Stitch si hay UI nueva; (5) aprobar propuesta con el propietario; (6) preparar tarea acotada para Codex; (7) implementar y probar; (8) revisar con Claude cuando corresponda; (9) corregir; (10) actualizar documentación y registrar commit. No marcar completado sin pruebas ni aprobación correspondiente.

## 8. Instrucciones obligatorias de continuidad para asistentes

Antes de responder sobre el proyecto o comenzar un módulo, leer este README desde la rama principal vigente y los documentos de decisión existentes. Para diseño o UI leer también [DESIGN.md](DESIGN.md). Si no hay acceso, decirlo y pedir el enlace o copia; no inventar contexto. Consultar archivos y commits reales cuando la pregunta sea sobre implementación.

- Este repositorio es la referencia persistente. Las decisiones explícitas más recientes del propietario tienen prioridad; documentarlas antes de continuar. No sustituir decisiones por inferencias de memoria. Distinguir confirmado, propuesta, pendiente e implementado.
- Nunca mezclar este producto con otros proyectos del propietario. No cambiar de objetivo, iniciar otro plan ni pedir nuevamente información ya documentada. No repetir cuestionarios de salud si estamos trabajando en un módulo de software.
- Preservar la decisión de un futuro Recetario como segunda PWA, con servicios culinarios reutilizables y datos de salud aislados. No crear una rama permanente para otro producto ni adelantar su implementación.
- Mantener PWA como restricción no negociable; buscar soluciones web o alternativas manuales ante limitaciones. No proponer migración nativa como ruta futura.
- Avanzar poco a poco, un módulo activo a la vez. Presentar decisiones pendientes concretas, no abrir todos los chats ni generar código masivo sin alcance aprobado.
- Conservar alcance ya confirmado: ayuno flexible, alimentación, compras, fotografía de menús y comidas, calorías aproximadas, balance energético, bienestar, salud digestiva, hidratación y registro de bebidas, inventario persistente y multimodal con recibos, recetas con selección y restricciones, perfil culinario editable y datos Huawei/Apple por vías web compatibles.
- Mantener datos personales fuera del repositorio, ejemplos sintéticos y recomendaciones no punitivas. Validar capacidades de integraciones y APIs con documentación actual antes de implementarlas.
- Al cerrar cada sesión, registrar qué se decidió, qué cambió, qué falta, pruebas, riesgos y el siguiente paso exacto. No afirmar sincronización, commit, publicación o prueba sin verificarla.
- Documentación vigente: README.md (alcance, decisiones y continuidad) y [DESIGN.md](DESIGN.md) (identidad visual, tokens, componentes, estados y brief Stitch). Documentos previstos cuando hagan falta: PRODUCT.md, [ROADMAP.md](ROADMAP.md) (fases de Ritmo Life), DECISIONS.md, DATA_MODEL.md, UI_SPEC.md. No fragmentar documentos sin necesidad. Si se crean, enlazarlos y actualizar las referencias sin duplicar versiones contradictorias.

Prompt de reanudación: «Lee primero el README.md vigente del repositorio Fasting y revisa el estado real del código. Continúa desde el módulo activo y el siguiente paso documentado. Respeta las decisiones aprobadas y la restricción PWA permanente. No vuelvas a diseñar el producto desde cero ni mezcles otros proyectos. Indica solo los puntos pendientes y la próxima entrega concreta».

## 9. Punto de reanudación

Módulo 0 — Fundamentos: cerrado en planificación. Bloques 0.1–0.5 aprobados; hidratación 03C y futuro Recetario preservados. Fase 01 — Experiencia y diseño: primera y segunda entregas Stitch recibidas, Editorial Calm 2.0 aprobada expresamente el 2026-12-17 como composición principal en claro/oscuro; exploración de variantes cerrada. Componentes y navegación revisados estáticamente; especificación y ajustes obligatorios en DESIGN.md v1.1. Módulo 1.1 aprobado: ocho decisiones UX. Brief 1.2 y entrega visual 02.1 completados; 1.3 cerrado por aprobación expresa. [DESIGN.md v1.2](DESIGN.md) conserva referencias, contrato UX y correcciones obligatorias. 1.4A integrada; 1.4B.1 aprobada, 1.4B.2 preparada; después 1.4B.3–5, 1.4C onboarding, 1.4D Perfil y 1.5 pruebas/auditoría. No iniciar módulo 2 todavía. No reabrir identidad ni stack, ni iniciar cuestionario de salud.

Pendientes concretos: archivar exportaciones originales de Stitch en repo (ZIP recibido y referencias con SHA-256 en DESIGN.md), aplicar ajustes documentados a Editorial Calm 2.0, activos de marca finales y disponibilidad del nombre comercial, pruebas de renderizado, contraste y rendimiento en iPhone, especificación y pruebas de seguridad, cifrado, autenticación y restauración, validación de modelos IA, costos y privacidad, prueba de Atajos en iPhone, permisos y categorías reales Huawei/Apple, formatos de importación y eventual autorización Huawei Health Kit, criterios de aceptación detallados por módulo. Los HTML de Stitch son prototipos; no hay evidencia de código funcional, despliegue ni integración API.

Historial de decisiones: 2026-12-16 — alcance inicial, cámara para menús y comidas, balance estimado, Huawei Health, PWA permanente, organización modular y respaldo maestro. 2026-12-16 — ampliación: 03A inventario editable y multimodal (incluye recibos), 03B recetas según selección y extras, aprendizaje culinario, 05B salud digestiva y asociaciones. Se conserva numeración previa. Detalles opcionales de costos, PDF y umbrales estadísticos pendientes de especificación. No hay implementación acreditada. 2026-12-16 — aprobado futuro Recetario como PWA independiente, biblioteca y servicios culinarios compartidos, salud aislada, arquitectura modular evolutiva hacia monorepo; implementación futura fuera de primera versión. 2026-12-16 — bloque 0.1 aprobado: React, TypeScript, Vite, Tailwind CSS, Lucide, Vite PWA/Workbox, IndexedDB/Dexie, Cloudflare Workers/Static Assets/D1, Zod, Vitest, Playwright y arquitectura modular. Siguiente bloque 0.2; ninguna implementación acreditada. 2026-12-16 — bloque 0.2 aprobado: local-first + nube, bases D1 de salud y cocina separadas, R2 privado para imágenes y respaldos, autenticación Google, cola/versiones, respaldo diario 30 días, exportación/importación/restauración, fotos opcionales, contexto IA selectivo y privacidad granular. Siguiente bloque 0.3; ninguna implementación acreditada. 2026-12-16 — bloque 0.3 aprobado: OpenAI, GPT-6.2 Sol principal y GPT-5.4 mini secundario, tres modos de IA, presupuesto inicial configurable USD 10/mes, memoria estructurada, fuentes nutricionales, pruebas y controles. Se incorpora 03C hidratación: registro de bebidas, volumen, recordatorios e integración energética y digestiva. Siguiente bloque 0.4. No hay implementación acreditada. 2026-12-17 — bloque 0.4 aprobado: PWA permanente, Apple Salud mediante Atajos/Fasting Sync como ruta prioritaria, importación histórica XML/ZIP y Huawei según formato, API directa Huawei condicionada a permisos, sincronización manual y automatización opcional, consentimiento granular, procedencia/deduplicación, registro manual y procesamiento local seguro. Pendiente prueba real; siguiente bloque 0.5 identidad visual y Stitch. 2026-12-17 — bloque 0.5 aprobado: nombre provisional Ritmo, Sacramento + Jost, Editorial Premium + Liquid Glass, paleta mineral neutra, transparencia 65%, blur 24 px, navegación flotante de cinco destinos, temas claro/oscuro/automático, accesibilidad y diseño modular en Stitch. DESIGN.md creado con brief definitivo. Módulo 0 cerrado en planificación; siguiente entrega visual Hoy. No hay implementación ni integración acreditada. Actualizar esta sección al aprobar cambios posteriores.

2026-12-17 — fase 01: el propietario aprueba Editorial Calm 2.0 como composición principal de Ritmo. Se conserva identidad, paleta, fuentes, transparencia y navegación aprobadas; DESIGN.md v1.1 registra orden, componentes, estados, revisión estática, ajustes y criterios de validación. Pendientes copia de exportaciones originales a repo, renderizado y accesibilidad real, activos finales y aplicación de ajustes durante implementación. Siguiente: brief de módulo 1. No hay implementación acreditada.

2026-12-17 — módulo 1.1: el propietario aprueba expresamente las ocho decisiones: (1) configuración de seis pantallas, guardado progresivo y reanudación; (2) configuración local sin sesión obligatoria, Google para acceso autenticado/servicios remotos; (3) objetivos múltiples y opcionales; (4) ayuno flexible, habitual o desactivado, duración editable; (5) Perfil como centro de categorías; (6) datos de salud opcionales y editables fuera de la configuración inicial; (7) consentimientos independientes desactivados inicialmente; (8) visibilidad granular de métricas y control general desde Hoy. Se preservan DESIGN.md v1.1, Editorial Calm 2.0 y todas las decisiones del módulo 0. Módulo 1.2: brief de entrega 02 preparado en [docs/design/stitch/entrega-02/BRIEF.md](docs/design/stitch/entrega-02/BRIEF.md). Pendiente generar prototipos, revisar exportaciones y obtener aprobación visual. No hay implementación ni pruebas acreditadas. No iniciar Codex ni otros módulos todavía.

2026-12-17 — módulo 1.3: el propietario aprueba entrega visual 02.1, cierra exploración de perfil/configuración y conserva todas las correcciones pendientes. DESIGN.md v1.2 registra referencias de ZIP, campos/estados, P0 privacidad (R2 privado, no Google Drive; Apple Salud vía Atajos; diez autorizaciones desactivadas), P1 coherencia de perfil/ayuno y ajustes técnicos/accesibilidad; no se acepta el rango personalizado 10–18 h del prototipo sin decisión posterior. Se conserva Editorial Calm 2.0 y arquitectura aprobada. Tarea [1.4A base PWA](docs/tasks/1.4A-base-pwa.md) preparada y no ejecutada; alcance: shell, tokens, componentes base, manifest/SW, dependencias locales y pruebas, sin modelo de dominio, onboarding ni servicios remotos. Pendientes: archivar originales, renderizado y pruebas iPhone, activos definitivos, validar seguridad antes de datos reales, ejecutar y revisar 1.4A. No hay implementación, despliegue ni pruebas funcionales acreditadas. No avanzar automáticamente a 1.4B ni a otros módulos.

**1.4A — Base técnica PWA.** Implementación local disponible para revisión del propietario y Claude. La validación en Chromium y las comprobaciones pendientes en Safari, iPhone y VoiceOver están registradas en la tarea.

**1.4A.1 — Auditoría independiente.** Las correcciones de tema global, reflow y contraste reproducible se detallan junto a la deuda técnica de preparación para 1.4B. [Registro de 1.4A.1](docs/tasks/1.4A-base-pwa.md#14a1--correcciones-de-la-auditoría-independiente).


2026-12-18 — PR #1 fusionado por squash (6a152e3cd47afe1e1b5aa2e1bb6b51029b99cef9). 1.4A/1.4A.1 cerradas; pruebas iPhone y auditoría integral pendientes. Propietario aprueba B.1–B.8 y D01–D05, incluido rango de ayuno 10–16 h en pasos de 30 min (prevalece sobre rango pendiente de DESIGN v1.2). [Contrato 1.4B.1](docs/data/1.4B.1-contract.md). Orden: 1.4B.2 preparación técnica, 1.4B.3 Dexie/Zod, 1.4B.4 persistencia/migraciones/recuperación, 1.4B.5 auditoría. [Tarea 1.4B.2](docs/tasks/1.4B.2-persistence-readiness.md) preparada, no ejecutada. No despliegue.

**1.4B.2 — Preparación técnica.** [Protocolo de actualización, pruebas y límites](docs/tasks/1.4B.2-persistence-readiness.md#implementación) disponibles para revisión. El escenario sintético de ediciones se puede abrir en `/demo?edicion=1`. 1.4B.3 sigue pendiente.


2026-12-18 — PR #2 integrado por squash (6b2cf65421e1d269c865e9e6cec371bc27a629e9). 1.4B.2 cerrada; WebKit/Safari/iPhone pendientes. D06–D17 aprobadas y consolidadas en [contrato de datos](docs/data/1.4B.1-contract.md). Siguiente [1.4B.3A](docs/tasks/1.4B.3A-domain-contracts.md): dependencias, esquemas, tipos y pruebas, sin abrir bases. Después 3B repositorios, 3C CRUD/pruebas, 4 migraciones/borradores/recuperación, 5 auditoría. Borradores recuperables obligatorios antes de formularios reales. No despliegue.


2026-12-18 — PR #3 integrado por squash (263371d8fb295b511364acc05ec563d571bd7d92). 1.4B.3A y 1.4B.3A.1 cerradas, D18–D19 y F-01 incorporadas. Siguiente [1.4B.3B — Bases Dexie y repositorios](docs/tasks/1.4B.3B-local-repositories.md), preparada sin ejecutar. Las tres tablas de operaciones/borradores se reservan estructuralmente sin escritura hasta 1.4B.4. No despliegue ni datos reales. WebKit/Safari/iPhone y auditoría integral pendientes.

**1.4B.3B — Bases Dexie y repositorios.** Implementación en revisión. Las tres bases se abren por solicitud explícita y el shell aún no las utiliza. [API, verificación y límites](docs/tasks/1.4B.3B-local-repositories.md#implementación-para-revisión).


2026-12-18 — PR #4 integrado por squash (332be812e5e84e07b3a913bb5ec09abc2e62c14b). 1.4B.3B y 1.4B.3B.1 cerradas. Siguiente [1.4B.3C — Validación integral de repositorios](docs/tasks/1.4B.3C-repository-validation.md), preparada sin ejecutar, centrada en huecos de cobertura y persistencia nativa. WebKit/Safari/iPhone, recuperación entre bases y auditoría pendientes. No datos reales ni despliegue.


2026-12-18 — PR #5 integrado por squash (29775120ca2ce2c9315e3c3c1133ffd6281a15f8). 1.4B.3C cerrada. Siguiente 1.4B.4: definición de contratos de migraciones, borradores y recuperación antes de implementar. D01–D19 vigentes. WebKit bloqueado por HTTP 403; Safari/iPhone, cierre forzado, suspensión y desalojo pendientes. No datos reales ni despliegue.


2026-12-18 — D20–D57 aprobadas y consolidadas en [contrato de recuperación](docs/data/1.4B.4-contract.md). [1.4B.4A — Migraciones](docs/tasks/1.4B.4A-migrations.md) preparada sin ejecutar. Versiones actuales 1/1/1; destino 1/2/2 y 19 tablas al implementar staging en 4C. Contratos exactos de borradores y operaciones pendientes de precisión antes de sus respectivas tareas. Sin datos reales ni despliegue.


2026-12-19 — Metodología de implementación optimizada aprobada: [AGENTS.md](AGENTS.md) establece entregas funcionales agrupadas, autonomía controlada, pruebas obligatorias y auditorías proporcionales al riesgo. No modifica contratos, decisiones, secuencia de dependencias ni estado de entregas anteriores. Medir consumo y calidad antes de afirmar ahorro. Aplicar desde la siguiente entrega pendiente verificada en main.


2026-12-19 — Reorientación aprobada: Ritmo es de uso personal, perfil ADF Standard, sin objetivos comerciales ni multiusuario anticipado. [AGENTS.md](AGENTS.md) define proporcionalidad, autonomía y cortes verticales; [STATUS.md](STATUS.md) es la referencia vigente para prioridades y estado, por encima de la secuencia histórica de tareas de este README. Primera entrega funcional: perfil/configuración local, con validación temprana en iPhone y datos sintéticos. Se conserva la infraestructura, contratos, diseño y restricciones de producción; se difiere infraestructura no indispensable sin declararla completada. No se autoriza despliegue ni datos reales por esta actualización.
