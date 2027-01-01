import type { On } from 'claude-code'
import { expect, mock, test, type Engine } from 'claude-code/testing'

import { foldNotice } from './runs'

const PLUGIN = 'cc-chat-tweaks'
const COMMAND = 'Set-Location D:\\Project\\StockPulse\npowershell.exe -File scripts\\release.ps1 -App chart-api; "exit=$LASTEXITCODE"'
const LONG = `Background command "${COMMAND}" completed (exit code 0)`
const SHORT = 'Background command "Set-Location D:\\Project\\StockPulse power..." completed (exit code 0)'
const notice = { kind: 'task-notification' } as const

const world = (on: On, isFoldOn = true): void => {
  mock.store(on, {})
  on('settings.read', (_$, e) =>
    ({
      value: (e as { source?: string }).source === 'user' ? { ccChatTweaks: { chat: { 'tool-fold': { use: isFoldOn } } } } : {},
    }) as never,
  )
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('ui.render', (_$, e) => ({
    type: 'Text',
    props: {},
    children: [(e as { props: { text: string } }).props.text],
  }) as never)
}

const rowText = async ($: Engine, props: object): Promise<string> => {
  const ui = await $.ui.mount({
    plugin: PLUGIN,
    surface: 'terminal',
    component: 'UserMessage',
    requestId: 'row',
    props: { text: LONG, origin: notice, isExpanded: false, ...props } as never,
  })
  const drawn = (await ui.findAll({ type: 'Text' })).map(item => item.text).join('')
  await ui.unmount()

  return drawn
}

test('a long name in a notice is cut and joined into one line, and the words around it stay', () => {
  expect(foldNotice(LONG)).toBe(SHORT)
})

test('a notice with a short name or no name stays as it is', () => {
  expect(foldNotice('Background command "Run the tests" completed (exit code 0)')).toBe('Background command "Run the tests" completed (exit code 0)')
  expect(foldNotice('Task completed')).toBe('Task completed')
})

test('the notice of a completed task folds', async ($, on) => {
  world(on)
  expect(await rowText($, { task: { id: 'a', status: 'completed' } })).toBe(SHORT)
})

test('the notice of a task that did not complete keeps its full text', async ($, on) => {
  world(on)
  expect(await rowText($, { task: { id: 'a', status: 'failed' } })).toBe(LONG)
  expect(await rowText($, { task: { id: 'a', status: 'killed' } })).toBe(LONG)
  expect(await rowText($, { task: { id: 'a' } })).toBe(LONG)
})

test('the full transcript keeps the full text of a completed notice', async ($, on) => {
  world(on)
  expect(await rowText($, { task: { id: 'a', status: 'completed' }, isExpanded: true })).toBe(LONG)
})

test('a completed notice keeps its full text while tool folding is off', async ($, on) => {
  world(on, false)
  expect(await rowText($, { task: { id: 'a', status: 'completed' } })).toBe(LONG)
})

test('a prompt that reads like a notice keeps its full text', async ($, on) => {
  world(on)
  expect(await rowText($, { origin: { kind: 'composer' } })).toBe(LONG)
})
