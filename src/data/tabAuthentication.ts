interface TabBrowser {
  sessionStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  location: Pick<Location, 'hash' | 'pathname' | 'search'>
  history: Pick<History, 'replaceState' | 'state'>
}
const storageKey = 'po-tab-reauthentication-v1'
const valid = (proof: string) => /^[a-f0-9]{64}$/.test(proof)

export class TabAuthentication {
  private memory = ''
  private browser: () => TabBrowser | undefined
  constructor(browser: () => TabBrowser | undefined = () => typeof window === 'undefined' ? undefined : window) {
    this.browser = browser
  }
  read() {
    const browser = this.browser()
    if (!browser?.location) return ''
    const [route, query] = browser.location.hash.split('?')
    const params = new URLSearchParams(query)
    if (route === '#profile' && params.has('reauth')) {
      const proof = params.get('reauth') ?? ''
      this.memory = valid(proof) ? proof : ''
      try {
        if (this.memory) browser.sessionStorage.setItem(storageKey, this.memory)
        else browser.sessionStorage.removeItem(storageKey)
      } catch { /* Storage restrictions limit authorization to the current page. */ }
      params.delete('reauth')
      browser.history.replaceState(browser.history.state, '', `${browser.location.pathname}${browser.location.search}${route}${params.size ? `?${params}` : ''}`)
    }
    try {
      const proof = browser.sessionStorage.getItem(storageKey) ?? ''
      return valid(proof) ? proof : ''
    } catch { return this.memory }
  }
  clear() {
    this.memory = ''
    try { this.browser()?.sessionStorage.removeItem(storageKey) } catch { /* Already cleared in memory. */ }
  }
}

export const tabAuthentication = new TabAuthentication()
