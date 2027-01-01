import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { CallRecord, Run } from '../types'
import type { DoctorInput } from './doctor'
import {
  applyRow,
  closeOpenRun,
  EMPTY_CALL,
  EMPTY_INDEX,
  isPendingRun,
  openState,
  replayRuns,
  untimedOf,
  viewOf,
  type AppendedRow,
  type CallRecords,
  type FoldState,
  type RowView,
} from './runs'
import { DEFAULT_UNFOLDED_TOOLS, SETTINGS_SOURCES, unfoldedToolsOf } from './settings'

const indexAtom = atom({ plugin: 'cc-chat-tweaks', key: 'foldIndex' } as const, EMPTY_INDEX)
const hydratedAtom = atom({ plugin: 'cc-chat-tweaks', key: 'foldHydrated' } as const, '')

async function readCall($: EngineInterface, id: string): Promise<CallRecord> {
  return (await read($, { plugin: 'cc-chat-tweaks', key: 'foldCall', id } as const)) ?? EMPTY_CALL
}

async function readStoredRun($: EngineInterface, id: string | null | undefined): Promise<Run | undefined> {
  return id === null || id === undefined
    ? undefined
    : read($, { plugin: 'cc-chat-tweaks', key: 'foldRun', id } as const)
}

async function writeRun($: EngineInterface, run: Run): Promise<void> {
  await update($, { plugin: 'cc-chat-tweaks', key: 'foldRun', id: run.id } as const, () => run)
}

let tail: Promise<unknown> = Promise.resolve()

const enqueue = (job: () => Promise<void>): Promise<void> => {
  const done = tail.then(job)

  tail = done.catch(() => undefined)

  return done
}

export async function recordCall($: EngineInterface, id: string, patch: Partial<CallRecord>): Promise<void> {
  await update($, { plugin: 'cc-chat-tweaks', key: 'foldCall', id } as const, held => ({ ...EMPTY_CALL, ...held, ...patch }))
}

async function saveFolds($: EngineInterface, before: FoldState, after: FoldState): Promise<void> {
  const runs = Object.values(after.runs).filter(run => run !== before.runs[run.id])

  await Promise.all(runs.map(run => writeRun($, run)))

  if (after.index !== before.index) {
    await update($, indexAtom, () => after.index)
  }

  await Promise.all(Object.entries(after.calls).map(([id, patch]) => recordCall($, id, patch)))
}

async function changeFolds($: EngineInterface, change: (state: FoldState) => FoldState): Promise<void> {
  await enqueue(async () => {
    const index = await update($, indexAtom, held => ({ ...held }))
    const before = openState(index, await readStoredRun($, index.openId))

    await saveFolds($, before, change(before))
  })
}

export async function trackRow($: EngineInterface, row: AppendedRow, unfolded: readonly string[]): Promise<void> {
  await changeFolds($, state => applyRow(state, row, unfolded))
}

export async function closeFold($: EngineInterface): Promise<void> {
  await changeFolds($, closeOpenRun)
}

export async function readUnfolded($: EngineInterface): Promise<readonly string[]> {
  try {
    const sources = await Promise.all(SETTINGS_SOURCES.map(source => $.settings.read({ source })))

    return unfoldedToolsOf(sources) ?? DEFAULT_UNFOLDED_TOOLS
  } catch {
    return DEFAULT_UNFOLDED_TOOLS
  }
}

export async function hydrateFolds($: EngineInterface): Promise<void> {
  try {
    const id = await $.session.id()

    if ((await read($, hydratedAtom)) === id) {
      return
    }

    await update($, hydratedAtom, () => id)

    const found = await $.session.messages()

    if (!Array.isArray(found)) {
      return
    }

    const replayed = replayRuns(found, await readUnfolded($))

    await changeFolds($, () => replayed)
  } catch {
    return
  }
}

async function readCalls($: EngineInterface, runs: readonly Run[]): Promise<CallRecords> {
  const ids = runs.flatMap(run => run.calls.map(call => call.id))

  return Object.fromEntries(
    await Promise.all(ids.map(async id => [id, await readCall($, id)] as const)),
  )
}

export async function isLastRunPending($: EngineInterface): Promise<boolean> {
  const { runIds } = await read($, indexAtom)
  const run = await readStoredRun($, runIds.at(-1))

  return run !== undefined && (!run.isClosed || isPendingRun(run, await readCalls($, [run])))
}

export async function readRun($: EngineInterface, id: string): Promise<Run | undefined> {
  const run = await readStoredRun($, (await readCall($, id)).runId)

  return run?.calls.some(call => call.id === id) ? run : undefined
}

export async function readView($: EngineInterface, id: string): Promise<RowView> {
  const run = await readRun($, id)

  return viewOf(run, run?.calls[0]?.id === id ? await readCalls($, [run]) : {}, id)
}

export async function readFoldStats($: EngineInterface): Promise<DoctorInput['runs']> {
  const { runIds } = await read($, indexAtom)
  const runs = (await Promise.all(runIds.map(id => readStoredRun($, id)))).filter(run => run !== undefined)
  const calls = await readCalls($, runs)
  const records = Object.values(calls)
  const last = runs.at(-1)

  return {
    tracked: runs.length,
    pending: last !== undefined && isPendingRun(last, calls),
    failed: records.filter(record => record.isFailed).length,
    changes: records.filter(record => typeof record.added === 'number').length,
    times: records.filter(record => typeof record.end === 'number').length,
    done: records.filter(record => record.isDone).length,
    untimed: untimedOf(runs, calls),
  }
}
