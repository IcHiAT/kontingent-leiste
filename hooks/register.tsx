import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Limit } from '../types'

// Prompt-Cache dieser Sitzung: 1 Stunde ab der letzten Antwort.
const CACHE_TTL_MS = 60 * 60 * 1000
const SEGMENTS = 5
const BAR_WIDTH = 12
// Groesse der Desktop-Karte (1 = CARD_W x CARD_H px).
const SCALE = 0.75
const CARD_W = 740
// Sichtbarer Streifen um die Mittellinie y=22: oben und unten kein Leerraum.
const CARD_H = 20

const cachedAt = atom({ plugin: 'kontingent-leiste', key: 'cachedAt' } as const, null)
const now = atom({ plugin: 'kontingent-leiste', key: 'now' } as const, 0)
const limits = atom({ plugin: 'kontingent-leiste', key: 'limits' } as const, [])

const LABELS: Record<string, string> = { five_hour: '5h', seven_day: '7 Tage', spend_limit: 'Budget' }

const pad = (n: number) => String(n).padStart(2, '0')

const countdown = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`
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
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

// Die Karte fuer Desktop: eine Grafik wie die Leiste im Video, hell und dunkel.
const card = (v: View) => {
  const W = CARD_W
  const H = CARD_H
  const accent = !v.isWarm ? 'var(--off)' : v.isFading ? '#e0a03a' : '#e07a5f'
  const freeColor = v.free === null ? 'var(--off)' : v.free <= 10 ? '#e05252' : v.free <= 30 ? '#e0a03a' : 'var(--bar)'
  const segs = Array.from(
    { length: SEGMENTS },
    (_, i) => `<rect x="${130 + i * 12}" y="16" width="8" height="12" rx="2" fill="${i < v.lit ? accent : 'var(--off)'}"/>`,
  ).join('')
  const barX = 400
  const barW = 110
  const fill = v.free === null ? 0 : Math.round((v.free / 100) * barW)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${22 - H / 2} ${W} ${H}" width="${Math.round(W * SCALE)}" height="${Math.round(H * SCALE)}">
<style>
  svg { --card:#f6f4f1; --line:#e2ded8; --text:#2b2926; --dim:#8a857d; --off:#d9d4cc; --bar:#3d3a35; --track:#e4e0da; }
  @media (prefers-color-scheme: dark) {
    svg { --card:#262523; --line:#3a3835; --text:#ecebe8; --dim:#9a968f; --off:#4a4743; --bar:#ece6dc; --track:#45423e; }
  }
  text { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 15px; dominant-baseline: central; }
</style>
<circle cx="20" cy="22" r="4.5" fill="${accent}"/>
<text x="34" y="22" fill="var(--text)" font-weight="600">${v.isWarm ? 'Cache warm' : 'Cache kalt'}</text>
${segs}
<text x="${130 + SEGMENTS * 12 + 8}" y="22" fill="var(--dim)">${esc(v.cacheText)}</text>
<line x1="296" y1="14" x2="296" y2="30" stroke="var(--line)" stroke-width="1.5"/>
<text x="310" y="22" fill="var(--text)" font-weight="600">Kontingent</text>
<rect x="${barX}" y="19" width="${barW}" height="6" rx="3" fill="var(--track)"/>
${fill > 0 ? `<rect x="${barX}" y="19" width="${fill}" height="6" rx="3" fill="${freeColor}"/>` : ''}
<text x="${barX + barW + 12}" y="22" fill="var(--dim)">${esc(v.freeText)}</text>
</svg>`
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
    const limit = tightest(await read($, limits))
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
    }
    const alt = `${view.isWarm ? 'Cache warm' : 'Cache kalt'}, ${view.cacheText}. Kontingent ${view.freeText}.`

    if (e.surface !== 'terminal') {
      const { Svg } = $.ui.resolve(e)
      return <Svg source={card(view)} alt={alt} width={Math.round(CARD_W * SCALE)} height={Math.round(CARD_H * SCALE)} />
    }

    const { Box, Text } = $.ui.resolve(e)
    const cacheColor = !view.isWarm ? 'inactive' : view.isFading ? 'warning' : 'claude'
    const filled = free === null ? 0 : Math.round((free / 100) * BAR_WIDTH)
    const barColor = free === null ? 'inactive' : free <= 10 ? 'error' : free <= 30 ? 'warning' : 'text'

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
      </Box>
    )
  })
}
