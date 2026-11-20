import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Limit } from '../types'

// Prompt-Cache dieser Sitzung: 1 Stunde ab der letzten Antwort.
const CACHE_TTL_MS = 60 * 60 * 1000
const SEGMENTS = 5
const BAR_WIDTH = 12
const TOTAL_BAR_WIDTH = 6
// Groesse der Desktop-Karte (1 = Breite x CARD_H px; die Breite folgt dem Text).
const SCALE = 0.75
// Sichtbarer Streifen um die Mittellinie y=22, mit Platz fuer Unterlaengen (g, p).
const CARD_H = 24
// Inhalt um so viele Einheiten tiefer: die Schrift sass sonst etwas zu weit oben im Band.
const NUDGE = 2

const cachedAt = atom({ plugin: 'kontingent-leiste', key: 'cachedAt' } as const, null)
const now = atom({ plugin: 'kontingent-leiste', key: 'now' } as const, 0)
const limits = atom({ plugin: 'kontingent-leiste', key: 'limits' } as const, [])

const LABELS: Record<string, string> = { five_hour: '5h', seven_day: '7 Tage', spend_limit: 'Budget' }

const pad = (n: number) => String(n).padStart(2, '0')

// Immer mm:ss (volle Stunde = 60:00), damit die Zeit nie breiter wird.
const countdown = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`
}

// Restzeit bis zum Zuruecksetzen des Fensters; ohne Zeitpunkt nur sein Name.
const resetText = (l: Limit, t: number) => {
  const at = l.resetsAt ? Date.parse(l.resetsAt) : NaN
  if (Number.isNaN(at)) return LABELS[l.kind] ?? l.kind
  const minutes = Math.max(0, Math.round((at - t) / 60000))
  const d = Math.floor(minutes / 1440)
  const h = Math.floor((minutes % 1440) / 60)
  const m = minutes % 60
  return `Reset in ${d > 0 ? `${d}T ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`}`
}

const clamp =(n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

// Das knappste Fenster bestimmt, wie viel uebrig ist.
const tightest = (all: Limit[]) =>
  all.reduce<Limit | null>((a, l) => (a === null || l.percentUsed > a.percentUsed ? l : a), null)

type View = {
  isWarm: boolean
  isFading: boolean
  lit: number
  cacheText: string
  free: number | null
  freeText: string
  // Gesamt = das 7-Tage-Fenster, eigener Abschnitt; null, wenn es fehlt oder schon das knappste ist.
  total: number | null
  totalText: string
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

// Geschaetzte Breite bei 15px system-ui: Positionen folgen dem Text, damit nichts ueberlappt.
const textWidth = (s: string, bold = false) =>
  [...s].reduce((w, c) => w + (c === ' ' ? 4.2 : /[0-9]/.test(c) ? 8.6 : /[A-ZÄÖÜ%]/.test(c) ? 10 : /[il.:·|]/.test(c) ? 4 : 7.6), 0) * (bold ? 1.06 : 1)

// Die Karte fuer Desktop: dunkle Farben als Standard, im hellen Theme dunkle Schrift.
const card = (v: View) => {
  const accent = !v.isWarm ? '#5a5650' : v.isFading ? '#e0a03a' : '#e07a5f'
  const level = (n: number | null) => (n === null ? 'none' : n <= 10 ? 'low' : n <= 30 ? 'mid' : 'ok')
  const freeClass = level(v.free)
  const title = v.isWarm ? 'Cache warm' : 'Cache kalt'
  const segX = 34 + textWidth(title, true) + 12
  const segs = Array.from(
    { length: SEGMENTS },
    (_, i) => `<rect x="${segX + i * 12}" y="16" width="8" height="12" rx="2" ${i < v.lit ? `fill="${accent}"` : 'class="off"'}/>`,
  ).join('')
  const cacheX = segX + SEGMENTS * 12 + 6
  // Fester Platz fuer die Restzeit: der Trennstrich bleibt stehen, wie die Ziffern auch laufen.
  const cacheSlot = Math.max(textWidth('noch 00:00') + 10, textWidth(v.cacheText))
  const divX = Math.round(cacheX + cacheSlot + 16)
  const kontX = divX + 14
  const barX = Math.round(kontX + textWidth('Kontingent', true) + 12)
  const barW = 110
  const fill = v.free === null ? 0 : Math.round((v.free / 100) * barW)
  const freeX = barX + barW + 12
  const div2X = Math.round(freeX + textWidth(v.freeText) + 16)
  const gesX = div2X + 14
  const bar2X = Math.round(gesX + textWidth('Gesamt', true) + 12)
  const bar2W = 60
  const fill2 = v.total === null ? 0 : Math.round((v.total / 100) * bar2W)
  const totX = bar2X + bar2W + 12
  const W = v.total === null ? div2X : Math.round(totX + textWidth(v.totalText) + 16)
  const totalPart =
    v.total === null
      ? ''
      : `<line x1="${div2X}" y1="16" x2="${div2X}" y2="28" class="div" stroke-width="1.5"/>
<text x="${gesX}" y="22" class="head" font-weight="600">Gesamt</text>
<rect x="${bar2X}" y="19" width="${bar2W}" height="6" rx="3" class="track"/>
${fill2 > 0 ? `<rect x="${bar2X}" y="19" width="${fill2}" height="6" rx="3" class="${level(v.total)}"/>` : ''}
<text x="${totX}" y="22" class="sub">${esc(v.totalText)}</text>`

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${22 - CARD_H / 2 - NUDGE} ${W} ${CARD_H}" width="${Math.round(W * SCALE)}" height="${Math.round(CARD_H * SCALE)}">
<style>
  text { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 15px; dominant-baseline: central; font-variant-numeric: tabular-nums; }
  .head { fill: #ecebe8; } .sub { fill: #9a968f; } .off { fill: #4a4743; } .track { fill: #45423e; } .div { stroke: #3a3835; }
  .none { fill: #5a5650; } .low { fill: #e05252; } .mid { fill: #e0a03a; } .ok { fill: #ece6dc; }
  @media (prefers-color-scheme: light) {
    .head { fill: #1a1a1a; } .sub { fill: #5c5c5c; } .off { fill: #d4d0ca; } .track { fill: #dcd8d2; } .div { stroke: #c4c0ba; }
    .none { fill: #a8a49e; } .ok { fill: #3a3835; }
  }
</style>
<circle cx="20" cy="22" r="4.5" fill="${accent}"/>
<text x="34" y="22" class="head" font-weight="600">${title}</text>
${segs}
<text x="${cacheX}" y="22" class="sub">${esc(v.cacheText)}</text>
<line x1="${divX}" y1="16" x2="${divX}" y2="28" class="div" stroke-width="1.5"/>
<text x="${kontX}" y="22" class="head" font-weight="600">Kontingent</text>
<rect x="${barX}" y="19" width="${barW}" height="6" rx="3" class="track"/>
${fill > 0 ? `<rect x="${barX}" y="19" width="${fill}" height="6" rx="3" class="${freeClass}"/>` : ''}
<text x="${freeX}" y="22" class="sub">${esc(v.freeText)}</text>
${totalPart}
</svg>`
  return { svg, width: Math.round(W * SCALE) }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    $.clock.every(1000, async () => {
      const t = await $.clock.now()
      await update($, now, () => t)
    })
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    const result = yield* next(e)
    if (result.usage && e.agentId === undefined) {
      const t = await $.clock.now()
      await update($, cachedAt, () => t)
      await update($, now, () => t)
    }
    return result
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      const before = tightest(await read($, limits))
      const after = tightest(e.rateLimits)
      if (after && after.percentUsed >= 90 && (before === null || before.percentUsed < 90)) {
        $.ui.toast(`Kontingent ${LABELS[after.kind] ?? after.kind}: nur noch ${Math.max(0, 100 - after.percentUsed)} % übrig`)
      }
      await update($, limits, () => e.rateLimits.map(l => ({ ...l })))
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const at = await read($, cachedAt)
    const all = await read($, limits)
    const limit = tightest(all)
    // Gesamt = das 7-Tage-Fenster; nur extra zeigen, wenn es nicht schon das knappste ist.
    const week = all.find(l => l.kind === 'seven_day')
    const total = week && week !== limit ? clamp(Math.round(100 - week.percentUsed), 0, 100) : null
    if (at === null && limit === null) return next(e)

    const t = Math.max(await read($, now), at ?? 0)
    const left = at === null ? 0 : clamp(at + CACHE_TTL_MS - t, 0, CACHE_TTL_MS)
    const free = limit ? clamp(Math.round(100 - limit.percentUsed), 0, 100) : null
    const view: View = {
      isWarm: left > 0,
      isFading: left > 0 && left < 5 * 60 * 1000,
      lit: clamp(Math.ceil((left / CACHE_TTL_MS) * SEGMENTS), 0, SEGMENTS),
      cacheText: left > 0 ? `noch ${countdown(left)}` : at === null ? 'noch keine Antwort' : 'abgelaufen',
      free,
      freeText: free === null ? '–' : `${free} % übrig${limit ? ` · ${resetText(limit, t)}` : ''}`,
      total,
      totalText: total === null || !week ? '' : `${total} % · ${resetText(week, t)}`,
    }
    const alt = `${view.isWarm ? 'Cache warm' : 'Cache kalt'}, ${view.cacheText}. Kontingent ${view.freeText}.${view.total === null ? '' : ` Gesamt ${view.totalText}.`}`

    if (e.surface !== 'terminal') {
      const { Svg } = $.ui.resolve(e)
      const { svg, width } = card(view)
      return <Svg source={svg} alt={alt} width={width} height={Math.round(CARD_H * SCALE)} />
    }

    const { Box, Text } = $.ui.resolve(e)
    const cacheColor = !view.isWarm ? 'inactive' : view.isFading ? 'warning' : 'claude'
    const filled = free === null ? 0 : Math.round((free / 100) * BAR_WIDTH)
    const tone = (n: number | null) => (n === null ? 'inactive' : n <= 10 ? 'error' : n <= 30 ? 'warning' : 'text')
    const barColor = tone(free)
    const totalColor = tone(view.total)
    const totalFilled = view.total === null ? 0 : Math.round((view.total / 100) * TOTAL_BAR_WIDTH)

    return (
      <Box borderStyle="round" borderDimColor paddingX={1} gap={2}>
        <Text>
          <Text color={cacheColor}>● </Text>
          <Text weight="semibold">{view.isWarm ? 'Cache warm ' : 'Cache kalt '}</Text>
          <Text color={cacheColor}>{'▮'.repeat(view.lit)}</Text>
          <Text color="inactive">{'▮'.repeat(SEGMENTS - view.lit)}</Text>
          <Text dimColor> {view.cacheText}</Text>
        </Text>
        <Text dimColor>│</Text>
        <Text>
          <Text weight="semibold">Kontingent </Text>
          <Text color={barColor}>{'━'.repeat(filled)}</Text>
          <Text color="inactive">{'━'.repeat(BAR_WIDTH - filled)}</Text>
          <Text dimColor> {view.freeText}</Text>
        </Text>
        {view.total !== null && <Text dimColor>│</Text>}
        {view.total !== null && (
          <Text>
            <Text weight="semibold">Gesamt </Text>
            <Text color={totalColor}>{'━'.repeat(totalFilled)}</Text>
            <Text color="inactive">{'━'.repeat(TOTAL_BAR_WIDTH - totalFilled)}</Text>
            <Text dimColor> {view.totalText}</Text>
          </Text>
        )}
      </Box>
    )
  })
}
