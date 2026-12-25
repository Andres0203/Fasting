/**
 * Splits something said or typed in one go, like "dos huevos, leche y 1 kg de arroz", into
 * products. Runs on the device; the person reviews the list before anything is saved.
 */
const amount = String.raw`(?:\d+(?:[.,]\d+)?|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|media|medio)`
const unit = String.raw`(?:kg|kilos?|g|gr|gramos?|l|litros?|ml|libras?|paquetes?|latas?|bolsas?|botellas?|cajas?|frascos?|unidad(?:es)?|docenas?|atados?)`
const measured = new RegExp(`^(${amount}(?:\\s+${unit})?(?:\\s+y\\s+medi[oa])?)\\s+(?:de\\s+)?(.+)$`, 'i')

export function products(text: string) {
  const parts = text
    // A comma between digits is a decimal, not a separator; "coma" is what dictation may write.
    .split(/\n|;|(?<!\d),|,(?!\d)|\.(?!\d)|\s+coma\s+|\s+y\s+(?!medi[oa]\b)/i)
    .map(part => part.trim()).filter(Boolean)
  return parts.slice(0, 30).map(part => {
    const found = measured.exec(part)
    const name = (found ? found[2] : part).trim().slice(0, 80)
    return { name: name.charAt(0).toUpperCase() + name.slice(1), quantity: (found?.[1] ?? '').slice(0, 40) }
  })
}
