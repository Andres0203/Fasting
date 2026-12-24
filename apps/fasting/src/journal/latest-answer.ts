/**
 * Keeps paid answers in order. The screen that asked may be gone when the answer arrives, so a
 * later question must win over an earlier one that was slower.
 */
export function latestAnswer() {
  let asked = 0
  return () => {
    const mine = ++asked
    return () => mine === asked
  }
}
