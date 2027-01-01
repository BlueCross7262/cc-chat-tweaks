import type { On } from 'claude-code'
import { expect, mock, test, type Engine } from 'claude-code/testing'

const doctorText = async ($: { command: { run: (input: never) => Promise<{ text?: string }> } }): Promise<string> => {
  const result = await $.command.run({
    command: 'tweaks-doctor',
    args: '',
    origin: { kind: 'plugin', name: 'test' },
  } as never)

  return result.text ?? ''
}

const callRow = (id: string) => ({
  door: 'response' as const,
  origin: { kind: 'model' as const, model: 'test-model' },
  uuid: `call-${id}`,
  message: {
    type: 'assistant' as const,
    role: 'assistant' as const,
    content: [{ type: 'tool_use' as const, id, name: 'Read', input: {} }],
  },
})

const resultRow = (id: string) => ({
  door: 'tool-result' as const,
  origin: { kind: 'tool' as const, tool: 'Read' },
  uuid: `result-${id}`,
  message: {
    type: 'user' as const,
    role: 'user' as const,
    content: [{ type: 'tool_result' as const, tool_use_id: id, content: 'ok' }],
  },
})

test('a tool result row and a post tool event that arrive together both leave their record', async ($, on) => {
  mock.clock(on)
  mock.session(on)
  mock.env(on, { USERPROFILE: 'C:/probe' })
  mock.store(on)
  on('settings.read', () => ({ value: {} }) as never)
  on('classic.PostToolUse', () => ({}) as never)
  await $.session.append(callRow('a'))

  await Promise.all([
    $.session.append(resultRow('a')),
    $.classic.PostToolUse({
      tool_name: 'Read',
      tool_input: {},
      tool_response: {},
      tool_use_id: 'a',
      duration_ms: 5,
    }),
  ])

  const report = await doctorText($)

  expect(report).toContain('time records: 1, done calls: 1')
})

test('a turn end and a post tool event that arrive together both leave their record', async ($, on) => {
  mock.clock(on)
  mock.session(on)
  mock.env(on, { USERPROFILE: 'C:/probe' })
  mock.store(on)
  on('settings.read', () => ({ value: {} }) as never)
  on('classic.PostToolUse', () => ({}) as never)
  on('turn.complete', () => ({ text: '' }))
  await $.session.append(callRow('a'))
  await $.session.append(resultRow('a'))

  await Promise.all([
    $.turn.complete({ reason: 'answer', answer: 'done', durationMs: 1, isAborted: false, turnId: 't1' }),
    $.classic.PostToolUse({
      tool_name: 'Read',
      tool_input: {},
      tool_response: {},
      tool_use_id: 'a',
      duration_ms: 5,
    }),
  ])

  const report = await doctorText($)

  expect(report).toContain('time records: 1, done calls: 1')
  expect(report).toContain('pending: no')
})

const foldWorld = (on: On, chat: Record<string, unknown> = {}, hold: () => Promise<void> = async () => undefined): void => {
  mock.clock(on, { now: 1000 })
  mock.session(on)
  mock.env(on, { USERPROFILE: 'C:/probe' })
  mock.store(on)
  on('settings.read', async (_$, e) => {
    await hold()

    return {
      value: (e as { source?: string }).source === 'user' ? { ccChatTweaks: { chat: { 'tool-fold': { use: true }, ...chat } } } : {},
    } as never
  })
  on('classic.PostToolUse', () => ({}) as never)
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', () => ({ type: 'Text', props: {}, children: ['engine row'] }) as never)
}

const textRow = (id: string) => ({
  ...callRow(id),
  uuid: `text-${id}`,
  message: { type: 'assistant' as const, role: 'assistant' as const, content: [{ type: 'text' as const, text: 'done' }] },
})

const timed = ($: Engine, id: string) =>
  $.classic.PostToolUse({ tool_name: 'Read', tool_input: {}, tool_response: {}, tool_use_id: id, duration_ms: 5 })

const rowText = async (
  $: Engine,
  id: string,
  component: 'ToolUse' | 'ToolResult' = 'ToolUse',
  extra: Record<string, unknown> = { output: {} },
): Promise<string> => {
  const ui = await $.ui.mount({
    plugin: 'cc-chat-tweaks',
    surface: 'terminal',
    component,
    requestId: id,
    props: { tool_use_id: id, tool: 'Read', input: {}, isRunning: false, isErrored: false, isInterrupted: false, ...extra } as never,
  })
  const found = await ui.findAll({ type: 'Text' })

  await ui.unmount()

  return found.map(item => item.text).join('')
}

test('the first of seventy runs stays folded', async ($, on) => {
  foldWorld(on)

  for (let index = 0; index < 70; index += 1) {
    await $.session.append(callRow(`r${index}a`))
    await $.session.append(callRow(`r${index}b`))
    await $.session.append(textRow(`r${index}`))
  }

  expect(await rowText($, 'r0a')).toContain('2 times')
  expect(await rowText($, 'r0b')).toBe('')
  expect(await rowText($, 'r69b')).toBe('')
  expect(await rowText($, 'unknown')).toBe('engine row')
})

test('a finished run still reads Called after more than four hundred later calls', async ($, on) => {
  foldWorld(on)

  for (let run = 0; run < 46; run += 1) {
    const ids = Array.from({ length: 10 }, (_, index) => `r${run}c${index}`)
    const calls = callRow(`r${run}`)
    const results = resultRow(`r${run}`)

    await $.session.append({
      ...calls,
      message: { ...calls.message, content: ids.map(id => ({ type: 'tool_use' as const, id, name: 'Read', input: {} })) },
    })
    await $.session.append({
      ...results,
      message: { ...results.message, content: ids.map(id => ({ type: 'tool_result' as const, tool_use_id: id, content: 'ok' })) },
    })
    await $.session.append(textRow(`r${run}`))
  }

  expect(await rowText($, 'r0c0')).toContain('Called 10 times')
  expect(await doctorText($)).toContain('runs tracked: 46, pending: no')
})

test('a result and a time that arrive before the run reach the header', async ($, on) => {
  foldWorld(on)
  await timed($, 'a')
  await $.session.append(resultRow('a'))
  await $.session.append(callRow('a'))
  await $.session.append(textRow('a'))

  expect(await rowText($, 'a')).toContain('Called 1 time in 5ms Read')
})

test('calls that arrive together all join one run', async ($, on) => {
  foldWorld(on)
  const ids = Array.from({ length: 10 }, (_, index) => `c${index}`)

  await Promise.all(ids.map(id => $.session.append(callRow(id))))

  const report = await doctorText($)

  expect(report).toContain('runs tracked: 1, pending: yes')
  expect((await Promise.all(ids.map(id => rowText($, id)))).filter(text => text.includes('Calling 10 times'))).toHaveLength(1)
})

const endTurn = ($: Engine, extra: { agentId?: string } = {}) =>
  $.turn.complete({ reason: 'answer', answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', ...extra })

test('a turn end that arrives with the next call leaves every call in a run', async ($, on) => {
  foldWorld(on)
  await $.session.append(callRow('a'))
  await Promise.all([
    endTurn($),
    $.session.append(callRow('b')),
    $.session.append(resultRow('a')),
  ])

  expect(await rowText($, 'a')).not.toBe('engine row')
  expect(await rowText($, 'b')).not.toBe('engine row')
})

test('the end of a subagent turn leaves the open run open', async ($, on) => {
  foldWorld(on)
  await $.session.append(callRow('a'))
  await endTurn($, { agentId: 'sub-1' })
  await $.session.append(callRow('b'))

  expect(await rowText($, 'a')).toContain('Calling 2 times Read')
  expect(await rowText($, 'b')).toBe('')
})

test('a turn end sees the run a later row opened while the turn hook waited', async ($, on) => {
  let isArmed = false
  let isGated = false
  let release = (): void => undefined
  let reached = (): void => undefined
  const gate = new Promise<void>(done => { release = () => done() })
  const waiting = new Promise<void>(done => { reached = () => done() })

  on('state.set', (_$, e, next) => {
    isArmed ||= (e as { key: string }).key === 'band'

    return next(e)
  })
  foldWorld(on, { band: { use: true } }, async () => {
    if (isArmed && !isGated) {
      isGated = true
      reached()
      await gate
    }
  })

  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1000 }, rateLimits: [] } }) as never)

  const ended = endTurn($)

  await waiting
  await $.session.append(callRow('a'))
  await $.session.append(resultRow('a'))
  release()
  await ended

  expect(await rowText($, 'a')).toContain('Called 1 time Read')
})

test('a run is stored before the call that points at it, and rows never read the index', async ($, on) => {
  const sets: string[] = []
  const gets: string[] = []

  on('state.set', (_$, e, next) => {
    sets.push((e as { key: string }).key)

    return next(e)
  })
  on('state.get', (_$, e, next) => {
    gets.push((e as { key: string }).key)

    return next(e)
  })
  foldWorld(on)
  await $.session.append(callRow('a'))

  expect(sets.indexOf('foldRun')).toBeGreaterThan(-1)
  expect(sets.indexOf('foldCall')).toBeGreaterThan(sets.indexOf('foldRun'))

  gets.length = 0
  await rowText($, 'a')
  await rowText($, 'a', 'ToolResult')

  expect(gets).toContain('foldCall')
  expect(gets).not.toContain('foldIndex')
})

test('a write that fails does not stop the rows after it', async ($, on) => {
  let isDown = true

  on('state.set', (_$, e, next) => {
    if (isDown && (e as { key: string }).key === 'foldRun') {
      isDown = false

      return { deny: 'state is down' } as never
    }

    return next(e)
  })
  foldWorld(on)
  await $.session.append(callRow('a'))
  await $.session.append(callRow('b'))

  expect(await rowText($, 'b')).toContain('Calling 1 time Read')
})

test('the lines an Edit changed reach the header', async ($, on) => {
  foldWorld(on)
  on('tool.call', () => ({ result: { structuredPatch: [{ lines: ['-a', '+b', '+c'] }] } }) as never)
  await $.session.append(callRow('a'))
  await $.tool.call({ tool: 'Edit', tool_use_id: 'a', file_path: 'C:/probe/a.txt', old_string: 'a', new_string: 'b' } as never)

  expect(await rowText($, 'a')).toContain(' +2 -1')
})

test('a folded call hides its result row, and a call still streaming hides its own row', async ($, on) => {
  foldWorld(on)
  await $.session.append(callRow('a'))

  expect(await rowText($, 'a', 'ToolResult')).toBe('')
  expect(await rowText($, 'other', 'ToolResult')).toBe('engine row')
  expect(await rowText($, 'other', 'ToolUse', {})).toBe('')
})
