import type { On } from 'claude-code'
import { expect, mock, test, type Engine } from 'claude-code/testing'

type Chunk = { kind: string } & Record<string, unknown>

type World = {
  clock: ReturnType<typeof mock.clock>
  chunks: Chunk[]
  id: string
  messages: Record<string, unknown[]>
  clockReads: number
  failingReads: number[]
  callWrites: number
  isStateDown: boolean
}

const RESULT = { turnId: 't1', index: 0, answer: 'the result', toolUses: [], stopReason: 'tool_use', usage: null }

const world = (on: On, chat: Record<string, unknown> = {}): World => {
  const w = {
    chunks: [],
    id: 's1',
    messages: {},
    clockReads: 0,
    failingReads: [],
    callWrites: 0,
    isStateDown: false,
  } as unknown as World

  on('clock.now', {}, (_$, e, next) => {
    w.clockReads += 1
    if (w.failingReads.includes(w.clockReads)) throw new Error('clock is down')

    return next(e)
  })
  w.clock = mock.clock(on, { now: 1000 })
  mock.env(on, { USERPROFILE: 'C:/probe' })
  mock.store(on)
  on('state.set', (_$, e, next) => {
    if ((e as { key: string }).key !== 'foldCall') return next(e)

    w.callWrites += 1

    return w.isStateDown ? ({ deny: 'state is down' } as never) : next(e)
  })
  on('settings.read', (_$, e) =>
    ({
      value: (e as { source?: string }).source === 'user' ? { ccChatTweaks: { chat: { 'tool-fold': { use: true }, ...chat } } } : {},
    }) as never,
  )
  on('session.start', (_$, e) => ({ cwd: (e as { cwd: string }).cwd }) as never)
  on('session.id', () => ({ value: w.id }) as never)
  on('session.messages', () => ({ value: w.messages[w.id] ?? [] }) as never)
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1000 }, rateLimits: [] } }) as never)
  on('ui.render', () => ({ type: 'Text', props: {}, children: ['engine row'] }) as never)
  on('turn.step', async function* () {
    yield* w.chunks

    return RESULT
  } as never)

  return w
}

const THINKING: Chunk = { kind: 'thinking', index: 0, text: '' }
const TEXT: Chunk = { kind: 'text', index: 0, text: 'hi' }
const INPUT: Chunk = { kind: 'input', index: 0, json: '' }
const STOP: Chunk = { kind: 'stop', stopReason: 'tool_use', usage: null }
const tool = (id: string): Chunk => ({ kind: 'tool', index: 0, id, name: 'Read' })

const respond = async ($: Engine, w: World, steps: [number, Chunk][], agentId?: string) => {
  w.chunks = steps.map(([, chunk]) => chunk)
  const stream = ($.turn.step as unknown as (e: unknown) => AsyncGenerator<Chunk, unknown>)({
    turnId: 't1',
    index: 0,
    model: 'm',
    messageCount: 1,
    ...(agentId === undefined ? {} : { agentId }),
  })
  const kinds: string[] = []

  for (const [wait] of steps) {
    if (wait > 0) await w.clock.advance(wait)
    const { value, done } = await stream.next()
    if (!done) kinds.push(value.kind)
  }

  return { kinds, result: (await stream.next()).value }
}

const append = ($: Engine, id: string) =>
  $.session.append({
    door: 'response',
    origin: { kind: 'model', model: 'test-model' },
    uuid: `call-${id}`,
    message: { type: 'assistant', role: 'assistant', content: [{ type: 'tool_use', id, name: 'Read', input: {} }] },
  })

const finish = async ($: Engine, ...ids: string[]): Promise<void> => {
  for (const id of ids) {
    await $.session.append({
      door: 'tool-result',
      origin: { kind: 'tool', tool: 'Read' },
      uuid: `result-${id}`,
      message: { type: 'user', role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] },
    })
  }

  await $.session.append({
    door: 'response',
    origin: { kind: 'model', model: 'test-model' },
    uuid: `text-${ids.join()}`,
    message: { type: 'assistant', role: 'assistant', content: [{ type: 'text', text: 'done' }] },
  })
}

const rowText = async ($: Engine, id: string): Promise<string> => {
  const ui = await $.ui.mount({
    plugin: 'cc-chat-tweaks',
    surface: 'terminal',
    component: 'ToolUse',
    requestId: id,
    props: { tool_use_id: id, tool: 'Read', input: {}, isRunning: false, isErrored: false, isInterrupted: false, output: {} } as never,
  })
  const found = await ui.findAll({ type: 'Text' })

  await ui.unmount()

  return found.map(item => item.text).join('')
}

test('the thinking time of several responses adds up in one folded line', async ($, on) => {
  const w = world(on)

  await respond($, w, [[500, THINKING], [0, THINKING], [2000, TEXT], [0, tool('a')], [0, STOP]])
  await append($, 'a')
  await respond($, w, [[700, THINKING], [3100, tool('b')], [0, STOP]])
  await append($, 'b')
  await finish($, 'a', 'b')

  expect(await rowText($, 'a')).toBe('● Called 2 times, thought 5.1s Read')
})

test('two thinking spans before a call add up, and the next call does not get them again', async ($, on) => {
  const w = world(on)

  await respond($, w, [
    [0, THINKING], [1000, TEXT], [4000, THINKING], [2000, tool('a')], [0, INPUT], [0, tool('b')], [0, STOP],
  ])
  await append($, 'a')
  await finish($, 'a')
  await append($, 'b')
  await finish($, 'b')

  expect(await rowText($, 'a')).toBe('● Called 1 time, thought 3.0s Read')
  expect(await rowText($, 'b')).toBe('● Called 1 time Read')
})

test('the thinking of a response without a call does not reach the next response', async ($, on) => {
  const w = world(on)

  await respond($, w, [[0, THINKING], [5000, TEXT], [0, STOP]])
  await respond($, w, [[0, TEXT], [1000, tool('a')], [0, STOP]])
  await append($, 'a')
  await finish($, 'a')

  expect(await rowText($, 'a')).toBe('● Called 1 time Read')
})

test('a subagent response leaves no record, and the same response in the main chat leaves one', async ($, on) => {
  const w = world(on)
  const steps: [number, Chunk][] = [[0, THINKING], [2000, tool('a')], [0, STOP]]

  expect((await respond($, w, steps, 'sub-1')).kinds).toEqual(['thinking', 'tool', 'stop'])
  expect(w.callWrites).toBe(0)

  await respond($, w, steps)

  expect(w.callWrites).toBe(1)
})

test('the clock is read only at the start and the end of a thinking span', async ($, on) => {
  const w = world(on)

  await respond($, w, [[0, TEXT], [0, THINKING], [0, THINKING], [0, THINKING], [0, TEXT], [0, TEXT], [0, tool('a')], [0, STOP]])

  expect(w.clockReads).toBe(2)
})

test('a clock that fails passes every chunk and the result on', async ($, on) => {
  const w = world(on)
  w.failingReads = [1, 2, 3, 4]

  const { kinds, result } = await respond($, w, [[0, THINKING], [0, THINKING], [0, tool('a')], [0, STOP]])

  expect(w.clockReads).toBeGreaterThan(0)
  expect(kinds).toEqual(['thinking', 'thinking', 'tool', 'stop'])
  expect(result).toEqual(RESULT)
})

test('a store that fails passes every chunk and the result on', async ($, on) => {
  const w = world(on)
  w.isStateDown = true

  const { kinds, result } = await respond($, w, [[0, THINKING], [0, tool('a')], [0, STOP]])

  expect(w.callWrites).toBe(1)
  expect(kinds).toEqual(['thinking', 'tool', 'stop'])
  expect(result).toEqual(RESULT)
})

test('a span whose end could not be read is dropped, and the next span is measured alone', async ($, on) => {
  const w = world(on)
  w.failingReads = [2]

  await respond($, w, [[0, THINKING], [2000, TEXT], [3000, THINKING], [1000, tool('a')], [0, STOP]])
  await append($, 'a')
  await finish($, 'a')

  expect(await rowText($, 'a')).toBe('● Called 1 time, thought 1.0s Read')
})

test('the thinking time is measured while the session band is on', async ($, on) => {
  const w = world(on, { band: { use: true } })

  const { kinds } = await respond($, w, [[0, THINKING], [2000, tool('a')], [0, STOP]])
  await append($, 'a')
  await finish($, 'a')

  expect(kinds).toEqual(['thinking', 'tool', 'stop'])
  expect(await rowText($, 'a')).toBe('● Called 1 time, thought 2.0s Read')
})

test('a second replay of a session keeps the thinking time measured live', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: 'C:/probe', surface: null, isInteractive: true })
  await respond($, w, [[0, THINKING], [2000, tool('a')], [0, STOP]])
  await append($, 'a')
  await finish($, 'a')

  w.messages.s1 = [
    { role: 'user', text: 'prompt', toolUses: [] },
    { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'a', tool: 'Read', input: {} }] },
    { role: 'user', text: '', toolUses: [], toolResults: [{ tool_use_id: 'a', text: '', isError: false }] },
    { role: 'assistant', text: 'done', toolUses: [] },
  ]
  w.id = 's2'
  await w.clock.advance(600)
  w.id = 's1'
  await w.clock.advance(600)

  expect(await rowText($, 'a')).toBe('● Called 1 time, thought 2.0s Read')
})
