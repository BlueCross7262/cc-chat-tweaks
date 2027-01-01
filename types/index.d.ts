export type Call = { id: string; name: string }

export type Run = { id: string; calls: Call[]; isClosed: boolean }

export type CallRecord = {
  runId: string | null
  isDone: boolean
  isFailed: boolean
  added: number | null
  removed: number | null
  start: number | null
  end: number | null
  thought: number | null
}

export type FoldIndex = { runIds: string[]; openId: string | null }

export type BandState = {
  model: { id: string; effort?: string | number | undefined } | null
  turnId: string | null
  prompts: number
  promptAt: number | null
  doneAt: number | null
  costAtStart: number | null
  turnCost: number | null
  total: number | null
  context: number | null
  sum: { tokens: number; ms: number }
  speed: number | null
  average: { sessionId: string | null; tokens: number; ms: number }
  expiresAt: number | null
}

declare module 'claude-code' {
  interface PluginState {
    'cc-chat-tweaks': { expanded: string[]; foldCall: StateFamily<CallRecord>; foldRun: StateFamily<Run>; foldIndex: FoldIndex; foldHydrated: string; blink: boolean; charCount: number; band: BandState; bandNow: number; turnLogCost: number | null }
  }
}
