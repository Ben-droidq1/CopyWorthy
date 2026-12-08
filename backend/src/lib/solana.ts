/**
 * Solana address validation.
 *
 * Solana public keys are 32-byte values rendered in base58. The base58
 * alphabet is case-sensitive and excludes 0, O, I, and l. A 32-byte key is
 * normally 32–44 characters once encoded, so we check both the alphabet and
 * the decoded byte length.
 */

const BASE58_ALPHABET =
  '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

const BASE58_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

function decodedByteLength(value: string): number {
  let leadingZeros = 0
  for (const character of value) {
    if (character !== '1') break
    leadingZeros += 1
  }

  // Long division of the base58 number into base-256 bytes (little-endian).
  const bytes: number[] = []
  for (const character of value) {
    let carry = BASE58_ALPHABET.indexOf(character)
    if (carry < 0) return -1
    for (let index = 0; index < bytes.length; index += 1) {
      carry += bytes[index] * 58
      bytes[index] = carry & 0xff
      carry >>= 8
    }
    while (carry > 0) {
      bytes.push(carry & 0xff)
      carry >>= 8
    }
  }

  // Drop the bytes created by the leading '1' characters before re-adding
  // them as canonical zero bytes.
  return bytes.length + leadingZeros
}

export function normalizeSolanaAddress(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, '')
  if (!trimmed) return ''
  return /^solana:/i.test(trimmed) ? trimmed.slice(7) : trimmed
}

export function isSolanaAddress(raw: string): boolean {
  const address = normalizeSolanaAddress(raw)
  if (!BASE58_PATTERN.test(address)) return false
  return decodedByteLength(address) === 32
}

export const SOLANA_ADDRESS_HINT =
  'Use a base58 Solana address (32–44 characters).'
