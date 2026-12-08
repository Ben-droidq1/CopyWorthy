export function writeWalletToUrl(
  address: string | null,
  options: { clearHash?: boolean } = {},
): void {
  const url = new URL(window.location.href)
  if (address) {
    url.searchParams.set('wallet', address)
  } else {
    url.searchParams.delete('wallet')
  }
  if (options.clearHash) {
    url.hash = ''
  }
  const next = `${url.pathname}${url.search}${url.hash}`
  window.history.replaceState(null, '', next)
}

export function readWalletFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('wallet')
}

export function walletShareUrl(address: string): string {
  const url = new URL(window.location.href)
  url.searchParams.set('wallet', address)
  url.hash = ''
  return url.toString()
}
