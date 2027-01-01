export const BAND_ITEMS = ['model', 'turns', 'elapsed', 'speed', 'turn-cost', 'session-cost', 'context', 'cache'] as const

export type BandItem = (typeof BAND_ITEMS)[number]

export const isBandItem = (value: string): value is BandItem => (BAND_ITEMS as readonly string[]).includes(value)

export const orderOf = (listed: readonly BandItem[] | undefined): BandItem[] => {
  const list = listed ?? []
  const head: readonly BandItem[] = list.includes('model') ? list : ['model', ...list]

  return [...head, ...BAND_ITEMS.filter(item => !head.includes(item))]
}

const MODEL_ID = /^claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?:-\d{8})?(?:\[1m\])?$/

export const modelText = (model: string, effort: string | number | undefined): string => {
  const [, family, major, minor] = MODEL_ID.exec(model) ?? []
  const name =
    family === undefined ? model : `${family.charAt(0).toUpperCase()}${family.slice(1)} ${major}${minor === undefined ? '' : `.${minor}`}`

  return effort === undefined ? name : `${name} (${effort})`
}

export const CONTENT_KINDS: readonly string[] = ['text', 'thinking', 'tool', 'input']

export type StepEvent = { kind: string; at: number }

export type ServerUse = { startedAt: number; endedAt?: number }

export type SpeedSum = { tokens: number; ms: number }

export const measureStep = (
  events: readonly StepEvent[],
  tokens: number | null | undefined,
  serverUses: readonly ServerUse[],
): SpeedSum | null => {
  const start = events.find(event => CONTENT_KINDS.includes(event.kind))?.at
  const end = events.find(event => event.kind === 'stop')?.at

  if (start === undefined || end === undefined || typeof tokens !== 'number') return null

  const server = serverUses.reduce((total, use) => total + ((use.endedAt ?? end) - use.startedAt), 0)

  return { tokens, ms: end - start - server }
}

const STEP_MIN_MS = 100
const MIN_TOKENS = 20
const MIN_MS = 500
const MAX_SPEED = 1000

export const addStep = (sum: SpeedSum, step: SpeedSum): SpeedSum =>
  step.ms < STEP_MIN_MS ? sum : { tokens: sum.tokens + step.tokens, ms: sum.ms + step.ms }

export const speedOf = (sum: SpeedSum, previous: number | null): number | null => {
  if (sum.tokens < MIN_TOKENS || sum.ms < MIN_MS) return previous

  const speed = Math.round(sum.tokens / (sum.ms / 1000))

  return speed <= MAX_SPEED ? speed : previous
}

export const addToAverage = (sum: SpeedSum, step: SpeedSum): SpeedSum =>
  step.tokens / (step.ms / 1000) > MAX_SPEED ? sum : addStep(sum, step)

export const speedText = (speed: number | null): string => (speed === null ? '—' : `${speed} t/s`)

export const CACHE_TTL_MS = 60 * 60 * 1000
export const CACHE_SHOW_S = 10 * 60

export const secondsLeft = (expiresAt: number | null, now: number): number | null =>
  expiresAt === null ? null : Math.max(0, Math.floor((expiresAt - now) / 1000))

const pad2 = (n: number): string => String(n).padStart(2, '0')

export const NO_TIME = '--:--'

const clock = (seconds: number | null): string =>
  seconds === null || !Number.isFinite(seconds) ? NO_TIME : `${pad2(Math.floor(seconds / 60))}:${pad2(seconds % 60)}`

export const cacheText = (seconds: number | null): string => {
  if (seconds === 0) return NO_TIME

  return clock(seconds)
}

export const cacheVisible = (seconds: number | null, isWorking: boolean): boolean =>
  !isWorking && seconds !== null && seconds <= CACHE_SHOW_S

export const NO_ELAPSED = '--:--:--'

export const elapsedText = (promptAt: number | null, doneAt: number | null, now: number): string => {
  const seconds = promptAt === null ? Number.NaN : Math.max(0, Math.floor(((doneAt ?? now) - promptAt) / 1000))

  return Number.isFinite(seconds) ? `${pad2(Math.floor(seconds / 3600))}:${clock(seconds % 3600)}` : NO_ELAPSED
}

export const CONTEXT_WARN_COLOR = '#ff8700'
export const CONTEXT_NOTE_COLOR = 'yellow'

export const contextColor = (percent: number): string | null =>
  percent >= 80 ? CONTEXT_WARN_COLOR : percent >= 50 ? CONTEXT_NOTE_COLOR : null

export const TURN_COST_NOTE_COLOR = 'yellow'

export const turnCostColor = (turnCost: number | null, total: number | null, prompts: number | null = null): string | null => {
  if (turnCost === null || total === null || total <= 0 || prompts === 1) return null

  const ratio = turnCost / total

  if (ratio >= 0.8) return CONTEXT_WARN_COLOR

  return ratio >= 0.5 ? TURN_COST_NOTE_COLOR : null
}

export const TURN_RUNNING_COLOR = 'yellow'

export const turnRunningColor = (isWorking: boolean): string | null => (isWorking ? TURN_RUNNING_COLOR : null)

const OPEN_AGENT_STATUSES: readonly string[] = ['pending', 'running', 'waiting']

export const isTurnOpen = (isWorking: boolean, agentStatuses: readonly string[]): boolean =>
  isWorking || agentStatuses.some(status => OPEN_AGENT_STATUSES.includes(status))

export const WARN_COLOR = '#e2a94e'
export const ALERT_COLOR = '#e0846b'

const WARN_S = 20 * 60
const ALERT_S = 10 * 60

export const warnColor = (seconds: number | null, isWorking: boolean): string | null => {
  if (isWorking || seconds === null) return null
  if (seconds <= ALERT_S) return ALERT_COLOR

  return seconds <= WARN_S ? WARN_COLOR : null
}

export type Layout = { icon: number; gap: number }

export const layoutOf = (columns: number): Layout => ({
  icon: columns < 52 ? 18 : 22,
  gap: 0,
})

export const SEPARATOR = ' | '

const PADDING = 2
const FRAME = 2

const widthOf = (texts: readonly string[]): number => texts.reduce((total, text) => total + text.length, 0) + Math.max(0, texts.length - 1)

export const rowsOf = (
  items: readonly BandItem[],
  texts: Record<BandItem, readonly string[]>,
  columns: number,
  hasFrame: boolean,
): BandItem[][] => {
  const room = columns - PADDING - (hasFrame ? FRAME : 0)
  const ends = items.map((_, at) => items.slice(0, at + 1).reduce((total, item) => total + widthOf(texts[item]), at * SEPARATOR.length))
  const cut = Math.max(1, ends.filter(end => end <= room).length)

  return [items.slice(0, cut), items.slice(cut)].filter(row => row.length > 0)
}

export const USER_ORIGINS = ['composer', 'bridge'] as const

export const PROMPT_SESSIONS_LIMIT = 200

const isPositiveWhole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0

const isSize = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0

const isSpeedSum = (value: unknown): value is SpeedSum =>
  typeof value === 'object' && value !== null && 'tokens' in value && 'ms' in value && isSize(value.tokens) && isSize(value.ms)

const sessionsIn = <T>(value: unknown, isItem: (item: unknown) => item is T): [string, T][] =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.entries(value).filter((entry): entry is [string, T] => isItem(entry[1]))
    : []

const withSession = <T>(sessions: [string, T][], sessionId: string, item: T, limit: number): Record<string, T> =>
  Object.fromEntries([...sessions.filter(([key]) => key !== sessionId), [sessionId, item] as [string, T]].slice(-limit))

export const promptCountOf = (value: unknown, sessionId: string): number =>
  sessionsIn(value, isPositiveWhole).find(([key]) => key === sessionId)?.[1] ?? 0

export const withPromptCount = (value: unknown, sessionId: string, count: number, limit = PROMPT_SESSIONS_LIMIT): Record<string, number> =>
  withSession(sessionsIn(value, isPositiveWhole), sessionId, count, limit)

export const speedSumOf = (value: unknown, sessionId: string): SpeedSum =>
  sessionsIn(value, isSpeedSum).find(([key]) => key === sessionId)?.[1] ?? { tokens: 0, ms: 0 }

export const withSpeedSum = (value: unknown, sessionId: string, sum: SpeedSum, limit = PROMPT_SESSIONS_LIMIT): Record<string, SpeedSum> =>
  withSession(sessionsIn(value, isSpeedSum), sessionId, sum, limit)

export const isUserOrigin = (kind: string | undefined): boolean => USER_ORIGINS.some(origin => origin === kind)

export const usd = (value: number | null): string => (value === null ? '—' : `$${value.toFixed(2)}`)
