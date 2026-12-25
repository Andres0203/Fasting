# Estado operativo — Ritmo

Referencia técnica verificada antes de la normalización documental: main, 030da1cf6759f2384dde6b7f90b26af320710c42 (PR #14). Esta referencia identifica la última entrega técnica, no necesariamente la cabeza tras cambios documentales. Verificar main al reanudar.

## Autorizaciones
D01–D638 aprobadas: [índice](DECISIONS.md). GO condicionado para 4D-B exclusivamente sintético; NO-GO productivo. Versiones activas Core/Health/Kitchen 1/2/2; objetivo experimental 2/3/3; 19 tablas. Sin activación automática, datos reales, despliegue ni servicios externos.

## Secuencia
| Bloque | Estado |
|---|---|
| Módulo 0 | Planificación cerrada |
| 1.1–1.3 | Diseño aprobado |
| 1.4A/1.4A.1, 1.4B.2–3C | Integrados; 1.4B.1 contrato aprobado |
| 1.4B.4A–4C | Integrados |
| 4D-A.0 / 4D-A | Integrados, alcance sintético |
| 4D-B | Siguiente; especificación definitiva pendiente |
| 4D-C/D/E/F, 4E, 1.4B.5 | Pendientes |

## Evidencia
[Registro 4D-A](docs/tasks/1.4B.4D-A-authority.md): Codex reportó 195/195 Vitest, 49/49 Chromium, 16/16 repeticiones, LAB01–12 PASS, typecheck/build/diff check PASS. No reejecutadas en auditoría documental; CI independiente no acreditada. Safari/WebKit/iPhone/PWA física pendientes.

## Condiciones de continuidad
[Revisión PR #14](https://github.com/Andres0203/Fasting/pull/14#pullrequestreview-6427212237) y [contrato 4D](docs/data/1.4B.4D-contract.md): compuertas en todos los escritores conflictivos y exclusión de otra operación activa incluso pending; identidad y precondiciones dentro de cada transacción local; progreso por comprobantes y bloqueo de lecturas parciales; preservar evidencia ante abortos y pérdida de renovación sin recuperación automática. F07/F09 onboarding y pertenencia interbase; F08 revocación; F10/F15 integración de autoridad; F13/F14 reconciliación y clasificación de lecturas; F11 atomicidad local y F12 evidencia distinta de autoridad. Consultar registro original para límites. Aperturas arbitrarias sin versión, particiones y suspensión siguen siendo riesgos. No prometer atomicidad interbase.

Actualizar tras cada integración relevante, distinguiendo evidencia reportada de verificación independiente. No ampliar autorizaciones mediante este archivo.


## Prioridad vigente — reorientación funcional (2026-12-19)

Perfil ADF Standard personal; aplicar AGENTS. La tabla anterior conserva el estado histórico y las dependencias de la ruta experimental, no impone continuar automáticamente 4D-B–4F/4E antes de entregar valor funcional.

Primera entrega: Perfil y configuración local de extremo a extremo, con datos sintéticos, diseño aprobado, persistencia y borradores existentes. Antes de modificar código, comprobar main y contratos aplicables; identificar qué operaciones requieren coordinación multidominio y qué flujos pueden funcionar de manera aislada sin violar contratos. No activar versiones experimentales ni eludir compuertas, consentimientos o invariantes. Si el onboarding completo depende de coordinación no disponible, limitar la primera entrega a flujos seguros de perfil/configuración o presentar una única decisión agrupada sobre el bloqueo y la alternativa mínima. No declarar onboarding completo si no lo está.

Orden funcional orientativo (ajustable por dependencias reales):
1. Perfil/configuración y validación PWA física temprana.
2. Temporizador e historial de ayuno.
3. Hidratación.
4. Peso, medidas y progreso.
5. Comidas y estimaciones nutricionales.
6. Hambre, ansiedad y digestión.
7. Planificador y compras.
8. Inventario y recetas.
9. IA de comidas y menús.
10. Sincronización, respaldo e integraciones externas.
11. Estabilización integral.

Cada entrega incluye las pruebas y protecciones necesarias; respaldo/restauración, privacidad y validación física se adelantan cuando sean condición para datos reales. Las tareas 4D-B y posteriores quedan pendientes, diferidas salvo dependencia demostrada; no canceladas ni acreditadas. NO-GO productivo vigente hasta resolver los bloqueos aplicables y obtener autorización. No reabrir PR integrados ni cambiar contratos D01–D638 implícitamente.

## Actualización — PR #16 integrado

Referencia técnica: `9ad9311701be24555f1253fd7367797bcd343601`. Perfil/configuración local disponible exclusivamente como muestra ficticia en `/perfil`, bases `ritmo-preview-profile-health` y `ritmo-preview-profile-core`. Datos personales, ayuno, apariencia, métricas y borradores; descarte CAS conserva edición ante fallo. Revisión estática del SHA `4d074369580f8b2921bbac0406740cf64baab727`: GO sintético. Codex reportó 203/203 Vitest, 52/52 Chromium sin reintentos, 26/26 dirigidas, typecheck/build/diff check PASS; sin CI independiente. Alta definitiva y finalización de onboarding pendientes (D195/D196 y D485–540).

Siguiente prioridad: validar físicamente el corte existente en iPhone con datos ficticios, antes de ampliar infraestructura. 4D-B sigue autorizado únicamente en sintético y diferido salvo dependencia funcional concreta; al retomarlo incluir `domain/profile/preview.ts` y el nuevo `session.discard()` en el inventario de escritores, preservar CAS de borradores y separación de ámbitos. No conectar la muestra a autoridad productiva. Después de la validación, avanzar temporizador/historial de ayuno si los contratos permiten un corte aislado; si no, resolver el bloqueo mínimo sin eludir coordinación. NO-GO productivo vigente.

## Validación física — 2026-12-20
PR #17 integrado en `b8801dcf743b09c62753ecac2b45f8edc05600c1`; preview HTTPS https://andres0203.github.io/Fasting/. Usuario confirma 6/6: apertura de perfil ficticio, edición/guardado, configuración 16:8, tema claro/oscuro, cierre/reapertura y perfil en modo avión. Evidencia reportada por propietario y captura de pantalla Hoy; no certifica recuperación de borradores ni todas las condiciones de suspensión/actualización. Siguiente corte vertical: temporizador e historial de ayuno en Hoy, sintético, reutilizando perfil y persistencia existentes si contratos lo permiten. NO-GO productivo y coordinación definitiva pendientes.

## Hoy: temporizador e historial — integrado (PR #18)
Integración y publicación de la preview sintética autorizadas por el propietario. Incluye corrección, borrado y recuperación de ayunos: [registro](docs/tasks/2.1-hoy-fasting.md). Sesiones en la base aislada `ritmo-preview-fasting`; contrato definitivo de sesiones pendiente antes de datos reales. Validación física en iPhone pendiente. NO-GO productivo vigente.

## Registros de hidratación, progreso y bienestar — integrado (PR #19)
Integración y publicación de la preview sintética autorizadas por el propietario, junto con el cronómetro siempre visible: [registro](docs/tasks/2.2-registros.md). Sintético, base aislada `ritmo-preview-journal`; contratos definitivos pendientes. Comidas fuera. NO-GO productivo vigente.

## Hoy compacto e hidratación rediseñada — integrado (PR #20)
Ajustes pedidos tras la prueba en iPhone, integración y publicación autorizadas por el propietario: [registro](docs/tasks/2.2-registros.md). Meta de hidratación orientativa por defecto. Sintético; NO-GO productivo vigente.

## Aviso de hidratación rápida — integrado (PR #21)
Vaso que se derrama con 800 ml o más en 60 minutos; integración autorizada por el propietario. Sintético; NO-GO productivo vigente.

## Registro manual de comidas — integrado (PR #22)
Primer corte autorizado por el propietario: [registro](docs/tasks/2.3-comidas.md). Sintético; NO-GO productivo vigente.

## Cámara e IA para comidas — integrado (PR #25), sin desplegar el servidor
Servidor y pantalla listos; falta que el propietario cargue credenciales y lo despliegue: [registro](docs/tasks/2.4-camara.md). No probado contra OpenAI real.

## Copia de seguridad de registros — integrado (PR #26)
Exportar y restaurar desde Perfil: [registro](docs/tasks/2.5-copia-seguridad.md). NO-GO productivo vigente.

## Perfil real en el dispositivo — integrado (PR #27)
Uso de datos reales del propietario autorizado, solo en su dispositivo: [registro](docs/tasks/2.6-perfil-real.md).

## Resumen del día y edición del historial — integrado (PR #28)
[Registro](docs/tasks/2.7-resumen-dia.md). Pendiente confirmar la edición en iPhone.

## Resumen por periodos, sueño y ventana de alimentación — integrado (PR #29)
[Registro](docs/tasks/2.8-resumen-periodos.md).

## Análisis con IA de patrones y comidas escritas — integrado (PR #30)
[Registro](docs/tasks/2.9-analisis-ia.md). El servidor debe publicarse de nuevo.

## Cocina básica — integrada (PR #31)
[Registro](docs/tasks/3.0-cocina-basica.md).

## Recetas con IA — integradas (PR #32)
[Registro](docs/tasks/3.1-recetas-ia.md). El servidor debe publicarse de nuevo.

## Recordatorios — integrados (PR #33)
[Registro](docs/tasks/3.2-recordatorios.md). Entrega en iPhone sin comprobar.

## Aislamiento entre instalaciones — integrado (PR #34)
[Auditoría](docs/tasks/3.3-aislamiento-ia.md). Corrige mezcla al restaurar, avisos perdidos y respuestas atrasadas. Servidor publicado de nuevo.

## Aprendizaje personal B01–B02 — integrado (PR #35)
[Registro](docs/tasks/4.0-aprendizaje.md). Servidor publicado de nuevo. B03 (patrones) es lo siguiente.

## Rutinas de alimentación B03 — integrado (PR #36)
[Registro](docs/tasks/4.1-rutinas.md). Sin cambios en el servidor. Pendientes B04–B06.

## Digestión y hambre B04 — integrado (PR #37)
[Registro](docs/tasks/4.2-digestion-hambre.md). Sin cambios en el servidor. Pendientes B05–B06.

## Menú de restaurante — integrado (PR #38)
[Registro](docs/tasks/5.0-menu.md). Servidor publicado.

## Lo que Ritmo sabe de mí B05 — integrado (PR #39)
[Registro](docs/tasks/4.3-memoria.md). Sin cambios en el servidor. Pendiente B06.

## Informe de digestión — integrado (PR #40)
[Registro](docs/tasks/5.1-informe.md). Sin cambios en el servidor.

## Actividad, balance y gráficos — integrado (PR #41)
[Registro](docs/tasks/6.0-balance.md). Sin cambios en el servidor.

## Gráficos de ayuno, agua y cintura — integrado (PR #42)
[Registro](docs/tasks/6.1-graficos.md). Sin cambios en el servidor.

## Ritmo Life G01–G03 — integrado (PR #43)
[Registro](docs/tasks/7.0-ritmo-life.md). Sin cambios en el servidor.

## Capibara animado — integrado (PR #44)
Dibujo de caricatura y tarjeta más grande, sobre [7.0](docs/tasks/7.0-ritmo-life.md). Modo avión confirmado en iPhone para PR #43.

## Jardín evolutivo G05 — integrado (PR #45)
[Registro](docs/tasks/7.1-jardin.md). Sin cambios en el servidor.

## Acompañamiento G04, G06 y G07 — integrado (PR #46)
[Registro](docs/tasks/7.2-acompanamiento.md). Servidor publicado de nuevo.

## Despensa por foto y voz — integrada (PR #47)
[Registro](docs/tasks/8.0-despensa-rapida.md). Servidor publicado de nuevo.

## Aprendizaje B06 — integrado (PR #48)
[Registro](docs/tasks/8.1-aprendizaje-b06.md). Sin cambios en el servidor.

## Balance como ondas — integrado (PR #49)
[Registro](docs/tasks/6.2-ondas.md). Sin cambios en el servidor.

## Cantidades de ingredientes — integrado (PR #50)
[Registro](docs/tasks/8.2-ingredientes.md). Sin cambios en el servidor.
