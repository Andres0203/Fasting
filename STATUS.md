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
