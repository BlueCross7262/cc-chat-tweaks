import { expect, test } from 'claude-code/testing'

import {
  addStep,
  addToAverage,
  ALERT_COLOR,
  BAND_ITEMS,
  cacheText,
  cacheVisible,
  layoutOf,
  measureStep,
  modelText,
  orderOf,
  rowsOf,
  secondsLeft,
  speedOf,
  speedSumOf,
  speedText,
  usd,
  WARN_COLOR,
  elapsedText,
  contextColor,
  turnCostColor,
  turnRunningColor,
  isTurnOpen,
  warnColor,
  promptCountOf,
  withPromptCount,
  withSpeedSum,
  type BandItem,
  type SpeedSum,
} from './band-logic'

const DEFAULT: BandItem[] = ['model', 'turns', 'elapsed', 'speed', 'turn-cost', 'session-cost', 'context', 'cache']

test('the default order is model, turns, elapsed, speed, turn cost, session cost, context, cache', () => {
  expect([...BAND_ITEMS]).toEqual(DEFAULT)
})

test('orderOf puts the listed items first and every missing item after them in the default order, but a missing model at the front', () => {
  expect(orderOf(undefined)).toEqual(DEFAULT)
  expect(orderOf([])).toEqual(DEFAULT)
  expect(orderOf(['cache', 'turns'])).toEqual(['model', 'cache', 'turns', 'elapsed', 'speed', 'turn-cost', 'session-cost', 'context'])
  expect(orderOf(['speed'])).toEqual(['model', 'speed', 'turns', 'elapsed', 'turn-cost', 'session-cost', 'context', 'cache'])
  expect(orderOf(['speed', 'turns'])).toEqual(['model', 'speed', 'turns', 'elapsed', 'turn-cost', 'session-cost', 'context', 'cache'])
  expect(orderOf(['context'])).toEqual(['model', 'context', 'turns', 'elapsed', 'speed', 'turn-cost', 'session-cost', 'cache'])
})

test('orderOf keeps a listed model where the list puts it', () => {
  expect(orderOf(['turns', 'model'])).toEqual(['turns', 'model', 'elapsed', 'speed', 'turn-cost', 'session-cost', 'context', 'cache'])
})

test('modelText turns a model id into its name and puts the effort in brackets', () => {
  expect(modelText('claude-opus-5-6', 'high')).toBe('Opus 5.6 (high)')
  expect(modelText('claude-opus-5', 'max')).toBe('Opus 5 (max)')
  expect(modelText('claude-opus-5-6', 32)).toBe('Opus 5.6 (32)')
  expect(modelText('claude-opus-5-6[1m]', 'low')).toBe('Opus 5.6 (low)')
  expect(modelText('claude-haiku-4-5-20251001', undefined)).toBe('Haiku 4.5')
  expect(modelText('claude-sonnet-4-20250514', undefined)).toBe('Sonnet 4')
})

test('modelText leaves an id it does not know as it is', () => {
  expect(modelText('my-gateway/model-x', 'high')).toBe('my-gateway/model-x (high)')
  expect(modelText('claude-3-5-sonnet-20241022', undefined)).toBe('claude-3-5-sonnet-20241022')
  expect(modelText('us.anthropic.claude-opus-5-6', undefined)).toBe('us.anthropic.claude-opus-5-6')
})

test('measureStep times a step from its first content chunk to its stop, less the server tool time', () => {
  expect(measureStep([{ kind: 'engine', at: 1000 }, { kind: 'text', at: 3000 }, { kind: 'stop', at: 5000 }], 200, [])).toEqual({ tokens: 200, ms: 2000 })
  expect(measureStep([{ kind: 'text', at: 1000 }, { kind: 'stop', at: 3000 }], 200, [{ startedAt: 1500, endedAt: 1900 }])).toEqual({ tokens: 200, ms: 1600 })
  expect(measureStep([{ kind: 'text', at: 1000 }, { kind: 'stop', at: 3000 }], 200, [{ startedAt: 2500 }])).toEqual({ tokens: 200, ms: 1500 })
  expect(measureStep([{ kind: 'engine', at: 1000 }, { kind: 'stop', at: 2000 }], 50, [])).toBeNull()
  expect(measureStep([{ kind: 'text', at: 1000 }], 50, [])).toBeNull()
  expect(measureStep([{ kind: 'text', at: 1000 }, { kind: 'stop', at: 2000 }], null, [])).toBeNull()
})

const speedAfter = (steps: readonly [number, number][]): number | null => {
  let sum: SpeedSum = { tokens: 0, ms: 0 }
  let speed: number | null = null

  for (const [tokens, ms] of steps) {
    sum = addStep(sum, { tokens, ms })
    speed = speedOf(sum, speed)
  }

  return speed
}

test('the speed sums the steps of a turn and keeps the previous value under the floor or over the cap', () => {
  expect(speedAfter([[200, 1600]])).toBe(125)
  expect(speedAfter([[10, 400]])).toBeNull()
  expect(speedAfter([[10, 400], [40, 600]])).toBe(50)
  expect(speedAfter([[300, 50]])).toBeNull()
  expect(speedAfter([[5000, 2000]])).toBeNull()
  expect(speedOf({ tokens: 10, ms: 400 }, 80)).toBe(80)
})

test('the cache shows only from 10 minutes down, and not without an expiry', () => {
  expect(cacheVisible(null, false)).toBe(false)
  expect(cacheVisible(601, false)).toBe(false)
  expect(cacheVisible(600, false)).toBe(true)
  expect(cacheVisible(0, false)).toBe(true)
})

test('the cache is not shown while a turn runs', () => {
  expect(cacheVisible(600, true)).toBe(false)
  expect(cacheVisible(0, true)).toBe(false)
})

test('the cache text counts minutes and seconds and says dashes at zero', () => {
  expect(cacheText(null)).toBe('--:--')
  expect(cacheText(Number.NaN)).toBe('--:--')
  expect(cacheText(3600)).toBe('60:00')
  expect(cacheText(61)).toBe('01:01')
  expect(cacheText(0)).toBe('--:--')
})

test('the seconds left are floored and never below zero', () => {
  expect(secondsLeft(null, 0)).toBeNull()
  expect(secondsLeft(3600000, 0)).toBe(3600)
  expect(secondsLeft(1500, 0)).toBe(1)
  expect(secondsLeft(999, 0)).toBe(0)
  expect(secondsLeft(-300000, 0)).toBe(0)
})

test('the warning is amber from 20 minutes, red from 10 and none while a turn runs', () => {
  expect(warnColor(1201, false)).toBeNull()
  expect(warnColor(1200, false)).toBe(WARN_COLOR)
  expect(warnColor(601, false)).toBe(WARN_COLOR)
  expect(warnColor(600, false)).toBe(ALERT_COLOR)
  expect(warnColor(600, true)).toBeNull()
  expect(warnColor(null, false)).toBeNull()
  expect(WARN_COLOR).toBe('#e2a94e')
  expect(ALERT_COLOR).toBe('#e0846b')
})

test('the turn number is yellow while a turn runs and plain when it ended', () => {
  expect(turnRunningColor(true)).toBe('yellow')
  expect(turnRunningColor(false)).toBeNull()
})

test('a turn stays open while the main turn works or an agent is not done', () => {
  expect(isTurnOpen(true, [])).toBe(true)
  expect(isTurnOpen(false, ['completed', 'running'])).toBe(true)
  expect(isTurnOpen(false, ['pending'])).toBe(true)
  expect(isTurnOpen(false, ['waiting'])).toBe(true)
  expect(isTurnOpen(false, ['idle', 'completed', 'failed', 'killed'])).toBe(false)
  expect(isTurnOpen(false, [])).toBe(false)
})

test('elapsed time runs from the prompt to the end of the turn as hh:mm:ss', () => {
  expect(elapsedText(null, null, 5000)).toBe('--:--:--')
  expect(elapsedText(undefined as unknown as null, undefined as unknown as null, 5000)).toBe('--:--:--')
  expect(elapsedText(1000, null, Number.NaN)).toBe('--:--:--')
  expect(elapsedText(1000, null, 1999)).toBe('00:00:00')
  expect(elapsedText(1000, null, 126_000)).toBe('00:02:05')
  expect(elapsedText(1000, 61_000, 999_000)).toBe('00:01:00')
  expect(elapsedText(0, null, 3_599_000)).toBe('00:59:59')
  expect(elapsedText(0, null, 3_600_000)).toBe('01:00:00')
  expect(elapsedText(0, null, 75 * 60_000 + 3000)).toBe('01:15:03')
  expect(elapsedText(0, null, 100 * 3_600_000)).toBe('100:00:00')
  expect(elapsedText(5000, null, 1000)).toBe('00:00:00')
})

test('context percent turns yellow from 50 and orange from 80', () => {
  expect(contextColor(0)).toBeNull()
  expect(contextColor(49)).toBeNull()
  expect(contextColor(50)).toBe('yellow')
  expect(contextColor(79)).toBe('yellow')
  expect(contextColor(80)).toBe('#ff8700')
  expect(contextColor(100)).toBe('#ff8700')
})

test('the turn cost turns yellow from 50% of the session cost and orange from 80%', () => {
  expect(turnCostColor(0, 4)).toBeNull()
  expect(turnCostColor(1.99, 4)).toBeNull()
  expect(turnCostColor(2, 4)).toBe('yellow')
  expect(turnCostColor(3.19, 4)).toBe('yellow')
  expect(turnCostColor(3.2, 4)).toBe('#ff8700')
  expect(turnCostColor(4, 4)).toBe('#ff8700')
  expect(turnCostColor(null, 4)).toBeNull()
  expect(turnCostColor(1, null)).toBeNull()
  expect(turnCostColor(0, 0)).toBeNull()
  expect(turnCostColor(1, 0)).toBeNull()
})

test('the turn cost keeps the default colour on the first turn', () => {
  expect(turnCostColor(4, 4, 1)).toBeNull()
  expect(turnCostColor(4, 4, 2)).toBe('#ff8700')
  expect(turnCostColor(4, 4, 0)).toBe('#ff8700')
})

test('the layout makes the icons smaller under 52 cells and the gap stays 0', () => {
  expect(layoutOf(78)).toEqual({ icon: 22, gap: 0 })
  expect(layoutOf(52)).toEqual({ icon: 22, gap: 0 })
  expect(layoutOf(51)).toEqual({ icon: 18, gap: 0 })
})

const ROW_TEXTS: Record<BandItem, string[]> = {
  model: ['Opus 5.6 (high)'],
  turns: ['Turn', '12/34'],
  elapsed: ['00:02:05'],
  speed: ['84 t/s', '|', '79 t/s'],
  'turn-cost': ['$0.31'],
  'session-cost': ['$4.20'],
  context: ['42%'],
  cache: ['07:12'],
}

const LINE = 'Opus 5.6 (high) | Turn 12/34 | 00:02:05 | 84 t/s | 79 t/s | $0.31 | $4.20 | 42% | 07:12'

test('the band is one row while the whole line and its padding fit, and two rows from one cell less', () => {
  const fits = LINE.length + 2

  expect(rowsOf(DEFAULT, ROW_TEXTS, fits, false)).toEqual([DEFAULT])
  expect(rowsOf(DEFAULT, ROW_TEXTS, fits - 1, false)).toEqual([DEFAULT.slice(0, 7), ['cache']])
  expect(rowsOf(DEFAULT, ROW_TEXTS, fits + 2, true)).toEqual([DEFAULT])
  expect(rowsOf(DEFAULT, ROW_TEXTS, fits + 1, true)).toEqual([DEFAULT.slice(0, 7), ['cache']])
})

test('the first row takes as many items as fit, at least one, and there are never more than two rows', () => {
  expect(rowsOf(DEFAULT, ROW_TEXTS, 50, false)).toEqual([DEFAULT.slice(0, 3), DEFAULT.slice(3)])
  expect(rowsOf(DEFAULT, ROW_TEXTS, 5, false)).toEqual([['model'], DEFAULT.slice(1)])
  expect(rowsOf(['model'], ROW_TEXTS, 5, false)).toEqual([['model']])
})

test('money is two decimals and a dash when absent', () => {
  expect(usd(0.25)).toBe('$0.25')
  expect(usd(4.2)).toBe('$4.20')
  expect(usd(null)).toBe('—')
})

test('the stored prompt count of a session is a positive whole number, else 0', () => {
  expect(promptCountOf({ s1: 5 }, 's1')).toBe(5)
  expect(promptCountOf({ s1: 5 }, 's2')).toBe(0)
  expect(promptCountOf({ s1: -1, s2: 1.5, s3: '4' }, 's1')).toBe(0)
  expect(promptCountOf({ s1: 1.5 }, 's1')).toBe(0)
  expect(promptCountOf(undefined, 's1')).toBe(0)
  expect(promptCountOf([5], '0')).toBe(0)
})

test('storing a count moves the session to the end and keeps only the newest sessions', () => {
  expect(withPromptCount(undefined, 's1', 1)).toEqual({ s1: 1 })
  expect(Object.keys(withPromptCount({ s1: 1, s2: 2 }, 's1', 3))).toEqual(['s2', 's1'])
  expect(withPromptCount({ s1: 1, s2: 2, bad: 'x' }, 's3', 1, 2)).toEqual({ s2: 2, s3: 1 })
})

test('the average takes a step up to 1000 t/s and leaves out a faster or a very short one', () => {
  const sum: SpeedSum = { tokens: 200, ms: 1600 }

  expect(addToAverage(sum, { tokens: 100, ms: 2000 })).toEqual({ tokens: 300, ms: 3600 })
  expect(addToAverage(sum, { tokens: 1000, ms: 1000 })).toEqual({ tokens: 1200, ms: 2600 })
  expect(addToAverage(sum, { tokens: 1001, ms: 1000 })).toEqual(sum)
  expect(addToAverage(sum, { tokens: 5, ms: 99 })).toEqual(sum)
  expect(addToAverage(sum, { tokens: 0, ms: 0 })).toEqual(sum)
  expect(addToAverage(sum, { tokens: 10, ms: -5 })).toEqual(sum)
})

test('the speed text is a dash without a speed', () => {
  expect(speedText(125)).toBe('125 t/s')
  expect(speedText(null)).toBe('—')
})

test('the stored speed sum of a session is read only when both numbers are usable', () => {
  const none: SpeedSum = { tokens: 0, ms: 0 }

  expect(speedSumOf({ s1: { tokens: 300, ms: 3600 } }, 's1')).toEqual({ tokens: 300, ms: 3600 })
  expect(speedSumOf({ s1: { tokens: 300, ms: 3600 } }, 's2')).toEqual(none)
  expect(speedSumOf({ s1: { tokens: '300', ms: 3600 } }, 's1')).toEqual(none)
  expect(speedSumOf({ s1: { tokens: 300 } }, 's1')).toEqual(none)
  expect(speedSumOf({ s1: { tokens: 300, ms: -1 } }, 's1')).toEqual(none)
  expect(speedSumOf({ s1: null }, 's1')).toEqual(none)
  expect(speedSumOf(undefined, 's1')).toEqual(none)
})

test('storing a speed sum moves the session to the end and keeps only the newest sessions', () => {
  const sum = (tokens: number): SpeedSum => ({ tokens, ms: 1000 })

  expect(withSpeedSum(undefined, 's1', sum(1))).toEqual({ s1: sum(1) })
  expect(Object.keys(withSpeedSum({ s1: sum(1), s2: sum(2) }, 's1', sum(3)))).toEqual(['s2', 's1'])
  expect(withSpeedSum({ s1: sum(1), s2: sum(2), bad: 5 }, 's3', sum(3), 2)).toEqual({ s2: sum(2), s3: sum(3) })
})
