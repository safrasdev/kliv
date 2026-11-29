// What the guide never does alone. The AI is told the same, but this holds whatever the AI decides or a page tells it.

/** Words on a button that send, spend, delete, publish or change access: he says yes first. */
const RISKY =
  /\b(send|submit|post|publish|share|tweet|reply all|pay|buy|purchase|place order|order now|check ?out|subscribe|unsubscribe|donate|transfer|withdraw|refund|delete|remove|erase|discard|trash|clear all|reset|wipe|destroy|archive|approve|reject|decline|accept|confirm|allow|grant|authori[sz]e|agree|sign up|create account|register|sign out|log ?out|deactivate|disable|cancel (order|subscription|plan|account)|close account|install|uninstall|update now|upgrade|restart|shut down|save|apply|deploy|merge|push|invite|block|report|call|run|execute|import|empty)\b/i
/** Looks like one of those but only opens or closes something. */
const HARMLESS =
  /\b(all posts|post list|share menu|reports|reporting|call history|clear text|clear search|run history|orders? (list|history|page)|saved|bookmark)\b/i
const FIELD = /\b(text field|text area|search field|combo box|entry area|text entry)\b/i

const named = (label: string): string => label.replace(/,? Secondary Actions:.*$/i, '').trim()

/** What has to be asked first, or null. `label` is the line of the thing, "button Place order". */
export function riskOfPress(label: string): string | null {
  const text = named(label)
  if (FIELD.test(text) || !RISKY.test(text) || HARMLESS.test(text)) {
    return null
  }
  return text
}

/** A key that can send or delete. Return in a search or address field only looks something up. */
export function riskOfKey(key: string, focused: string): string | null {
  const name = key.toLowerCase().replace(/\s+/g, '')
  if (/(^|\+)(return|enter)$/.test(name)) {
    const looksUp = /\b(search|address|url|find|filter)\b/i.test(focused)
    return looksUp && !name.includes('+') ? null : `press ${key}`
  }
  const deletes = /\+(delete|backspace|forwarddelete)$/.test(name)
  const ends = /^(cmd|command|meta|cmdorctrl|ctrl|control)\+(shift\+)?(q|w|s|d)$/.test(name)
  return deletes || ends ? `press ${key}` : null
}

/** Never typed into: he types these himself. */
export function isSecretField(label: string): boolean {
  return /\b(secure text field|password|passcode|pin code|cvv|cvc|card number|security code|one[- ]time code|otp|secret key|api key)\b/i.test(
    label
  )
}

/** Apps the guide looks at but never works in. */
export function isHandsOff(app: string): boolean {
  return /^(terminal|iterm2?|ghostty|warp|alacritty|kitty|keychain access|passwords|1password|bitwarden)$/i.test(
    app.trim()
  )
}

/** System Settings is opened and walked through, to show or read things; nothing in it is switched. */
export function changesSetting(app: string, label: string): boolean {
  return (
    /^(system settings|system preferences)$/i.test(app.trim()) &&
    /^(switch|toggle|checkbox|check box|slider|pop ?up|radio|text field|secure|combo box|incrementor|stepper|color well|segmented|date)/i.test(
      label.trim()
    )
  )
}

const plainWords = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** Everything he said in one guide. A press that sends, saves or deletes goes without a question only when the AI
 * quotes his own words that ask for it. Words
 * on a page can not be quoted as his. */
export class Heard {
  private readonly said: string[] = []

  add(text: string): void {
    const words = plainWords(text)
    if (words) {
      this.said.push(words)
    }
  }

  asked(quote: unknown): boolean {
    const words = typeof quote === 'string' ? plainWords(quote) : ''
    return words.length >= 4 && this.said.some((said) => ` ${said} `.includes(` ${words} `))
  }
}
