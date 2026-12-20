# AGENTS.md — Ritmo / Fasting

## Política de ejecución por entregas (aprobada 2026-12-19)

Objetivo: reducir trabajo repetitivo y consumo de cuota sin reducir calidad, seguridad ni cobertura de requisitos. Esta política cambia la granularidad de ejecución, no la arquitectura, diseño, contratos ni decisiones aprobadas.

- Antes de implementar, comprobar rama, estado del árbol y alcance solicitado. Leer las secciones pertinentes de README.md, DESIGN.md, docs/data y docs/tasks; no releer todo el historial ni repetir decisiones en el informe si no aporta valor. Las especificaciones vigentes prevalecen sobre ejemplos y prototipos.
- Agrupar tareas relacionadas y aprobadas en una entrega funcional coherente, con etapas internas y un PR revisable. No mezclar módulos independientes ni avanzar a alcance no aprobado. No reabrir entregas cerradas.
- Autonomía para organización interna, código, pruebas y correcciones dentro del alcance. No pedir aprobación para cada archivo, función o etapa interna. Detenerse ante contratos sin resolver, cambios destructivos, conflictos de requisitos, riesgos de seguridad/privacidad o decisiones arquitectónicas nuevas.
- Mantener entregas pequeñas cuando el riesgo lo justifique: migraciones irreversibles, autenticación, privacidad, recuperación entre bases y cambios de contratos persistentes. Agrupar CRUD, formularios, componentes y pruebas relacionadas cuando sus contratos estén aprobados.
- Ejecutar pruebas dirigidas durante las etapas internas y las verificaciones de regresión, integración, accesibilidad y build exigidas al finalizar. No omitir pruebas obligatorias para ahorrar cuota. No repetir suites completas sin motivo; repetir si cambios posteriores invalidan resultados. Registrar bloqueos y pruebas no ejecutadas, sin afirmar éxito no verificado.
- Mantener PWA permanente, Editorial Calm 2.0 y todas las restricciones de salud y privacidad. No usar datos reales ni desplegar sin autorización.
- Entregar un PR por bloque funcional, con commits internos si son útiles, resumen conciso, criterios de aceptación comprobados, resultados de pruebas, riesgos y documentación pertinente. No fusionar automáticamente sin autorización. Auditoría independiente por entrega significativa o riesgo crítico, no por cada ajuste trivial.
- Si la cuota o el entorno impiden completar la entrega, dejar un punto de reanudación verificable con cambios, pruebas realizadas y pendientes; no ampliar alcance ni ocultar trabajo incompleto.

## Formato de solicitud

Identificador y objetivo; documentos y decisiones aplicables; alcance y exclusiones; criterios de aceptación y pruebas; restricciones específicas. No repetir esta política en cada prompt.

## Medición

Comparar consumo de cuota visible antes/después, solicitudes, tiempo, PR, retrabajo y hallazgos de auditoría por entrega comparable. No prometer porcentajes de ahorro sin medición. Ajustar tamaño según resultados, sin relajar criterios de aceptación.


## Continuidad documental
Seguir [HANDOFF.md](HANDOFF.md) al entrar y entregar; consultar [STATUS.md](STATUS.md) para el estado vigente y [DECISIONS.md](DECISIONS.md) para localizar contratos originales. Mantener estos documentos según su responsabilidad, sin duplicar normas ni ampliar autorizaciones.
## Autonomía y continuidad (aprobada 2026-12-19)

- A0: acciones rutinarias dentro del alcance aprobado (documentar, verificar, preparar tareas, pruebas): ejecutar sin nueva aprobación.
- A1: decisiones técnicas reversibles de bajo riesgo: resolver, ejecutar e informar en el resumen.
- A2: cambios funcionales o arquitectónicos significativos: agrupar las decisiones pendientes y solicitar una aprobación conjunta.
- A3: cambios críticos, destructivos, de seguridad/privacidad, costos nuevos o fuera de alcance: aprobación explícita previa.
- Una aprobación habilita las acciones derivadas dentro de su alcance: actualizar documentación, verificar cambios, preparar especificaciones y el siguiente prompt, sin pedir confirmaciones intermedias. Continuar hasta entregar un resultado verificable o encontrar un bloqueo real. No limitarse a anunciar el siguiente paso cuando sea ejecutable con las herramientas disponibles.
- No interpretar autonomía como permiso para fusionar PR, desplegar, usar datos reales, ampliar alcance o alterar contratos aprobados sin la autorización correspondiente. Respetar los controles de seguridad y confirmación de las herramientas.
- Medir también intervenciones humanas por entrega; reducir aprobaciones redundantes sin reducir validaciones.


## Perfil de proyecto y prioridad funcional (aprobado 2026-12-19)

Ritmo es una PWA personal de calidad profesional, perfil ADF Standard por sus datos de salud e integraciones, no un producto comercial. Un usuario; eventual acceso de dos o tres personas se resolverá cuando exista necesidad. No diseñar para escalabilidad masiva, roles empresariales ni multiusuario anticipado.

- Priorizar cortes verticales utilizables: interfaz, lógica, persistencia y pruebas relevantes en una entrega. Reutilizar la infraestructura existente; no ampliarla preventivamente. Una tarea exclusivamente técnica requiere un bloqueo funcional concreto o un riesgo material.
- Antes de añadir complejidad, justificar necesidad actual, fallo probable relevante o costo significativo de incorporación posterior. Si ninguno aplica, diferir. No crear nuevas fases, documentos ni decisiones numeradas para detalles reversibles.
- Mantener protección de datos de salud, credenciales, límites de gasto, integridad, respaldo y recuperación; no exigir controles corporativos sin riesgo concreto. Mantener diseño y stack aprobados.
- Validar temprano en iPhone con datos sintéticos; datos reales y despliegue requieren superar los controles pertinentes y autorización vigente. No confundir pruebas automatizadas con estabilidad demostrada.
- Medir progreso por funcionalidades utilizables, defectos relevantes, experiencia real, cuota e intervenciones humanas; no por volumen de decisiones o pruebas.
- La secuencia histórica de infraestructura deja de ser una obligación de ejecución lineal: STATUS registra prioridades vigentes. Conservar contratos y evidencia; diferir trabajo no indispensable sin declararlo cerrado. Si un contrato aprobado impide una ruta funcional segura, presentar una única decisión agrupada con alternativas, no nuevas rondas de microaprobaciones.
