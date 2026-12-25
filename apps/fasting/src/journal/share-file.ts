/** The share sheet is how an installed iPhone app saves to Files or sends to someone. */
export function shareFile(file: File, saved: () => void = () => {}) {
  if (navigator.canShare?.({ files: [file] })) {
    // A dismissed share sheet rejects: nothing was saved.
    void navigator.share({ files: [file] }).then(saved, () => undefined)
    return
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  saved()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
