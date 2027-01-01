import type { On } from 'claude-code'
import { expect, mock, test, type Engine } from 'claude-code/testing'

const PLUGIN = 'cc-chat-tweaks'
const MIN = 60 * 1000

type Server = { startedAt: number; endedAt?: number }

type World = {
  clock: ReturnType<typeof mock.clock>
  cost: number | undefined
  percent: number | undefined
  turns: number
  usageFails: boolean
  usageCalls: number
  tokens: number
  server: Server[]
  stored: Record<string, unknown>
  sessionId: string
  storeFails: boolean
}

type Options = { band?: Record<string, unknown> | null; withUsage?: boolean; store?: Record<string, unknown> }

const world = ($: Engine, on: On, options: Options = {}): World => {
  const w: World = {
    clock: mock.clock(on, { now: 1000 }),
    cost: 1,
    percent: 42,
    turns: 3,
    usageFails: false,
    usageCalls: 0,
    tokens: 200,
    server: [],
    stored: {},
    sessionId: 's1',
    storeFails: false,
  }
  const band = options.band === undefined ? {} : options.band
  const chat = band === null ? {} : { band: { use: true, ...band } }

  Object.assign(w.stored, options.store ?? {})
  on('store.get', (_$, e) => {
    if (w.storeFails) throw new Error('store is down')

    return { value: w.stored[(e as { key: string }).key] } as never
  })
  on('store.set', (_$, e) => {
    const { key, value } = e as { key: string; value: unknown }

    w.stored[key] = JSON.parse(JSON.stringify(value)) as unknown

    return { value: undefined } as never
  })
  on('store.delete', (_$, e) => {
    delete w.stored[(e as { key: string }).key]

    return { value: undefined } as never
  })
  on('store.keys', () => ({ value: Object.keys(w.stored) }) as never)
  on('session.id', () => ({ value: w.sessionId }) as never)
  on('settings.read', (_$, e) =>
    ({
      value: (e as { source?: string }).source === 'user' ? { ccChatTweaks: { chat, prompt: { 'prompt-upgrade': { use: false } } } } : {},
    }) as never,
  )
  on('session.turns', () => ({ value: w.turns }) as never)

  if (options.withUsage !== false) {
    on('session.usage', () => {
      w.usageCalls += 1
      if (w.usageFails) throw new Error('usage is down')

      return {
        value: {
          startedAt: 0,
          context: { window: 1000, ...(w.percent === undefined ? {} : { percent: w.percent }) },
          rateLimits: [],
          ...(w.cost === undefined ? {} : { cost: { usd: w.cost } }),
        },
      } as never
    })
  }

  on('turn.step', async function* (_$: unknown, e: unknown) {
    yield { kind: 'text', index: 0, text: 'a' }
    yield {
      kind: 'stop',
      stopReason: 'end_turn',
      usage: { model: 'm', input_tokens: 1, output_tokens: w.tokens, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    }

    return {
      turnId: (e as { turnId: string }).turnId,
      index: 0,
      answer: 'a',
      toolUses: [],
      ...(w.server.length === 0 ? {} : { serverToolUses: w.server }),
      stopReason: 'end_turn',
      usage: null,
    }
  } as never)
  on('turn.complete', () => ({ text: '' }) as never)
  on('turn.start', (_$, e) => ({ turnId: (e as { turnId: string }).turnId }) as never)
  on('prompt.submit', (_$, e) => ({ text: (e as { text: string }).text }) as never)
  on('ui.log', () => ({ value: undefined }) as never)
  on('ui.toast', () => ({ value: undefined }) as never)
  on('ui.render', () => ({ type: 'Text', props: {}, children: ['BASE'] }) as never)

  return w
}

const prompt = ($: Engine, kind: 'composer' | 'bridge' | 'task-notification' = 'composer') =>
  $.prompt.submit({ text: 'x', wait: false, origin: { kind } as never })

type StepCall = { turnId: string; index: number; model: string; messageCount: number; agentId?: string; effort?: string }

type StepRequest = Partial<Pick<StepCall, 'model' | 'effort'>>

const stream = ($: Engine, turnId: string, agentId?: string, request: StepRequest = {}) =>
  ($.turn.step as unknown as (e: StepCall) => AsyncGenerator<{ kind: string }, unknown>)({
    turnId,
    index: 0,
    model: 'm',
    messageCount: 1,
    ...request,
    ...(agentId === undefined ? {} : { agentId }),
  })

type StepPlan = { turnId: string; agentId?: string; wait: number; content: number; costAfter?: number | undefined; request?: StepRequest }

const step = async ($: Engine, w: World, plan: StepPlan): Promise<string[]> => {
  const kinds: string[] = []
  const s = stream($, plan.turnId, plan.agentId, plan.request)

  await w.clock.advance(plan.wait)
  const first = await s.next()
  if (!first.done) kinds.push(first.value.kind)
  await w.clock.advance(plan.content)
  const second = await s.next()
  if (!second.done) kinds.push(second.value.kind)
  if ('costAfter' in plan) w.cost = plan.costAfter
  const last = await s.next()
  if (!last.done) kinds.push(last.value.kind)

  return kinds
}

const complete = ($: Engine, turnId: string, agentId?: string) =>
  ($.turn as unknown as { complete: (e: unknown) => Promise<unknown> }).complete({
    reason: 'answer',
    answer: '',
    durationMs: 1,
    isAborted: false,
    turnId,
    ...(agentId === undefined ? {} : { agentId }),
  })

type Drawn = { texts: string[]; rows: string[]; line: string; bordered: { props: Record<string, unknown> }[]; colored: { text: string; color: unknown }[] }

const draw = async ($: Engine, props: Record<string, unknown> = {}): Promise<Drawn> => {
  const ui = await $.ui.mount({
    plugin: PLUGIN,
    surface: 'terminal',
    component: 'AbovePrompt',
    requestId: 'band',
    props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 90, ...props } as never,
  })
  const texts = await ui.findAll({ type: 'Text' })
  const boxes = await ui.findAll({ type: 'Box' })
  await ui.unmount()

  return {
    texts: texts.map(item => item.text),
    rows: boxes.filter(item => item.props.flexWrap === 'nowrap').map(item => item.text),
    line: texts.map(item => item.text).join(' '),
    bordered: boxes.filter(item => item.props.borderColor !== undefined),
    colored: texts.map(item => ({ text: item.text, color: item.props.color })),
  }
}

const bandTexts = async ($: Engine) => (await draw($)).texts.filter(text => text !== 'BASE')

const inOrder = (line: string, parts: readonly string[]): boolean => {
  let at = -1

  for (const part of parts) {
    const next = line.indexOf(part, at + 1)
    if (next <= at) return false
    at = next
  }

  return true
}

const firstTurn = async ($: Engine, w: World) => {
  await prompt($)
  w.server = [{ startedAt: 4500, endedAt: 4900 }]
  await step($, w, { turnId: 't1', wait: 2000, content: 2000, costAfter: 1.25 })
  w.server = []
  await complete($, 't1')
}

test('the elapsed time runs from the prompt while the turn works and stops at its end', async ($, on) => {
  const w = world($, on)

  expect((await draw($, { isWorking: true })).texts).toContain('--:--:--')

  await prompt($)
  const s = stream($, 't1')
  await w.clock.advance(65_000)

  expect((await draw($, { isWorking: true })).texts).toContain('00:01:05')

  await s.next()
  await w.clock.advance(60_000)
  await s.next()
  await s.next()
  await complete($, 't1')
  await w.clock.advance(30_000)

  expect((await draw($)).texts).toContain('00:02:05')

  await prompt($)
  await w.clock.advance(3000)

  expect((await draw($, { isWorking: true })).texts).toContain('00:00:03')
})

test('after one turn the band shows turns, speed, turn cost, session cost, context and cache in the default order', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  await w.clock.advance(51 * MIN)

  const drawn = await draw($)

  expect(inOrder(drawn.line, ['Turn 1', '125 t/s | 125 t/s', '$0.25', '$1.25', '42%', '09:00'])).toBe(true)
  expect(drawn.texts).toContain('BASE')
})

test('the turn number is followed by the session turn count with no space around the slash', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)

  expect((await draw($)).line).toContain('Turn 1/3')

  w.turns = 5

  expect((await draw($)).line).toContain('Turn 1/5')
})

test('the Turn label and number are yellow only while a turn runs', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  const turnColors = (drawn: Drawn) => drawn.colored.filter(item => item.text === 'Turn' || item.text === '1/3').map(item => item.color)

  expect(turnColors(await draw($, { isWorking: true }))).toEqual(['yellow', 'yellow'])
  expect(turnColors(await draw($))).toEqual([undefined, undefined])
})

test('the Turn label and number stay yellow while a background agent runs after the main turn', async ($, on) => {
  const w = world($, on)
  let status = 'running'
  on('agent.list', () => ({ value: [{ id: 'a1', description: 'd', type: 't', status }] }) as never)
  await firstTurn($, w)
  const turnColors = (drawn: Drawn) => drawn.colored.filter(item => item.text === 'Turn' || item.text === '1/3').map(item => item.color)

  expect(turnColors(await draw($))).toEqual(['yellow', 'yellow'])

  status = 'completed'

  expect(turnColors(await draw($))).toEqual([undefined, undefined])
})

test('the session turn count is left out when use-turns-total is off', async ($, on) => {
  const w = world($, on, { band: { 'use-turns-total': false } })
  await firstTurn($, w)

  const drawn = await draw($)

  expect(drawn.line).toContain('Turn 1')
  expect(drawn.line).not.toContain('Turn 1/')
})

test('the session turn count is left out before the first prompt', async ($, on) => {
  world($, on)

  const drawn = await draw($)

  expect(drawn.line).toContain('Turn —')
  expect(drawn.line).not.toContain('Turn —/')
})

test('the band keeps what the hooks beneath drew and stacks its own row under it', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  await w.clock.advance(51 * MIN)

  const drawn = await draw($)

  expect(drawn.texts.filter(text => text === 'BASE')).toHaveLength(1)
  expect(inOrder(drawn.line, ['Turn 1', '09:00'])).toBe(true)
})

test('the band draws nothing of its own when its switch is off', async ($, on) => {
  const w = world($, on, { band: null })
  await firstTurn($, w)

  expect((await draw($)).texts).toEqual(['BASE'])
})

test('with the band off a turn runs without reading usage', async ($, on) => {
  const w = world($, on, { band: null, withUsage: false })
  const kinds = await step($, w, { turnId: 't1', wait: 10, content: 10 })
  await complete($, 't1')

  expect(kinds).toEqual(['text', 'stop'])
  expect(w.usageCalls).toBe(0)
})

test('a stream the consumer closes early throws nothing and leaves the speed unset', async ($, on) => {
  const w = world($, on)
  const s = stream($, 't1')
  await w.clock.advance(1000)
  await s.next()
  const closed = await s.return(undefined).then(
    () => 'ok',
    (error: unknown) => String(error),
  )

  expect(closed).toBe('ok')
  expect((await draw($)).line).not.toContain('t/s')
})

test('a usage failure leaves the chunks and the step result as they were', async ($, on) => {
  const w = world($, on)
  w.usageFails = true

  const kinds = await step($, w, { turnId: 't1', wait: 1000, content: 1000 })

  expect(kinds).toEqual(['text', 'stop'])
})

test('the speed of a new turn starts over instead of mixing with the last turn', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  w.tokens = 100
  await step($, w, { turnId: 't2', wait: 1000, content: 2000 })

  expect((await draw($)).line).toContain('50 t/s | 83 t/s')
})

test('a subagent step changes neither the speed nor the costs', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  w.tokens = 900
  await step($, w, { turnId: 'sub', agentId: 'a1', wait: 1000, content: 1000, costAfter: 3 })

  const drawn = await draw($)

  expect(drawn.line).toContain('125 t/s | 125 t/s')
  expect(drawn.line).toContain('$0.25')
  expect(drawn.line).toContain('$1.25')
})

test('a subagent turn end keeps the cache countdown and adds its cost to the turn cost of the prompt', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  await w.clock.advance(55 * MIN)
  w.cost = 2
  await complete($, 'sub', 'a1')

  const drawn = await draw($)

  expect(drawn.line).toContain('05:00')
  expect(drawn.line).toContain('$1.00')
  expect(drawn.line).toContain('$2.00')
})

test('the band hides when every item is off', async ($, on) => {
  const off = { 'use-model': false, 'use-turns': false, 'use-elapsed': false, 'use-speed': false, 'use-turn-cost': false, 'use-session-cost': false, 'use-context': false, 'use-cache': false }
  const w = world($, on, { band: off })
  await firstTurn($, w)

  expect((await draw($)).texts).toEqual(['BASE'])
})

test('the band hides before the first prompt and under a survey', async ($, on) => {
  const w = world($, on)
  w.turns = 0

  expect((await draw($)).texts).toEqual(['BASE'])

  w.turns = 3

  expect((await draw($, { hasSurvey: true })).texts).toEqual(['BASE'])
})

test('values the usage does not have are dashes, not zeros', async ($, on) => {
  const w = world($, on)
  w.cost = undefined
  w.percent = undefined
  await step($, w, { turnId: 't1', wait: 1000, content: 1000 })

  const drawn = await draw($)

  expect(drawn.texts.filter(text => text === '—').length).toBeGreaterThanOrEqual(2)
  expect(drawn.line).not.toContain('$0.00')
  expect(drawn.line).not.toContain('0%')
})

test('an item switched off is left out and the others stay', async ($, on) => {
  const w = world($, on, { band: { 'use-speed': false } })
  await firstTurn($, w)
  await w.clock.advance(51 * MIN)

  const drawn = await draw($)

  expect(drawn.line).not.toContain('t/s')
  expect(inOrder(drawn.line, ['Turn 1', '$0.25', '$1.25', '42%', '09:00'])).toBe(true)
})

test('the order setting puts its items first and the rest after them in the default order', async ($, on) => {
  const w = world($, on, { band: { order: ['cache', 'turns'] } })
  await firstTurn($, w)
  await w.clock.advance(51 * MIN)

  expect(inOrder((await draw($)).line, ['09:00', 'Turn 1', '125 t/s | 125 t/s', '$0.25', '$1.25', '42%'])).toBe(true)
})

test('the cache shows only in the last 10 minutes, and its frame is red with the icon and the text in that color', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  await w.clock.advance(40 * MIN + 1000)

  const hidden = await draw($)

  expect(hidden.bordered).toEqual([])
  expect(hidden.texts.filter(text => /^[\d:]+$/.test(text))).toEqual(['00:00:04'])

  await w.clock.advance(10 * MIN)
  const red = await draw($)

  expect(red.bordered.map(box => box.props.borderColor)).toEqual(['#e0846b'])
  expect(red.bordered[0]?.props.borderStyle).toBe('round')
  expect(red.colored.filter(item => /^\d\d:\d\d$/.test(item.text)).at(-1)?.color).toBe('#e0846b')
})

test('the cache and its frame are left out while a turn runs', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  await w.clock.advance(55 * MIN)

  const idle = await draw($)
  const working = await draw($, { isWorking: true })

  expect(idle.texts).toContain('05:00')
  expect(working.bordered).toEqual([])
  expect(working.texts).not.toContain('05:00')
  expect(working.texts).not.toContain('…')
})

test('no frame when the cache item is off', async ($, on) => {
  const w = world($, on, { band: { 'use-cache': false } })
  await firstTurn($, w)
  await w.clock.advance(50 * MIN + 1000)

  expect((await draw($)).bordered).toEqual([])
})

test('the cache says dashes after the hour and never a negative time', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  await w.clock.advance(65 * MIN)

  expect((await draw($)).texts.filter(text => text === '--:--')).toHaveLength(1)
})

test('the cache is left out before the first turn ends and while more than 10 minutes remain', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)

  expect((await draw($)).texts.filter(text => text === ' | ')).toHaveLength(6)
})

test('a narrow band keeps the long turn and speed text', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)

  const narrow = await draw($, { bodyColumns: 40 })

  expect(narrow.line).toContain('Turn 1')
  expect(narrow.line).toContain('125 t/s | 125 t/s')
  expect(narrow.texts).not.toContain('#1')
})

test('the terminal band goes to two rows when the line does not fit, with no separator at the break', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  const line = 'm | Turn 1/3 | 00:00:04 | 125 t/s | 125 t/s | $0.25 | $1.25 | 42%'
  const flat = (rows: string[]) => rows.map(row => row.replace(/\s/g, ''))

  expect(flat((await draw($, { bodyColumns: line.length + 2 })).rows)).toEqual(flat([line]))
  expect(flat((await draw($, { bodyColumns: line.length + 1 })).rows)).toEqual(
    flat(['m | Turn 1/3 | 00:00:04 | 125 t/s | 125 t/s | $0.25 | $1.25', '42%']),
  )
})

test('the separators never shrink, so a narrow row is cut instead of run together', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  const ui = await $.ui.mount({
    plugin: PLUGIN,
    surface: 'terminal',
    component: 'AbovePrompt',
    requestId: 'band',
    props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 20 } as never,
  })
  const separators = (await ui.findAll({ type: 'Box' })).filter(item => item.text === ' | ')
  await ui.unmount()

  expect(separators).toHaveLength(5)
  expect(separators.every(item => item.props.flexShrink === 0)).toBe(true)
})

test('the frame of the cache warning takes two cells of the row', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  await w.clock.advance(51 * MIN)
  const line = 'm | Turn 1/3 | 00:00:04 | 125 t/s | 125 t/s | $0.25 | $1.25 | 42% | 09:00'

  expect((await draw($, { bodyColumns: line.length + 4 })).rows).toHaveLength(1)
  expect((await draw($, { bodyColumns: line.length + 3 })).rows).toHaveLength(2)
})

test('a surface other than the terminal keeps one row at any width', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  const ui = await $.ui.mount({
    plugin: PLUGIN,
    surface: 'desktop',
    component: 'AbovePrompt',
    requestId: 'band',
    props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 30 } as never,
  })
  const rows = (await ui.findAll({ type: 'Box' })).filter(item => item.props.flexWrap === 'nowrap')
  await ui.unmount()

  expect(rows).toHaveLength(1)
})

test('a dim | with one space on each side sits between items and not at either end', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)

  const items = await bandTexts($)

  expect(items.filter(text => text === ' | ').length).toBe(6)
  expect(items[0]).not.toBe(' | ')
  expect(items.at(-1)).not.toBe(' | ')
})

test('the terminal band draws no emoji in place of the icons', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)

  expect((await draw($)).line).not.toMatch(/[⚡⏱⧗]/)
})

test('only a surface that draws svg gets the icon elements', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)

  const svgs = async (surface: 'terminal' | 'desktop') => {
    const ui = await $.ui.mount({
      plugin: PLUGIN,
      surface,
      component: 'AbovePrompt',
      requestId: 'band',
      props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 90 } as never,
    })
    const found = await ui.findAll({ type: 'Svg' })
    await ui.unmount()
    return found.length
  }

  expect(await svgs('terminal')).toBe(0)
  expect(await svgs('desktop')).toBeGreaterThan(0)
})

test('steps of the same turn add up even when a turn start of another turn comes between them', async ($, on) => {
  const w = world($, on)
  w.tokens = 100
  await step($, w, { turnId: 't1', wait: 1000, content: 1000 })
  await ($.turn as unknown as { start: (e: unknown) => Promise<unknown> }).start({ text: 'x', turnId: 'other' })
  w.tokens = 100
  await step($, w, { turnId: 't1', wait: 1000, content: 1000 })

  expect((await draw($)).line).toContain('100 t/s | 100 t/s')
})

test('a prompt sent before any cost is known counts the turn cost from zero', async ($, on) => {
  const w = world($, on)
  w.cost = undefined
  await prompt($)
  await step($, w, { turnId: 't1', wait: 1000, content: 1000, costAfter: 1.25 })
  await complete($, 't1')

  expect(inOrder((await draw($)).line, ['Turn 1', '$1.25', '$1.25'])).toBe(true)
})

test('a usage failure at a prompt leaves that prompt without a turn cost', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  w.usageFails = true
  await prompt($)
  w.usageFails = false
  await step($, w, { turnId: 't2', wait: 1000, content: 1000, costAfter: 1.5 })
  await complete($, 't2')

  const drawn = await draw($)

  expect(drawn.line).toContain('Turn 2')
  expect(drawn.line).not.toContain('$0.25')
  expect(drawn.line).not.toContain('$0.00')
  expect(drawn.line).toContain('$1.50')
})

test('after a resume the turn number goes on from the count stored for the session', async ($, on) => {
  const w = world($, on, { store: { bandPrompts: { s0: 9, s1: 5 } } })
  await firstTurn($, w)

  expect((await draw($)).line).toContain('Turn 6')

  await prompt($)

  expect((await draw($)).line).toContain('Turn 7')
  expect(w.stored.bandPrompts).toEqual({ s0: 9, s1: 7 })
})

test('a new session starts at turn 1 and stores its count', async ($, on) => {
  const w = world($, on, { store: { bandPrompts: { s0: 9 } } })
  await firstTurn($, w)

  expect((await draw($)).line).toContain('Turn 1')
  expect(w.stored.bandPrompts).toEqual({ s0: 9, s1: 1 })
})

test('a turn the user did not prompt adds its cost to the last prompt', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  await step($, w, { turnId: 't9', wait: 1000, content: 1000, costAfter: 1.75 })
  await complete($, 't9')

  const drawn = await draw($)

  expect(inOrder(drawn.line, ['Turn 1', '$0.75', '$1.75'])).toBe(true)
})

test('a notification prompt neither counts as a turn nor starts the turn cost over', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  await prompt($, 'task-notification')
  await step($, w, { turnId: 't2', wait: 1000, content: 1000, costAfter: 1.5 })
  await complete($, 't2')

  expect(inOrder((await draw($)).line, ['Turn 1', '$0.50', '$1.50'])).toBe(true)
})

test('a prompt typed at the input or sent through the bridge counts the next turn and starts its cost over', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  await prompt($, 'bridge')
  await step($, w, { turnId: 't2', wait: 1000, content: 1000, costAfter: 1.4 })
  await complete($, 't2')
  await prompt($)
  await step($, w, { turnId: 't3', wait: 1000, content: 1000, costAfter: 1.5 })
  await complete($, 't3')

  expect(inOrder((await draw($)).line, ['Turn 3', '$0.10', '$1.50'])).toBe(true)
})

test('a step whose usage has no cost keeps the last costs', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  await step($, w, { turnId: 't2', wait: 1000, content: 1000, costAfter: undefined })

  const drawn = await draw($)

  expect(inOrder(drawn.line, ['$0.25', '$1.25'])).toBe(true)
})

test('with the band off a prompt reads no usage', async ($, on) => {
  const w = world($, on, { band: null })
  await prompt($)

  expect(w.usageCalls).toBe(0)
})

test('steps of one turn with different speeds each count once in the average', async ($, on) => {
  const w = world($, on)
  await step($, w, { turnId: 't1', wait: 1000, content: 1000 })
  w.tokens = 100
  await step($, w, { turnId: 't1', wait: 1000, content: 2000 })

  expect((await draw($)).line).toContain('100 t/s | 100 t/s')
})

test('the average goes on from the sum stored for the session and leaves the other sessions alone', async ($, on) => {
  const other = { tokens: 9, ms: 900 }
  const w = world($, on, { store: { bandSpeeds: { s0: other, s1: { tokens: 100, ms: 2000 } } } })
  await firstTurn($, w)

  expect((await draw($)).line).toContain('125 t/s | 83 t/s')
  expect(w.stored.bandSpeeds).toEqual({ s0: other, s1: { tokens: 300, ms: 3600 } })
})

test('a switch to another session goes on from the sum of that session', async ($, on) => {
  const w = world($, on, { store: { bandSpeeds: { s2: { tokens: 100, ms: 3000 } } } })
  await firstTurn($, w)
  w.sessionId = 's2'
  w.tokens = 100
  await step($, w, { turnId: 't2', wait: 1000, content: 1000 })

  expect((await draw($)).line).toContain('100 t/s | 50 t/s')
  expect(w.stored.bandSpeeds).toEqual({ s1: { tokens: 200, ms: 1600 }, s2: { tokens: 200, ms: 4000 } })
})

test('the average is left out when use-speed-average is off and still adds up', async ($, on) => {
  const w = world($, on, { band: { 'use-speed-average': false } })
  await firstTurn($, w)

  expect((await draw($)).texts.filter(text => text.endsWith('t/s'))).toEqual(['125 t/s'])
  expect(w.stored.bandSpeeds).toEqual({ s1: { tokens: 200, ms: 1600 } })
})

test('a step faster than 1000 t/s does not change the average', async ($, on) => {
  const w = world($, on)
  await firstTurn($, w)
  w.tokens = 5000
  await step($, w, { turnId: 't2', wait: 1000, content: 1000 })

  expect((await draw($)).line).toContain('125 t/s | 125 t/s')
  expect(w.stored.bandSpeeds).toEqual({ s1: { tokens: 200, ms: 1600 } })
})

test('a store that cannot be read leaves the stored sum alone and the turn speed without an average', async ($, on) => {
  const stored = { s1: { tokens: 100, ms: 2000 } }
  const w = world($, on, { store: { bandSpeeds: stored } })
  w.storeFails = true
  await firstTurn($, w)

  expect((await draw($)).texts.filter(text => text.endsWith('t/s'))).toEqual(['125 t/s'])
  expect(w.stored.bandSpeeds).toEqual(stored)
})

const OPUS: StepRequest = { model: 'claude-opus-5-6', effort: 'high' }

test('the model and effort of the request stand first in the band from the moment it is sent', async ($, on) => {
  const w = world($, on)

  expect((await bandTexts($))[0]).toBe('—')

  const s = stream($, 't1', undefined, OPUS)
  await w.clock.advance(1000)
  await s.next()

  expect((await bandTexts($)).slice(0, 3)).toEqual(['Opus 5.6 (high)', ' | ', 'Turn'])

  await s.next()
  await s.next()
})

test('the model and effort are cyan', async ($, on) => {
  const w = world($, on)
  await step($, w, { turnId: 't1', wait: 1000, content: 1000, request: OPUS })

  expect((await draw($)).colored.find(item => item.text === 'Opus 5.6 (high)')?.color).toBe('cyan')
})

test('a later request of the same turn replaces the model and leaves no effort behind', async ($, on) => {
  const w = world($, on)
  await step($, w, { turnId: 't1', wait: 1000, content: 1000, request: OPUS })
  await step($, w, { turnId: 't1', wait: 1000, content: 1000, request: { model: 'claude-haiku-4-5' } })

  const texts = await bandTexts($)

  expect(texts[0]).toBe('Haiku 4.5')
  expect(texts.join(' ')).not.toContain('high')
})

test('a subagent request leaves the model of the main loop', async ($, on) => {
  const w = world($, on)
  await step($, w, { turnId: 't1', wait: 1000, content: 1000, request: OPUS })
  await step($, w, { turnId: 'sub', agentId: 'a1', wait: 1000, content: 1000, request: { model: 'claude-haiku-4-5', effort: 'low' } })

  expect((await bandTexts($))[0]).toBe('Opus 5.6 (high)')
})

test('the model is left out when use-model is off', async ($, on) => {
  const w = world($, on, { band: { 'use-model': false } })
  await step($, w, { turnId: 't1', wait: 1000, content: 1000, request: OPUS })

  const texts = await bandTexts($)

  expect(texts[0]).toBe('Turn')
  expect(texts.join(' ')).not.toContain('Opus')
})

test('an order with the model puts it there', async ($, on) => {
  const w = world($, on, { band: { order: ['turns', 'model'] } })
  await step($, w, { turnId: 't1', wait: 1000, content: 1000, request: OPUS })

  expect(inOrder((await bandTexts($)).join(' '), ['Turn', 'Opus 5.6 (high)', '--:--:--'])).toBe(true)
})

test('an order without the model keeps the model first', async ($, on) => {
  const w = world($, on, { band: { order: ['context', 'turns'] } })
  await step($, w, { turnId: 't1', wait: 1000, content: 1000, request: OPUS })

  expect(inOrder((await bandTexts($)).join(' '), ['Opus 5.6 (high)', '42%', 'Turn'])).toBe(true)
})
