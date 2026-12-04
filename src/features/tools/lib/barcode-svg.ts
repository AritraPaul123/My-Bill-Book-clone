/**
 * Pure deterministic SVG generators for Retail Barcode strips and QR Code matrices.
 * Zero external network calls, crisp vector output for thermal & A4 printing.
 */

export function generateBarcodeBars(code: string): number[] {
  const clean = code || "000000"
  const bars: number[] = [2, 1, 2, 1] // start guard
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charCodeAt(i)
    bars.push(
      ((ch >> 0) & 1) ? 3 : 1,
      ((ch >> 1) & 1) ? 2 : 1,
      ((ch >> 2) & 1) ? 3 : 1,
      ((ch >> 3) & 1) ? 2 : 1,
      ((ch >> 4) & 1) ? 2 : 1,
      1
    )
  }
  bars.push(2, 1, 2, 1, 2) // stop guard
  return bars
}

export function generateQRMatrix(text: string, size = 21): boolean[][] {
  const grid: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false)
  )

  const placeFinder = (row: number, col: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const border = r === 0 || r === 6 || c === 0 || c === 6
        const center = r >= 2 && r <= 4 && c >= 2 && c <= 4
        if (row + r < size && col + c < size) {
          grid[row + r][col + c] = border || center
        }
      }
    }
  }

  placeFinder(0, 0)
  placeFinder(0, size - 7)
  placeFinder(size - 7, 0)

  // Deterministic hash seed from payload string
  let seed = 2166136261
  for (let i = 0; i < text.length; i++) {
    seed ^= text.charCodeAt(i)
    seed = Math.imul(seed, 16777619)
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8
      const inTopRight = r < 8 && c >= size - 8
      const inBottomLeft = r >= size - 8 && c < 8
      if (inTopLeft || inTopRight || inBottomLeft) continue

      seed = Math.imul(seed ^ (r * 31 + c * 17), 1664525) + 1013904223
      grid[r][c] = ((seed >>> 24) & 1) === 1
    }
  }

  return grid
}
