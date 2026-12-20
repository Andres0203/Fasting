# Protocolo de transferencia entre agentes

Complementa [AGENTS](AGENTS.md), sin sustituir sus reglas ni los contratos.

## Entrada
1. Leer AGENTS y este protocolo.
2. Verificar rama, cabeza de main y referencia técnica en [STATUS](STATUS.md).
3. Consultar [DECISIONS](DECISIONS.md) y leer los contratos originales aplicables.
4. Leer la especificación y registro de la entrega activa en docs/tasks, último PR y observaciones.
5. Contrastar alcance, autorizaciones y código antes de ejecutar. No repetir decisiones cerradas.

## Responsabilidades
ChatGPT: dirección, contratos y revisión. Codex: implementación, pruebas y registro. Claude: auditoría independiente. Stitch: exploración visual conforme a DESIGN. Propietario: aprobación de decisiones, alcance e integración. Aplicar autonomía y condiciones de detención de AGENTS.

## Salida
Registrar base y cabeza, PR, alcance, decisiones aplicables, cambios, pruebas ejecutadas y no ejecutadas, entorno, hallazgos, riesgos y recomendación GO/NO-GO. Distinguir resultados reportados y verificados. No integrar automáticamente. Actualizar STATUS tras integración relevante; DECISIONS solo al localizar, aprobar o sustituir decisiones documentadas; HANDOFF solo al cambiar protocolo.

## Precedencia
README define producto; DESIGN define diseño; AGENTS define trabajo; contratos originales definen decisiones; STATUS registra estado; DECISIONS indexa; docs/tasks y PR registran ejecución y evidencia. Ante conflicto o incertidumbre que altere alcance, seguridad o semántica, detener la parte afectada y consultar al propietario. Ningún índice ni estado amplía autorizaciones.
