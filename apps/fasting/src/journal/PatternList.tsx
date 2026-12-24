import { missing, type Routine } from '../domain/learning/routines'
import { Section } from './EntryList'

type Pattern = Omit<Routine, 'id'> & { id: string }

/** Patterns with enough data open on request; the rest say how much they still need. */
export function PatternList({ patterns }: { patterns: readonly Pattern[] }) {
  const ready = patterns.filter(row => row.lines.length)
  const waiting = patterns.filter(row => !row.lines.length)
  return (
    <>
      {ready.map(row => (
        <Section key={row.id} title={row.title}>{() => (
          <ul aria-label={row.title}>{row.lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
        )}</Section>
      ))}
      {waiting.length > 0 && (
        <Section title={`Esperando datos (${waiting.length})`}>{() => (
          <ul className="blocks" aria-label="Esperando datos">
            {waiting.map(row => (
              <li key={row.id}>
                <p className="font-medium">{row.title}</p>
                <p>Faltan datos: llevas {missing(row as Routine).join(' y ')}.</p>
              </li>
            ))}
          </ul>
        )}</Section>
      )}
    </>
  )
}
