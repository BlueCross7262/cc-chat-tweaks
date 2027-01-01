import type { Call, CallRecord, FoldIndex, Run } from '../types'
import { countOutput, type EditOutput } from './edit-counts'
import { DEFAULT_UNFOLDED_TOOLS } from './settings'
import { formatMs } from './upgrade-logic'

export const FOLD_MIN_CALLS = 1

const TALLY_SHOWN = 4

export const EMPTY_INDEX: FoldIndex = { runIds: [], openId: null }

export const EMPTY_CALL: CallRecord = {
  runId: null,
  isDone: false,
  isFailed: false,
  added: null,
  removed: null,
  start: null,
  end: null,
  thought: null,
}

export type CallRecords = Record<string, Partial<CallRecord>>

export type FoldState = { index: FoldIndex; runs: Record<string, Run>; calls: CallRecords }

export const openState = (index: FoldIndex, open: Run | undefined): FoldState => ({
  index,
  runs: open === undefined ? {} : { [open.id]: open },
  calls: {},
})

const linesOf = (text: string): string[] =>
  text === '' ? [] : text.replace(/\n$/, '').split('\n')

export const diffCounts = (before: string, after: string): { added: number; removed: number } => {
  const old = linesOf(before)
  const next = linesOf(after)
  let head = 0

  while (head < old.length && head < next.length && old[head] === next[head]) {
    head += 1
  }

  let tail = 0

  while (
    tail < old.length - head &&
    tail < next.length - head &&
    old[old.length - 1 - tail] === next[next.length - 1 - tail]
  ) {
    tail += 1
  }

  return { added: next.length - head - tail, removed: old.length - head - tail }
}

const textArg = (args: Record<string, unknown>, key: string): string => {
  const value = args[key]

  return typeof value === 'string' ? value : ''
}

const SERENA_INSERTS = ['insert_after_symbol', 'insert_before_symbol', 'replace_symbol_body']

export const changeOf = (
  tool: string,
  args: Record<string, unknown>,
  result: unknown,
): { added: number; removed: number } | null => {
  if ((tool === 'Edit' || tool === 'Write') && typeof result === 'object' && result !== null) {
    return countOutput(result as EditOutput)
  }

  if (!tool.startsWith('mcp__serena__')) {
    return null
  }

  const name = tool.slice('mcp__serena__'.length)

  if (name === 'replace_content') {
    return diffCounts(textArg(args, 'needle'), textArg(args, 'repl'))
  }

  return SERENA_INSERTS.includes(name)
    ? { added: linesOf(textArg(args, 'body')).length, removed: 0 }
    : null
}

export const timingOf = (
  event: { tool_use_id: string; duration_ms?: number; agent_id?: string },
  end: number,
): { start: number; end: number } | null =>
  event.agent_id === undefined &&
  event.tool_use_id !== '' &&
  Number.isFinite(end) &&
  typeof event.duration_ms === 'number' &&
  Number.isFinite(event.duration_ms) &&
  event.duration_ms >= 0
    ? { start: end - event.duration_ms, end }
    : null

type Block = {
  type?: string
  text?: string
  id?: string
  name?: string
  tool_use_id?: string
  is_error?: boolean
}

export type AppendedRow = {
  door: string
  agentId?: string
  content: unknown
}

export type Header = {
  run: Run
  count: number
  isPending: boolean
  calls: Call[]
  failed: number
  added: number
  removed: number
  ms: number | null
  thought: number | null
}

export type RowView = {
  header: Header | null
  showRow: boolean
}

const blocksOf = (content: unknown): Block[] =>
  Array.isArray(content)
    ? content.filter((block): block is Block => typeof block === 'object' && block !== null)
    : []

const openRunOf = ({ index, runs }: FoldState): Run | undefined => {
  const run = index.openId === null ? undefined : runs[index.openId]

  return run?.isClosed === false ? run : undefined
}

export const closeOpenRun = (state: FoldState): FoldState => {
  const open = openRunOf(state)

  return open === undefined
    ? state
    : {
        ...state,
        index: { ...state.index, openId: null },
        runs: { ...state.runs, [open.id]: { ...open, isClosed: true } },
      }
}

const addCall = (state: FoldState, call: Call): FoldState => {
  const open = openRunOf(state)
  const run = open === undefined
    ? { id: call.id, calls: [call], isClosed: false }
    : { ...open, calls: [...open.calls, call] }

  return {
    index: open === undefined ? { runIds: [...state.index.runIds, run.id], openId: run.id } : state.index,
    runs: { ...state.runs, [run.id]: run },
    calls: { ...state.calls, [call.id]: { ...state.calls[call.id], runId: run.id } },
  }
}

const withResponse = (stored: FoldState, blocks: Block[], unfolded: readonly string[]): FoldState => {
  let state = stored

  for (const block of blocks) {
    if (block.type === 'tool_use' && unfolded.includes(block.name ?? '')) {
      state = closeOpenRun(state)
    } else if (block.type === 'tool_use' && typeof block.id === 'string') {
      state = addCall(state, { id: block.id, name: block.name ?? 'tool' })
    } else if (block.type === 'text' && (block.text ?? '').trim() !== '') {
      state = closeOpenRun(state)
    }
  }

  return state
}

const withResults = (state: FoldState, blocks: Block[]): FoldState => {
  const calls = { ...state.calls }
  let hasResult = false

  for (const block of blocks) {
    if (block.type === 'tool_result' && typeof block.tool_use_id === 'string') {
      calls[block.tool_use_id] = {
        ...calls[block.tool_use_id],
        isDone: true,
        ...(block.is_error === true ? { isFailed: true } : {}),
      }
      hasResult = true
    }
  }

  return hasResult ? { ...state, calls } : state
}

const TRACKED_DOORS: readonly string[] = ['prompt', 'response', 'tool-result']

export const isTrackedRow = (row: AppendedRow): boolean =>
  row.agentId === undefined && TRACKED_DOORS.includes(row.door)

export const applyRow = (
  state: FoldState,
  row: AppendedRow,
  unfolded: readonly string[] = DEFAULT_UNFOLDED_TOOLS,
): FoldState => {
  if (row.agentId !== undefined) {
    return state
  }

  if (row.door === 'prompt') {
    return closeOpenRun(state)
  }

  if (row.door === 'response') {
    return withResponse(state, blocksOf(row.content), unfolded)
  }

  if (row.door === 'tool-result') {
    return withResults(state, blocksOf(row.content))
  }

  return state
}

export type ReplayMessage = {
  role: string
  text: string
  toolUses: readonly { tool_use_id: string; tool: string; input: Record<string, unknown>; result?: unknown }[]
  toolResults?: readonly { tool_use_id: string; isError: boolean }[]
}

const rowOfMessage = (message: ReplayMessage): AppendedRow => {
  if (message.role === 'assistant') {
    return {
      door: 'response',
      content: [
        { type: 'text', text: message.text },
        ...message.toolUses.map(use => ({ type: 'tool_use', id: use.tool_use_id, name: use.tool })),
      ],
    }
  }

  const results = message.toolResults ?? []

  return results.length > 0
    ? {
        door: 'tool-result',
        content: results.map(result => ({ type: 'tool_result', tool_use_id: result.tool_use_id, is_error: result.isError })),
      }
    : { door: 'prompt', content: [] }
}

export const replayRuns = (
  messages: readonly ReplayMessage[],
  unfolded: readonly string[] = DEFAULT_UNFOLDED_TOOLS,
): FoldState => {
  const runs: Record<string, Run> = {}
  const calls: CallRecords = {}
  let index = EMPTY_INDEX

  const step = (change: (state: FoldState) => FoldState): void => {
    const next = change(openState(index, openRunOf({ index, runs, calls })))

    Object.assign(runs, next.runs)

    for (const [id, patch] of Object.entries(next.calls)) {
      calls[id] = { ...calls[id], ...patch }
    }

    index = next.index
  }

  for (const message of messages) {
    for (const use of message.role === 'assistant' ? message.toolUses : []) {
      calls[use.tool_use_id] = { runId: null, isDone: true, ...changeOf(use.tool, use.input, use.result) }
    }

    step(state => applyRow(state, rowOfMessage(message), unfolded))
  }

  step(closeOpenRun)

  return { index, runs, calls }
}

export const isPendingRun = (run: Run, records: CallRecords): boolean =>
  !run.isClosed || run.calls.some(call => records[call.id]?.isDone !== true)

export const SHOW_ROW: RowView = { header: null, showRow: true }

export type RowProps = {
  tool: string
  tool_use_id: string
  output?: unknown
  isErrored: boolean
  isInterrupted: boolean
}

export const isStreamingRow = (
  props: RowProps,
  unfolded: readonly string[] = DEFAULT_UNFOLDED_TOOLS,
): boolean =>
  !unfolded.includes(props.tool) &&
  props.output === undefined &&
  !props.isErrored &&
  !props.isInterrupted

export const viewOf = (run: Run | undefined, records: CallRecords, id: string): RowView => {
  if (run === undefined || run.calls.length < FOLD_MIN_CALLS) {
    return SHOW_ROW
  }

  if (run.calls[0]?.id !== id) {
    return { header: null, showRow: false }
  }

  const found = run.calls.map(call => ({ ...EMPTY_CALL, ...records[call.id] }))
  const succeeded = found.filter(record => !record.isFailed)
  const isPending = isPendingRun(run, records)
  const spans = found.flatMap(({ start, end }) => (start === null || end === null ? [] : [{ start, end }]))
  const thoughts = found.flatMap(({ thought }) => (thought === null ? [] : [thought]))
  const hasOwed = succeeded.some(record => record.start === null || record.end === null)

  return {
    header: {
      run,
      count: run.calls.length,
      isPending,
      calls: run.calls,
      failed: found.length - succeeded.length,
      added: succeeded.reduce((sum, record) => sum + (record.added ?? 0), 0),
      removed: succeeded.reduce((sum, record) => sum + (record.removed ?? 0), 0),
      ms: isPending || hasOwed || spans.length === 0
        ? null
        : Math.max(...spans.map(span => span.end)) - Math.min(...spans.map(span => span.start)),
      thought: isPending || thoughts.length === 0 ? null : thoughts.reduce((sum, ms) => sum + ms, 0),
    },
    showRow: false,
  }
}

export const foldNotice = (text: string): string => text.replace(/\s*"[\s\S]*"/, '')

export const labelOf = (name: string): string => {
  const last = name.replace(/^mcp__/, '').split('__').pop()

  return last === undefined || last === '' ? name : last
}

const entriesOf = (calls: readonly Call[]): [string, number][] => {
  const counts = new Map<string, number>()

  for (const call of calls) {
    const label = labelOf(call.name).trim()

    if (label !== '') {
      counts.set(label, (counts.get(label) ?? 0) + 1)
    }
  }

  return [...counts.entries()].sort((left, right) => right[1] - left[1])
}

export const hasMoreNames = (calls: readonly Call[]): boolean => entriesOf(calls).length > TALLY_SHOWN

export const namesOf = (calls: readonly Call[], hasTail = false): string => {
  const entries = entriesOf(calls)
  const shown = entries
    .slice(0, TALLY_SHOWN)
    .map(([label]) => label)
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))

  const names = shown.join(', ').replace(/[,\s]+$/, '')

  return hasMoreNames(calls) && !hasTail ? `${names} …` : names
}

export const hasChanges = (header: Header): boolean => header.added > 0 || header.removed > 0

export const failedSeparator = (header: Header): string => (header.failed > 0 ? ',' : '')

export const headerText = (header: Header): string => {
  const hasTail = header.failed > 0 || hasChanges(header)

  const spent = header.ms === null ? '' : ` in ${formatMs(header.ms)}`
  const thought = header.thought === null ? '' : `, thought ${formatMs(header.thought)}`

  return `${header.isPending ? 'Calling' : 'Called'} ${header.count} ${header.count === 1 ? 'time' : 'times'}${spent}${thought} ${namesOf(header.calls, hasTail)}`
}

export type Untimed = {
  failed: string[]
  others: string[]
  perTool: [string, { untimed: number; total: number }][]
}

const labelsOf = (calls: readonly Call[]): string[] =>
  [...new Set(calls.map(call => labelOf(call.name)))].sort()

export const untimedOf = (runs: readonly Run[], records: CallRecords): Untimed => {
  const calls = runs.flatMap(run => run.calls).filter(call => records[call.id]?.isDone === true)
  const untimed = calls.filter(call => typeof records[call.id]?.end !== 'number')

  return {
    failed: labelsOf(untimed.filter(call => records[call.id]?.isFailed === true)),
    others: labelsOf(untimed.filter(call => records[call.id]?.isFailed !== true)),
    perTool: labelsOf(calls).map(label => [
      label,
      {
        untimed: untimed.filter(call => labelOf(call.name) === label).length,
        total: calls.filter(call => labelOf(call.name) === label).length,
      },
    ]),
  }
}
