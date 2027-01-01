import { expect, test } from 'claude-code/testing'

import type { Run } from '../types'
import {
  applyRow,
  changeOf,
  closeOpenRun,
  diffCounts,
  EMPTY_INDEX,
  failedSeparator,
  hasChanges,
  hasMoreNames,
  headerText,
  isTrackedRow,
  isPendingRun,
  isStreamingRow,
  labelOf,
  namesOf,
  replayRuns,
  timingOf,
  openState,
  untimedOf,
  viewOf as viewOfRun,
  type AppendedRow,
  type FoldState,
  type Header,
  type ReplayMessage,
  type RowProps,
  type RowView,
} from './runs'

const response = (...blocks: unknown[]): AppendedRow => ({ door: 'response', content: blocks })
const use = (id: string, name = 'Read') => ({ type: 'tool_use', id, name })
const text = (value: string) => ({ type: 'text', text: value })

const EMPTY = openState(EMPTY_INDEX, undefined)

const runsOf = (state: FoldState): Run[] => state.index.runIds.flatMap(id => state.runs[id] ?? [])

const idsOf = (state: FoldState): string[][] => runsOf(state).map(run => run.calls.map(call => call.id))

const viewOf = (state: FoldState, id: string): RowView =>
  viewOfRun(runsOf(state).find(run => run.calls.some(call => call.id === id)), state.calls, id)

const record = (state: FoldState, id: string, patch: FoldState['calls'][string]): FoldState => ({
  ...state,
  calls: { ...state.calls, [id]: { ...state.calls[id], ...patch } },
})

const recordTime = (state: FoldState, { id, ...span }: { id: string; start: number; end: number }): FoldState =>
  record(state, id, span)

const recordChange = (state: FoldState, { id, ...change }: { id: string; added: number; removed: number }): FoldState =>
  record(state, id, change)

const hasPending = (state: FoldState): boolean => runsOf(state).some(run => isPendingRun(run, state.calls))

const flagged = (state: FoldState, key: 'isDone' | 'isFailed'): string[] =>
  Object.keys(state.calls).filter(id => state.calls[id]?.[key] === true)

const feed = (rows: AppendedRow[], from: FoldState = EMPTY, unfolded?: readonly string[]): FoldState =>
  rows.reduce((state, row) => applyRow(state, row, unfolded), from)

test('tool calls without a message between them join one run', () => {
  const state = feed([response(use('a')), response(use('b', 'Edit')), response(use('c'))])

  expect(runsOf(state)).toHaveLength(1)
  expect(runsOf(state)[0]?.calls.map(call => call.id)).toEqual(['a', 'b', 'c'])
})

test('AskUserQuestion joins no run and closes the open one', () => {
  const state = feed([response(use('a'), use('q', 'AskUserQuestion'), use('b'))])

  expect(idsOf(state)).toEqual([['a'], ['b']])
  expect(viewOf(state, 'q')).toEqual({ header: null, showRow: true })
})

test('Skill joins no run and closes the open one', () => {
  const state = feed([response(use('a'), use('s', 'Skill'), use('b'))])

  expect(idsOf(state)).toEqual([['a'], ['b']])
  expect(viewOf(state, 's')).toEqual({ header: null, showRow: true })
})

test('Agent joins no run and closes the open one', () => {
  const state = feed([response(use('a'), use('g', 'Agent'), use('b'))])

  expect(idsOf(state)).toEqual([['a'], ['b']])
  expect(viewOf(state, 'g')).toEqual({ header: null, showRow: true })
})

test('AskUserQuestion alone leaves the runs untouched', () => {
  const state = feed([response(use('q', 'AskUserQuestion'))])

  expect(state).toBe(EMPTY)
})

test('a text message closes the run and the next call starts another', () => {
  const state = feed([
    response(use('a'), use('b')),
    response(text('done reading')),
    response(use('c'), use('d')),
  ])

  expect(idsOf(state)).toEqual([['a', 'b'], ['c', 'd']])
})

test('text before the calls of one response starts the run those calls join', () => {
  const state = feed([response(use('a')), response(text('now editing'), use('b'), use('c'))])

  expect(idsOf(state)).toEqual([['a'], ['b', 'c']])
})

test('blank text and thinking do not close a run', () => {
  const state = feed([
    response(use('a')),
    response(text('  \n')),
    response({ type: 'thinking' }),
    response(use('b')),
  ])

  expect(runsOf(state)).toHaveLength(1)
})

test('a new prompt closes the open run', () => {
  const state = feed([response(use('a')), { door: 'prompt', content: [text('next')] }, response(use('b'))])

  expect(runsOf(state)).toHaveLength(2)
})

test('rows from a subagent never touch the runs', () => {
  const state = feed([{ ...response(use('a')), agentId: 'sub1' }])

  expect(state).toBe(EMPTY)
})

test('an unrelated row returns the same state object', () => {
  const state = feed([response(use('a'))])

  expect(applyRow(state, { door: 'note', content: [text('x')] })).toBe(state)
  expect(applyRow(state, { door: 'tool-result', content: [text('no result block')] })).toBe(state)
})

test('an errored result is remembered as failed', () => {
  const state = applyRow(feed([response(use('a'), use('b'))]), {
    door: 'tool-result',
    content: [{ type: 'tool_result', tool_use_id: 'b', is_error: true }],
  })

  expect(flagged(state, 'isFailed')).toEqual(['b'])
})

test('a run of two or more calls folds into one header on its first call', () => {
  const state = feed([response(use('a'), use('b', 'Edit'), use('c'))])

  expect(viewOf(state, 'a').header?.count).toBe(3)
  expect(viewOf(state, 'a').showRow).toBe(false)
  expect(viewOf(state, 'b')).toEqual({ header: null, showRow: false })
  expect(viewOf(state, 'c')).toEqual({ header: null, showRow: false })
})

test('a lone call folds into a header of its own', () => {
  const state = feed([response(use('a', 'Edit'))])
  const view = viewOf(state, 'a')

  expect(view.showRow).toBe(false)
  expect(view.header && headerText(view.header)).toBe('Calling 1 time Edit')
})

test('a lone failed call folds into a header that counts the failure', () => {
  const state = applyRow(feed([response(use('a'))]), {
    door: 'tool-result',
    content: [{ type: 'tool_result', tool_use_id: 'a', is_error: true }],
  })
  const view = viewOf(state, 'a')

  expect(view.showRow).toBe(false)
  expect(view.header).toMatchObject({ count: 1, failed: 1 })
})

const rowOf = (id: string, over: Partial<RowProps> = {}): RowProps => ({
  tool: 'Read',
  tool_use_id: id,
  output: undefined,
  isErrored: false,
  isInterrupted: false,
  ...over,
})

test('a row drawn before its response is stored is hidden', () => {
  expect(isStreamingRow(rowOf('a'))).toBe(true)
})

test('a row with a result, an error or an interrupt is not hidden', () => {
  expect(isStreamingRow(rowOf('a', { output: {} }))).toBe(false)
  expect(isStreamingRow(rowOf('a', { isErrored: true }))).toBe(false)
  expect(isStreamingRow(rowOf('a', { isInterrupted: true }))).toBe(false)
})

test('AskUserQuestion, Skill and Agent rows are never hidden', () => {
  expect(isStreamingRow(rowOf('q', { tool: 'AskUserQuestion' }))).toBe(false)
  expect(isStreamingRow(rowOf('s', { tool: 'Skill' }))).toBe(false)
  expect(isStreamingRow(rowOf('g', { tool: 'Agent' }))).toBe(false)
})

test('the unfolded list decides which tools close a run, and the default is AskUserQuestion, Skill and Agent', () => {
  const rows = [response(use('a'), use('g', 'Agent'), use('c'))]

  expect(idsOf(feed(rows))).toEqual([['a'], ['c']])
  expect(idsOf(feed(rows, EMPTY, []))).toEqual([['a', 'g', 'c']])
  expect(idsOf(feed([response(use('a', 'Read'), use('b', 'Edit'))], EMPTY, ['Read']))).toEqual([['b']])
  expect(idsOf(feed([response(use('a', 'Bash'), use('b', 'Edit'))], EMPTY, ['Bash']))).toEqual([['b']])
})

test('the unfolded list also decides which rows are never hidden while streaming', () => {
  expect(isStreamingRow(rowOf('g', { tool: 'Agent' }), [])).toBe(true)
  expect(isStreamingRow(rowOf('r', { tool: 'Read' }), ['Read'])).toBe(false)
  expect(isStreamingRow(rowOf('r', { tool: 'Read' }))).toBe(true)
})

test('a call that is in no run stays an ordinary row', () => {
  expect(viewOf(EMPTY, 'x')).toEqual({ header: null, showRow: true })
})

test('a failed call folds into the group and is counted in the header', () => {
  const state = applyRow(feed([response(use('a'), use('b'), use('c'))]), {
    door: 'tool-result',
    content: [{ type: 'tool_result', tool_use_id: 'b', is_error: true }],
  })

  expect(viewOf(state, 'a').header).toMatchObject({ count: 3, failed: 1 })
  expect(viewOf(state, 'a').showRow).toBe(false)
  expect(viewOf(state, 'b')).toEqual({ header: null, showRow: false })
  expect(viewOf(state, 'c')).toEqual({ header: null, showRow: false })
})

test('the header stays on the first call when that call failed', () => {
  const state = applyRow(feed([response(use('a'), use('b'))]), {
    door: 'tool-result',
    content: [{ type: 'tool_result', tool_use_id: 'a', is_error: true }],
  })

  expect(viewOf(state, 'a').header).toMatchObject({ count: 2, failed: 1 })
  expect(viewOf(state, 'a').showRow).toBe(false)
  expect(viewOf(state, 'b').header).toBe(null)
})

test('a header without failures counts none', () => {
  expect(viewOf(feed([response(use('a'), use('b'))]), 'a').header?.failed).toBe(0)
})

test('the header names the run it stands for', () => {
  const state = feed([response(use('a'), use('b'), use('c'))])
  const view = viewOf(state, 'a')

  expect(view.header?.run.id).toBe('a')
  expect(view.showRow).toBe(false)
  expect(viewOf(state, 'c')).toEqual({ header: null, showRow: false })
})

test('keeps every run, however many there are', () => {
  const rows = Array.from({ length: 70 }, (_, index) => [
    response(use(`c${index}a`), use(`c${index}b`)),
    response(text('message')),
  ]).flat()

  expect(runsOf(feed(rows))).toHaveLength(70)
})

test('names a tool by the last part of its MCP name', () => {
  expect(labelOf('mcp__serena__replace_content')).toBe('replace_content')
  expect(labelOf('Edit')).toBe('Edit')
})

test('a main turn ending closes the open run', () => {
  const state = feed([response(use('b'))], closeOpenRun(feed([response(use('a'))])))

  expect(idsOf(state)).toEqual([['a'], ['b']])
})

test('keeps the most used tools, cuts the list and sorts the names', () => {
  const calls = ['Read', 'Read', 'Edit', 'Bash', 'Grep', 'Glob', 'Write'].map((name, index) => ({
    id: String(index),
    name,
  }))

  expect(namesOf(calls)).toBe('Bash, Edit, Grep, Read …')
})

test('the header knows when the name list is already cut, so the changes need no ellipsis of their own', () => {
  const callsOf = (names: string[]) => names.map((name, index) => ({ id: String(index), name }))
  const many = callsOf(['Read', 'Read', 'Edit', 'Bash', 'Grep', 'Glob', 'Write'])
  const few = callsOf(['Read', 'Read', 'Edit', 'Bash'])
  const four = callsOf(['Read', 'Edit', 'Bash', 'Grep'])

  expect(hasMoreNames(many)).toBe(true)
  expect(hasMoreNames(few)).toBe(false)
  expect(hasMoreNames(four)).toBe(false)
  expect(hasMoreNames([])).toBe(false)
  expect(namesOf(many).endsWith('…')).toBe(hasMoreNames(many))
  expect(namesOf(few).endsWith('…')).toBe(hasMoreNames(few))
  expect(namesOf(four).endsWith('…')).toBe(hasMoreNames(four))
})

test('sorts capitalised names first, then lowercase names, each a to z', () => {
  const calls = ['replace_content', 'Read', 'mcp__serena__find_symbol', 'Edit'].map((name, index) => ({
    id: String(index),
    name,
  }))

  expect(namesOf(calls)).toBe('Edit, Read, find_symbol, replace_content')
})

const headerOf = (names: string[], over: Partial<Header> = {}): Header => ({
  run: { id: 'a', calls: [], isClosed: true },
  count: 7,
  isPending: false,
  calls: names.map((name, index) => ({ id: String(index), name })),
  failed: 0,
  added: 0,
  removed: 0,
  ms: null,
  thought: null,
  ...over,
})

const MANY = ['Bash', 'Bash', 'Edit', 'Grep', 'Read', 'Glob', 'Write']

test('a cut name list ends with an ellipsis only when nothing follows it', () => {
  expect(headerText(headerOf(MANY))).toBe('Called 7 times Bash, Edit, Grep, Read …')
  expect(headerText(headerOf(MANY, { failed: 2 }))).toBe('Called 7 times Bash, Edit, Grep, Read')
  expect(headerText(headerOf(MANY, { added: 13, removed: 5 }))).toBe('Called 7 times Bash, Edit, Grep, Read')
  expect(headerText(headerOf(MANY, { failed: 2, added: 13 }))).toBe('Called 7 times Bash, Edit, Grep, Read')
  expect(headerText(headerOf(MANY, { removed: 5 }))).toBe('Called 7 times Bash, Edit, Grep, Read')
})

test('a name list that is not cut never gets a trailing comma', () => {
  expect(headerText(headerOf(['Edit', 'Read', 'replace_content']))).toBe('Called 7 times Edit, Read, replace_content')
  expect(headerText(headerOf(['Edit', 'Read', 'replace_content'], { failed: 2, added: 13, removed: 5 }))).toBe(
    'Called 7 times Edit, Read, replace_content',
  )
  expect(headerText(headerOf(['Bash', 'Edit', 'Grep', 'Read'], { added: 1 }))).toBe('Called 7 times Bash, Edit, Grep, Read')
})

test('failed is always set off from the names by a comma', () => {
  const lineOf = (header: Header): string =>
    `${headerText(header)}${failedSeparator(header)}${header.failed > 0 ? ` ${header.failed} failed` : ''}`

  expect(failedSeparator(headerOf(['Edit', 'Read']))).toBe('')
  expect(failedSeparator(headerOf(['Edit', 'Read'], { added: 3 }))).toBe('')
  expect(failedSeparator(headerOf(MANY, { failed: 2 }))).toBe(',')
  expect(lineOf(headerOf(['Edit', 'Read', 'replace_content'], { failed: 2 }))).toBe('Called 7 times Edit, Read, replace_content, 2 failed')
  expect(lineOf(headerOf(['Bash', 'Edit', 'Grep', 'Read'], { failed: 1 }))).toBe('Called 7 times Bash, Edit, Grep, Read, 1 failed')
  expect(lineOf(headerOf(MANY, { failed: 2 }))).toBe('Called 7 times Bash, Edit, Grep, Read, 2 failed')
  expect(lineOf(headerOf(MANY, { failed: 2, added: 13 }))).toBe('Called 7 times Bash, Edit, Grep, Read, 2 failed')
  expect(lineOf(headerOf(['Edit'], { failed: 1, isPending: true }))).toBe('Calling 7 times Edit, 1 failed')
  expect(lineOf(headerOf(MANY))).toBe('Called 7 times Bash, Edit, Grep, Read …')
})

test('no comma ever sits in front of the ellipsis', () => {
  const lineOf = (header: Header): string =>
    `${headerText(header)}${failedSeparator(header)}${header.failed > 0 ? ` ${header.failed} failed` : ''}${hasChanges(header) ? ' …' : ''}`

  for (const names of [MANY, ['Edit', 'Read']]) {
    for (const failed of [0, 2]) {
      for (const added of [0, 13]) {
        expect(lineOf(headerOf(names, { failed, added }))).not.toMatch(/,\s*…/)
      }
    }
  }

  expect(lineOf(headerOf(MANY, { added: 13 }))).toBe('Called 7 times Bash, Edit, Grep, Read …')
  expect(lineOf(headerOf(MANY, { failed: 2, added: 13 }))).toBe('Called 7 times Bash, Edit, Grep, Read, 2 failed …')
})

test('the header has changes when lines were added or removed', () => {
  expect(hasChanges(headerOf(['Edit']))).toBe(false)
  expect(hasChanges(headerOf(['Edit'], { added: 1 }))).toBe(true)
  expect(hasChanges(headerOf(['Edit'], { removed: 1 }))).toBe(true)
  expect(hasChanges(headerOf(['Edit'], { failed: 3 }))).toBe(false)
})

test('a trailing comma after the last tool name is dropped', () => {
  const named = (...names: string[]) => names.map((name, index) => ({ id: String(index), name }))

  expect(namesOf(named('Read', 'zed,'))).toBe('Read, zed')
  expect(namesOf(named('Read', 'zed', ' '))).toBe('Read, zed')
  expect(namesOf(named('Read', ''))).toBe('Read')
})

const resultFor = (...ids: string[]): AppendedRow => ({
  door: 'tool-result',
  content: ids.map(id => ({ type: 'tool_result', tool_use_id: id })),
})

test('says Calling while a call has no result and Called once every call has one and the run is closed', () => {
  const calls = feed([response(use('a', 'Read'), use('b', 'Edit'), use('c', 'Read'))])
  const textOf = (state: FoldState) => {
    const header = viewOf(state, 'a').header

    return header && headerText(header)
  }

  expect(textOf(calls)).toBe('Calling 3 times Edit, Read')
  expect(textOf(feed([resultFor('a', 'b', 'c')], calls))).toBe('Calling 3 times Edit, Read')
  expect(textOf(closeOpenRun(feed([resultFor('a', 'b')], calls)))).toBe('Calling 3 times Edit, Read')
  expect(textOf(closeOpenRun(feed([resultFor('a', 'b', 'c')], calls)))).toBe('Called 3 times Edit, Read')
})

test('a text message closes the run so a finished run reads Called', () => {
  const state = feed([
    response(use('a', 'Read'), use('b', 'Read')),
    resultFor('a', 'b'),
    response(text('summary')),
  ])
  const header = viewOf(state, 'a').header

  expect(header && headerText(header)).toBe('Called 2 times Read')
})

test('the header shows the call time right after the count and omits it when there is none', () => {
  expect(headerText(headerOf(['Edit', 'Read'], { count: 3, ms: 3400 }))).toBe('Called 3 times in 3.4s Edit, Read')
  expect(headerText(headerOf(['Edit'], { count: 1, ms: 840 }))).toBe('Called 1 time in 840ms Edit')
  expect(headerText(headerOf(['Edit'], { count: 2, ms: 0 }))).toBe('Called 2 times in 0ms Edit')
  expect(headerText(headerOf(['Edit'], { count: 3, ms: null }))).toBe('Called 3 times Edit')
  expect(headerText(headerOf(['Edit'], { count: 3, ms: 2000, isPending: true }))).toBe('Calling 3 times in 2.0s Edit')
  expect(headerText(headerOf(MANY, { ms: 1200, failed: 2 }))).toBe('Called 7 times in 1.2s Bash, Edit, Grep, Read')
})

test('the header shows the thinking time after the call time and omits it when there is none', () => {
  expect(headerText(headerOf(MANY, { ms: 12400, thought: 5100 }))).toBe(
    'Called 7 times in 12.4s, thought 5.1s Bash, Edit, Grep, Read …',
  )
  expect(headerText(headerOf(['Edit'], { count: 3, thought: 5100 }))).toBe('Called 3 times, thought 5.1s Edit')
  expect(headerText(headerOf(['Edit'], { count: 1, ms: 840 }))).toBe('Called 1 time in 840ms Edit')
})

const closedRun = (...ids: string[]): FoldState =>
  feed([response(...ids.map(id => use(id))), resultFor(...ids), response(text('done'))])

test('the header time runs from the first call start to the last call end', () => {
  const state = recordTime(
    recordTime(closedRun('a', 'b'), { id: 'a', start: 1000, end: 2000 }),
    { id: 'b', start: 1500, end: 3400 },
  )

  expect(viewOf(state, 'a').header?.ms).toBe(2400)
})

const thoughtOf = (state: FoldState, thoughts: Record<string, number>): number | null | undefined =>
  viewOf(
    Object.entries(thoughts).reduce((held, [id, thought]) => record(held, id, { thought }), state),
    'a',
  ).header?.thought

test('the header adds up the thinking time of its calls, failed ones too', () => {
  expect(thoughtOf(closedRun('a', 'b'), { a: 2000, b: 3100 })).toBe(5100)
  expect(thoughtOf(closedRun('a', 'b'), { b: 3100 })).toBe(3100)
  expect(thoughtOf(record(closedRun('a', 'b'), 'b', { isFailed: true }), { a: 2000, b: 3100 })).toBe(5100)
})

test('the header has no thinking time when none was measured or while a call is pending', () => {
  expect(thoughtOf(closedRun('a', 'b'), {})).toBeNull()
  expect(thoughtOf(feed([response(use('a'), use('b')), resultFor('a')]), { a: 2000, b: 3100 })).toBeNull()
})

test('calls that ran at the same time count once, and a gap between calls counts', () => {
  const parallel = recordTime(
    recordTime(closedRun('a', 'b'), { id: 'a', start: 1000, end: 2250 }),
    { id: 'b', start: 1000, end: 2250 },
  )
  const gap = recordTime(
    recordTime(closedRun('a', 'b'), { id: 'a', start: 1000, end: 2000 }),
    { id: 'b', start: 5000, end: 6000 },
  )

  expect(viewOf(parallel, 'a').header?.ms).toBe(1250)
  expect(viewOf(gap, 'a').header?.ms).toBe(5000)
})

test('the header has no time while a call is still pending or when one call has no recorded time', () => {
  const open = feed([response(use('a'), use('b')), resultFor('a')])
  const timed = (state: FoldState) =>
    recordTime(recordTime(state, { id: 'a', start: 0, end: 1 }), { id: 'b', start: 0, end: 1 })

  expect(viewOf(timed(open), 'a').header?.ms).toBeNull()
  expect(viewOf(recordTime(closedRun('a', 'b'), { id: 'a', start: 0, end: 1000 }), 'a').header?.ms).toBeNull()
  expect(viewOf(closedRun('a', 'b'), 'a').header?.ms).toBeNull()
})

test('a failed call counts in the time, and the later record of one call wins', () => {
  const failed = applyRow(closedRun('a', 'b'), { door: 'tool-result', content: [{ type: 'tool_result', tool_use_id: 'b', is_error: true }] })
  const timed = recordTime(
    recordTime(recordTime(failed, { id: 'a', start: 1000, end: 1100 }), { id: 'b', start: 1100, end: 1300 }),
    { id: 'b', start: 1100, end: 1600 },
  )

  expect(viewOf(timed, 'a').header?.failed).toBe(1)
  expect(viewOf(timed, 'a').header?.ms).toBe(600)
})

test('the first of 450 timed calls keeps its time', () => {
  const ids = Array.from({ length: 450 }, (_, index) => `t${index}`)
  const state = ids.reduce(
    (sum, id, index) => recordTime(feed([response(use(id)), resultFor(id), response(text('done'))], sum), { id, start: index, end: index + 1 }),
    EMPTY,
  )

  expect(viewOf(state, 't0').header).toMatchObject({ isPending: false, ms: 1 })
  expect(viewOf(state, 't449').header).toMatchObject({ isPending: false, ms: 1 })
})

test('a tool event gives a time only for the main thread and only when the engine reports a duration', () => {
  expect(timingOf({ tool_use_id: 'a', duration_ms: 1200 }, 5000)).toEqual({ start: 3800, end: 5000 })
  expect(timingOf({ tool_use_id: 'a', duration_ms: 0 }, 5000)).toEqual({ start: 5000, end: 5000 })
  expect(timingOf({ tool_use_id: 'a', duration_ms: 1200, agent_id: 'sub-1' }, 5000)).toBeNull()
  expect(timingOf({ tool_use_id: 'a' }, 5000)).toBeNull()
  expect(timingOf({ tool_use_id: '', duration_ms: 5 }, 5000)).toBeNull()
  expect(timingOf({ tool_use_id: 'a', duration_ms: -1 }, 5000)).toBeNull()
  expect(timingOf({ tool_use_id: 'a', duration_ms: Number.NaN }, 5000)).toBeNull()
  expect(timingOf({ tool_use_id: 'a', duration_ms: 5 }, Number.NaN)).toBeNull()
})

test('the post tool events reach the time hooks and are passed on without a change', async ($, on) => {
  on('classic.PostToolUse', () => ({}) as never)
  on('classic.PostToolUseFailure', () => ({}) as never)
  const done = await $.classic.PostToolUse({ tool_name: 'Read', tool_input: {}, tool_response: {}, tool_use_id: 'a', duration_ms: 5 })
  const failed = await $.classic.PostToolUseFailure({ tool_name: 'Read', tool_input: {}, tool_use_id: 'b', error: 'x', duration_ms: 7 })
  const sub = await $.classic.PostToolUse({ tool_name: 'Read', tool_input: {}, tool_response: {}, tool_use_id: 'c', agent_id: 'sub-1' })

  expect(done).toEqual({})
  expect(failed).toEqual({})
  expect(sub).toEqual({})
})

test('counts only the lines that differ between two texts', () => {
  expect(diffCounts('a\nb\nc', 'a\nB\nd\nc')).toEqual({ added: 2, removed: 1 })
  expect(diffCounts('x', 'x')).toEqual({ added: 0, removed: 0 })
  expect(diffCounts('', 'a\nb')).toEqual({ added: 2, removed: 0 })
  expect(diffCounts('a\nb', '')).toEqual({ added: 0, removed: 2 })
})

test('reads Edit and Write changes from the tool result', () => {
  const patch = [{ lines: [' keep', '-old', '+new a', '+new b'] }]

  expect(changeOf('Edit', {}, { structuredPatch: patch })).toEqual({ added: 2, removed: 1 })
  expect(changeOf('Write', {}, { type: 'create', content: 'a\nb\nc', structuredPatch: [] })).toEqual({
    added: 3,
    removed: 0,
  })
})

test('reads serena edit changes from the call arguments', () => {
  expect(changeOf('mcp__serena__replace_content', { needle: 'a\nb', repl: 'a\nB\nc' }, 'OK')).toEqual({
    added: 2,
    removed: 1,
  })
  expect(changeOf('mcp__serena__insert_after_symbol', { body: 'x\ny\nz\n' }, 'OK')).toEqual({
    added: 3,
    removed: 0,
  })
  expect(changeOf('mcp__serena__find_symbol', {}, 'OK')).toBe(null)
  expect(changeOf('Read', {}, {})).toBe(null)
})

test('sums the changes of the folded calls into the header', () => {
  const calls = feed([response(use('a', 'Edit'), use('b', 'Edit'), use('c', 'Read'))])
  const state = recordChange(recordChange(calls, { id: 'a', added: 3, removed: 1 }), {
    id: 'b',
    added: 2,
    removed: 4,
  })

  expect(viewOf(state, 'a').header).toMatchObject({ added: 5, removed: 5 })
})

test('a failed call does not add to the header totals', () => {
  const calls = feed([response(use('a', 'Edit'), use('b', 'Edit'), use('c', 'Read'))])
  const state = applyRow(recordChange(recordChange(calls, { id: 'a', added: 3, removed: 1 }), { id: 'b', added: 2, removed: 4 }), {
    door: 'tool-result',
    content: [{ type: 'tool_result', tool_use_id: 'a', is_error: true }],
  })

  expect(viewOf(state, 'a').header).toMatchObject({ added: 2, removed: 4, failed: 1 })
})

test('a failed result also counts as done', () => {
  const state = applyRow(feed([response(use('a'), use('b'), use('c'))]), {
    door: 'tool-result',
    content: [
      { type: 'tool_result', tool_use_id: 'a', is_error: true },
      { type: 'tool_result', tool_use_id: 'b' },
      { type: 'tool_result', tool_use_id: 'c' },
    ],
  })

  expect(flagged(state, 'isDone')).toEqual(['a', 'b', 'c'])
  expect(flagged(state, 'isFailed')).toEqual(['a'])
})

const untimedIn = (state: FoldState) => untimedOf(runsOf(state), state.calls)

const untimedRun = (): FoldState => {
  const calls = feed([
    response(use('a', 'Read'), use('b', 'Edit'), use('c', 'Edit'), use('e', 'Grep'), use('d', 'Read')),
  ])
  const done = applyRow(calls, {
    door: 'tool-result',
    content: [
      { type: 'tool_result', tool_use_id: 'a' },
      { type: 'tool_result', tool_use_id: 'b' },
      { type: 'tool_result', tool_use_id: 'c', is_error: true },
      { type: 'tool_result', tool_use_id: 'e' },
    ],
  })

  return recordTime(recordTime(done, { id: 'a', start: 0, end: 10 }), { id: 'b', start: 10, end: 20 })
}

test('lists the finished calls without a time, split into failed and others, with a tally per tool', () => {
  expect(untimedIn(untimedRun())).toEqual({
    failed: ['Edit'],
    others: ['Grep'],
    perTool: [
      ['Edit', { untimed: 1, total: 2 }],
      ['Grep', { untimed: 1, total: 1 }],
      ['Read', { untimed: 0, total: 1 }],
    ],
  })
})

test('a state with no finished call has nothing without a time', () => {
  expect(untimedIn(EMPTY)).toEqual({ failed: [], others: [], perTool: [] })
  expect(untimedIn(feed([response(use('a'))]))).toEqual({ failed: [], others: [], perTool: [] })
})

test('only a main-loop prompt, response or tool result row can change the runs', () => {
  const tracked = ['prompt', 'response', 'tool-result']
  const others = ['command', 'tool-message', 'delivery', 'attachment', 'hook-context', 'note', 'compaction', 'notice']
  const state = feed([response(use('a'))])

  for (const door of tracked) {
    expect(isTrackedRow({ door, content: [] })).toBe(true)
    expect(isTrackedRow({ door, agentId: 'sub-1', content: [] })).toBe(false)
  }

  for (const door of others) {
    expect(isTrackedRow({ door, content: [] })).toBe(false)
    expect(applyRow(state, { door, content: [{ type: 'tool_result', tool_use_id: 'a' }, { type: 'text', text: 'x' }] })).toBe(state)
  }
})

const failedRun = (failedIds: string[], ...ids: string[]): FoldState =>
  applyRow(closedRun(...ids), {
    door: 'tool-result',
    content: failedIds.map(id => ({ type: 'tool_result', tool_use_id: id, is_error: true })),
  })

test('a failed call without a time leaves the header time to the calls that have one', () => {
  const state = recordTime(failedRun(['b'], 'a', 'b'), { id: 'a', start: 1000, end: 2000 })

  expect(viewOf(state, 'a').header?.ms).toBe(1000)
  expect(viewOf(state, 'a').header?.failed).toBe(1)
})

test('a succeeded call without a time still hides the header time next to a failed one', () => {
  const state = recordTime(failedRun(['c'], 'a', 'b', 'c'), { id: 'a', start: 1000, end: 2000 })

  expect(viewOf(state, 'a').header?.ms).toBeNull()
})

test('the header has no time when no call has one, even if every call failed', () => {
  expect(viewOf(failedRun(['a', 'b'], 'a', 'b'), 'a').header?.ms).toBeNull()
  expect(viewOf(failedRun(['a'], 'a'), 'a').header?.ms).toBeNull()
})

const said = (value: string): ReplayMessage => ({ role: 'assistant', text: value, toolUses: [] })
const asked = (value = 'prompt'): ReplayMessage => ({ role: 'user', text: value, toolUses: [] })
const called = (id: string, tool = 'Read', extra: { input?: Record<string, unknown>; result?: unknown } = {}): ReplayMessage => ({
  role: 'assistant',
  text: '',
  toolUses: [{ tool_use_id: id, tool, input: extra.input ?? {}, ...(extra.result === undefined ? {} : { result: extra.result }) }],
})
const answered = (id: string, isError = false): ReplayMessage => ({
  role: 'user',
  text: '',
  toolUses: [],
  toolResults: [{ tool_use_id: id, isError }],
})

test('a replay joins the calls of a resumed turn into one closed run, as the live rows did', () => {
  const state = replayRuns([
    asked(),
    said(''),
    called('a'),
    called('b'),
    answered('a'),
    answered('b', true),
    called('c', 'Glob'),
    answered('c'),
    said('answer'),
  ])

  expect(runsOf(state)).toHaveLength(1)
  expect(runsOf(state)[0]?.calls.map(call => call.id)).toEqual(['a', 'b', 'c'])
  expect(runsOf(state)[0]?.isClosed).toBe(true)
  expect(flagged(state, 'isFailed')).toEqual(['b'])
  expect(hasPending(state)).toBe(false)
  expect(viewOf(state, 'a').header).toMatchObject({ count: 3, failed: 1, isPending: false, ms: null })
  expect(viewOf(state, 'b')).toEqual({ header: null, showRow: false })
})

test('a replay starts a new run at each prompt and at each text the model wrote', () => {
  const state = replayRuns([
    asked(),
    called('a'),
    answered('a'),
    asked(),
    called('b', 'Bash'),
    answered('b'),
    said('between'),
    called('c'),
    answered('c'),
  ])

  expect(idsOf(state)).toEqual([['a'], ['b'], ['c']])
  expect(runsOf(state).every(run => run.isClosed)).toBe(true)
})

test('a replay keeps a run open across rows that hold no text, such as thinking', () => {
  const state = replayRuns([asked(), called('a'), answered('a'), said(''), said('   '), called('b'), answered('b')])

  expect(idsOf(state)).toEqual([['a', 'b']])
})

test('a replay leaves a tool in the unfolded list out of the runs and ends the run before it', () => {
  const state = replayRuns(
    [asked(), called('a'), answered('a'), called('s', 'Skill'), answered('s'), called('b'), answered('b')],
    ['Skill'],
  )

  expect(idsOf(state)).toEqual([['a'], ['b']])
  expect(viewOf(state, 's')).toEqual({ header: null, showRow: true })
})

test('a replayed call with no result is not pending, so the header does not blink', () => {
  const state = replayRuns([asked(), called('a'), answered('a'), called('b')])

  expect(hasPending(state)).toBe(false)
  expect(viewOf(state, 'a').header?.isPending).toBe(false)
  expect(viewOf(state, 'a').header?.count).toBe(2)
})

test('a replay counts the lines of the Edit and Write calls that succeeded', () => {
  const write = { type: 'create', content: 'a\nb\nc\n', structuredPatch: [] }
  const edit = { structuredPatch: [{ oldStart: 2, oldLines: 1, newStart: 2, newLines: 1, lines: ['-b', '+x'] }] }
  const state = replayRuns([
    asked(),
    called('w', 'Write', { input: { file_path: 'w.txt' }, result: write }),
    answered('w'),
    called('e', 'Edit', { input: { file_path: 'w.txt' }, result: edit }),
    answered('e'),
    called('f', 'Edit', { input: { file_path: 'w.txt' }, result: 'String to replace not found' }),
    answered('f', true),
  ])

  expect(viewOf(state, 'w').header).toMatchObject({ count: 3, failed: 1, added: 4, removed: 1 })
})

test('a replay counts a Serena replace_content call from its arguments', () => {
  const state = replayRuns([
    asked(),
    called('r', 'mcp__serena__replace_content', { input: { needle: 'a\nb', repl: 'a\nc\nd' }, result: 'ok' }),
    answered('r'),
  ])

  expect(viewOf(state, 'r').header).toMatchObject({ added: 2, removed: 1 })
})

test('a replay marks a call outside the runs as in no run, so an older record cannot fold it', () => {
  const state = replayRuns([asked(), called('s', 'Skill'), answered('s')])

  expect(state.calls.s).toMatchObject({ runId: null, isDone: true })
})

test('a row adds only its own fields to the call records', () => {
  const open = openState({ runIds: ['a'], openId: 'a' }, { id: 'a', calls: [{ id: 'a', name: 'Read' }], isClosed: false })

  expect(applyRow(open, resultFor('a')).calls).toEqual({ a: { isDone: true } })
  expect(applyRow(open, response(use('b'))).calls).toEqual({ b: { runId: 'a' } })
})

test('an index that still names a closed run as open starts a new run', () => {
  const closed = { id: 'a', calls: [{ id: 'a', name: 'Read' }], isClosed: true }
  const state = applyRow(openState({ runIds: ['a'], openId: 'a' }, closed), response(use('b')))

  expect(idsOf(state)).toEqual([['a'], ['b']])
})

test('an index that names a missing open run starts a new run', () => {
  const state = applyRow(openState({ runIds: ['gone'], openId: 'gone' }, undefined), response(use('a')))

  expect(state.index).toEqual({ runIds: ['gone', 'a'], openId: 'a' })
})

test('a replay of no messages gives the empty state', () => {
  expect(replayRuns([])).toEqual(EMPTY)
})

test('a user row that has both a result and text is a result, not a prompt', () => {
  const both: ReplayMessage = { ...answered('a'), text: 'note' }
  const state = replayRuns([asked(), called('a'), both, called('b'), answered('b')])

  expect(idsOf(state)).toEqual([['a', 'b']])
})
