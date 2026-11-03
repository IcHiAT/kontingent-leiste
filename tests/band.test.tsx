import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'kontingent-leiste',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isWorking: false, maxRows: 4 },
} as const

test('die Leiste zeichnet auf jeder Oberfläche, auch wenn die Uhr hinterherhinkt', async ($, on) => {
  on('state.get', (_, e) => {
    if (e.key === 'cachedAt') return { value: { value: 5_000_000, version: 1 } }
    if (e.key === 'now') return { value: { value: 0, version: 1 } }
    if (e.key === 'limits') return { value: { value: [{ kind: 'five_hour', percentUsed: 32 }], version: 1 } }
    return { value: { value: null, version: 0 } }
  })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const node =
      surface === 'desktop'
        ? await ui.find({ type: 'Svg' })
        : await ui.find({ type: 'Text', text: /Kontingent/ })
    expect(node).toBeTruthy()
    await ui.unmount()
  }
})
