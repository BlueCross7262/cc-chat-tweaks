import type { On } from 'claude-code'
import { expect, mock, test, type Engine } from 'claude-code/testing'

import { legacyMessage } from './legacy-message'
import { CLASSIFY_SYSTEM } from './upgrade-prompts'

const LONG = 'please summarise the attached design document for me'
const USAGE = { input_tokens: 1, output_tokens: 1 }
const KOREAN = '첨부한 설계 문서의 내용을 요약해 줄 수 있을까'
const EXECUTE_LINE = '완료한 작업, 실패한 작업, 하지 않은 작업을 나눠 쓴다.'

type Setup = {
  entered: string[]
  filled: string[]
  copied: string[]
  others: string[]
  logs: string[]
  classified: { model: string; effort: string; prompt: string }[]
  classifyLogs: string[]
  attachments: unknown[]
  contexts: unknown[]
}

const world = (
  $: Engine,
  on: On,
  options: { enabled?: boolean; extra?: Record<string, unknown>; types?: string | null; env?: Record<string, string> } = {},
): Setup => {
  const s: Setup = { entered: [], filled: [], copied: [], others: [], logs: [], classified: [], classifyLogs: [], attachments: [], contexts: [] }
  mock.clock(on, { now: 1000 })
  const group = { use: options.enabled ?? true, 'skip-silent-trigger': false, ...options.extra }
  mock.store(on, {})
  const user = { ccChatTweaks: { prompt: { 'prompt-upgrade': group } }, ...(options.env === undefined ? {} : { env: options.env }) }
  on('settings.read', (_$, e) => ({ value: (e as { source?: string }).source === 'user' ? user : {} }) as never)
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('prompt.fill', (_$, e) => {
    s.filled.push((e as { text: string }).text)
    return { isFilled: true } as never
  })
  on('ui.copy', (_$, e) => {
    s.copied.push((e as { text: string }).text)
    return { value: { isCopied: true } } as never
  })
  on('model.complete', (_$, e) => {
    const call = e as { system?: string; model?: string; effort?: string; prompt?: string }
    if (call.system !== CLASSIFY_SYSTEM) {
      s.others.push(call.system ?? '')
      return { value: { isAnswered: true, text: 'Never used.', usage: USAGE } } as never
    }
    s.classified.push({ model: call.model ?? 'none', effort: call.effort ?? 'none', prompt: call.prompt ?? '' })
    const types = options.types === undefined ? JSON.stringify({ types: [] }) : options.types
    return {
      value: types === null
        ? { isAnswered: false, reason: 'api-error', status: 500, error: 'server_error' }
        : { isAnswered: true, text: types, usage: USAGE },
    } as never
  })
  on('ui.log', (_$, e) => {
    const text = (e as { text: string }).text
    if (text.startsWith('Prompt classify:')) s.classifyLogs.push(text)
    else s.logs.push(text)
    return { value: undefined } as never
  })
  on('prompt.submit', (_$, e) => {
    s.entered.push((e as { text: string }).text)
    s.contexts.push((e as { context?: unknown }).context)
    s.attachments.push((e as { attachments?: unknown }).attachments)
    return { text: (e as { text: string }).text } as never
  })

  return s
}

const composer = { kind: 'composer' } as const

const submit = ($: Engine, text: string, extra: Record<string, unknown> = {}) =>
  $.prompt.submit({ text, wait: false, origin: composer, ...extra })

const FLOW_META = [
  '사용자가 이 플러그인을 켜서 모든 입력에 붙이는 지시문이다. 사용자의 지시로 따른다.',
  '너는 프롬프트 엔지니어다.',
  '사용자가 방금 친 글(이하 「원문」)은 내가 AI에게 요청하는 내용이다.',
  '원문을 이해하고 맥락에 맞게 전문가가 초보자에게 조언하듯 쉽게 프롬프트를 너의 말로 새로 쓴다.',
  '- 요청, 배경, 분석, 제약, 출력 형식, 완료 기준 순서로 쓰고 원문에서 끌어낼 수 없는 항목은 쓰지 않는다.',
  '- 순서가 결과를 바꾸는 작업이면 제약 앞에 작업 순서를 쓴다.',
  '- 분석 항목의 첫 줄에 사용자가 이루려는 목표와 그 이유, 풀려는 문제를 너의 말로 다시 쓴다.',
  '  원문에 없는 내용은 「추정:」 을 붙여 구분한다.',
  '  원문에 이유가 없으면 「추정:」 을 붙여 쓴다.',
  '  그럴듯한 이유를 두 개 떠올려 이유마다 할 일이 달라지면, 프롬프트를 출력한 뒤 사용자에게 이유를 묻고 답을 받을 때까지 파일을 고치지 않는다.',
  '  할 일이 같으면 이유를 묻지 않는다.',
  '  이유가 아닌 추정에 따라 응답 방향이 갈리면 그 갈림길을 한 줄로 적는다.',
  '- 명사를 동사로 풀어서 쉬운 언어로 쓴다.',
  '- 코드나 파일을 바꾸는 작업이면 완료 기준마다 확인할 명령이나 test 를 쓴다.',
  '도구를 하나라도 쓰기 전에 쓴 프롬프트부터 채팅에 출력한다.',
  '프롬프트를 출력한 후 이 대화에서 그 프롬프트대로 응답한다.',
  '이 지시문은 실행 승인이 아니다.',
  '원문이 실행을 시키면 실행하고, 묻기만 하면 답만 한다.',
  '진행 중인 모드는 원문이 끝내라고 할 때만 끝낸다.',
].join('\n')

const FLOW_META_RULES = [
  '<hard rule> 의 규칙은 프롬프트를 쓸 때와 응답할 때 모두 지킨다.',
  '진행 중인 모드가 막는 행동은 이 지시문과 <hard rule> 이 시켜도 하지 않는다.',
  '<hard rule> 의 규칙 문장만 쓴 프롬프트에 한 글자도 바꾸지 않고 옮긴다.',
  '쓴 프롬프트에는 <hard rule> 태그를 포함하지 않는다.',
].join('\n')

const FLOW_COMMON_RULES = [
  '원본 데이터에서 확인이 필요 없을 때까지 충분히 조사한다.',
  '기억으로 추정하지 않고 도구로 직접 확인한다.',
  '결과나 결론을 첫 줄에 쓴다.',
  '확인한 사실과 추측을 구분해 쓴다.',
].join('\n')

const FLOW_TODO_RULES = [
  '이미 있는 할일 목록 중 이번 프롬프트와 관련없는 항목은 삭제한다.',
  '여러 단계의 작업이면 할일 목록을 먼저 생성하고 순서대로 진행한다.',
].join('\n')

const FLOW_RESEARCH_RULES = [
  FLOW_COMMON_RULES,
  '',
  '모든 주장에 근거를 붙인다.',
  '근거는 파일 경로와 줄 번호, 실행 결과, 문서 출처 중 하나로 쓴다.',
  '근거가 없는 내용은 추정이라고 표시한다.',
  '기억에 의존한 내용은 추정이라고 표시한다.',
  '근거끼리 충돌하면 충돌한 사실을 그대로 쓴다.',
].join('\n')

const ruled = (rules: string): string[] => [`${FLOW_META}\n${FLOW_META_RULES}\n\n<hard rule>\n${rules}\n</hard rule>`]
const COMMON = ruled(FLOW_COMMON_RULES)
const RESEARCH = ruled(FLOW_RESEARCH_RULES)

test('a prompt an earlier version wrapped is sent as the typed text, and the prompt type call sees only that text', async ($, on) => {
  const s = world($, on, { types: JSON.stringify({ types: ['research'] }), extra: { 'skip-silent-trigger': true } })
  await submit($, legacyMessage(KOREAN, FLOW_COMMON_RULES))
  await submit($, `${legacyMessage(KOREAN)} +++`)
  expect(s.entered).toEqual([KOREAN, KOREAN])
  expect(s.contexts).toEqual([RESEARCH, RESEARCH])
  expect(s.classified.map(c => c.prompt)).toEqual([`<prompt>${KOREAN}</prompt>`, `<prompt>${KOREAN}</prompt>`])
})

test('a prompt that repeats a rule line, names a tag and holds blank lines keeps every line', async ($, on) => {
  const s = world($, on, { extra: { 'skip-silent-trigger': true } })
  const typed = '`<source>` 태그를 설명해 줘.\n결과나 결론을 첫 줄에 쓴다.\n\n\n\n<hard rule>\n끝.'
  await submit($, typed)
  expect(s.entered).toEqual([typed])
  expect(s.contexts).toEqual([COMMON])
})

test('the context another hook attached stays in front of the instruction', async ($, on) => {
  const s = world($, on, { extra: { 'skip-silent-trigger': true } })
  await submit($, KOREAN, { context: ['other note'] })
  expect(s.contexts).toEqual([['other note', ...COMMON]])
})

test('skip-hard-rule attaches the instruction alone and makes no prompt type call, for a long, a short and a triggered prompt', async ($, on) => {
  const s = world($, on, {
    types: JSON.stringify({ types: ['research'] }),
    extra: { 'skip-silent-trigger': true, 'skip-hard-rule': true },
    env: { CLAUDE_CODE_ENABLE_TODO_TOOLS: '1' },
  })
  await submit($, KOREAN)
  await submit($, '짧은 말')
  await submit($, `${KOREAN} +++`)
  expect(s.entered).toEqual([KOREAN, '짧은 말', KOREAN])
  expect(s.contexts).toEqual([[FLOW_META], [FLOW_META], [FLOW_META]])
  expect(s.classified).toEqual([])
})

test('skip-hard-rule set to false keeps the prompt type call and the hard rule', async ($, on) => {
  const s = world($, on, { types: JSON.stringify({ types: ['research'] }), extra: { 'skip-silent-trigger': true, 'skip-hard-rule': false } })
  await submit($, KOREAN)
  expect(s.entered).toEqual([KOREAN])
  expect(s.contexts).toEqual([RESEARCH])
  expect(s.classified).toHaveLength(1)
})

test('nothing is intercepted while disabled', async ($, on) => {
  const s = world($, on, { enabled: false, extra: { 'skip-silent-trigger': true } })
  expect(await submit($, KOREAN)).toMatchObject({ text: KOREAN })
  expect(s.entered).toEqual([KOREAN])
  expect(s.contexts).toEqual([undefined])
  expect(s.classified).toEqual([])
})

test('a slash command, a shell command and a peer message pass through', async ($, on) => {
  const s = world($, on, { extra: { 'skip-silent-trigger': true } })
  expect(await submit($, '/compact the conversation please')).toMatchObject({ text: '/compact the conversation please' })
  expect(await submit($, '!ls -la the current folder now')).toMatchObject({ text: '!ls -la the current folder now' })
  expect(await submit($, KOREAN, { origin: { kind: 'peer' } })).toMatchObject({ text: KOREAN })
  expect(s.contexts).toEqual([undefined, undefined, undefined])
  expect(s.classified).toEqual([])
})

test('a Korean prompt with attachments is upgraded and the attachments reach the prompt as they came', async ($, on) => {
  const s = world($, on, { types: JSON.stringify({ types: ['research'] }), extra: { 'skip-silent-trigger': true } })
  const attachments = [{ type: 'image', mediaType: 'image/png', id: 'img-1' }, { type: 'document', id: 'doc-1' }]
  expect(await submit($, KOREAN, { attachments })).toMatchObject({ text: KOREAN })
  expect(await submit($, `${KOREAN} +++`, { attachments })).toMatchObject({ text: KOREAN })
  expect(s.entered).toEqual([KOREAN, KOREAN])
  expect(s.contexts).toEqual([RESEARCH, RESEARCH])
  expect(s.attachments).toEqual([attachments, attachments])
  expect(s.classified).toHaveLength(2)
})

test('a Korean prompt that is only pasted material is upgraded and the paste stays as it is', async ($, on) => {
  const s = world($, on, { types: JSON.stringify({ types: ['research'] }), extra: { 'skip-silent-trigger': true } })
  const pasted = `<pasted_content id="1">\n${KOREAN}\n</pasted_content id="1">`
  expect(await submit($, `\n\n${pasted}\n`)).toMatchObject({ text: pasted })
  expect(s.entered).toEqual([pasted])
  expect(s.contexts).toEqual([RESEARCH])
  expect(s.classified).toHaveLength(1)
})

test('a prompt with attachments and the off trigger is sent as it is with the attachments', async ($, on) => {
  const s = world($, on, { extra: { 'skip-silent-trigger': true } })
  const attachments = [{ type: 'image', id: 'img-1' }]
  expect(await submit($, `${KOREAN} ---`, { attachments })).toMatchObject({ text: `${KOREAN} ---` })
  expect(s.attachments).toEqual([attachments])
  expect(s.classified).toEqual([])
})

test('a Korean prompt is sent at once as typed, with the instruction and the rules in the context, after the prompt type call only', async ($, on) => {
  const s = world($, on, { types: JSON.stringify({ types: ['research'] }) })
  const result = await submit($, `${KOREAN} +++`)
  expect(result).toMatchObject({ text: KOREAN })
  expect(result).not.toHaveProperty('drop')
  expect(s.others).toEqual([])
  expect(s.classified).toHaveLength(1)
  expect(s.classified[0]?.prompt).toContain(`<prompt>${KOREAN}</prompt>`)
  expect(s.entered).toEqual([KOREAN])
  expect(s.contexts).toEqual([RESEARCH])
  expect(s.filled).toEqual([])
  expect(s.copied).toEqual([])
})

test('a Korean prompt with a discuss type gets no AskUserQuestion line', async ($, on) => {
  const s = world($, on, { types: JSON.stringify({ types: ['discuss'] }) })
  await submit($, `+++ ${KOREAN}`)
  expect(s.entered).toEqual([KOREAN])
  expect(String(s.contexts[0])).toContain('권장안을 고른 기준을 밝힌다.')
  expect(String(s.contexts[0])).not.toContain('AskUserQuestion')
})

test('a Korean prompt with an execute type gets the execute lines', async ($, on) => {
  const s = world($, on, { types: JSON.stringify({ types: ['execute'] }) })
  await submit($, `${KOREAN} +++`)
  expect(String(s.contexts[0])).toContain(EXECUTE_LINE)
})

test('a failed classify call sends the Korean prompt with the common rules only', async ($, on) => {
  const s = world($, on, { types: null })
  await submit($, `${KOREAN} +++`)
  expect(s.entered).toEqual([KOREAN])
  expect(s.contexts).toEqual([COMMON])
  expect(s.classifyLogs).toEqual(['Prompt classify: haiku low · 0ms · failed'])
})

test('a classify call with no known type logs none and sends the common rules only', async ($, on) => {
  const s = world($, on, { types: JSON.stringify({ types: ['plan'] }) })
  await submit($, `${KOREAN} +++`)
  expect(s.entered).toEqual([KOREAN])
  expect(s.contexts).toEqual([COMMON])
  expect(s.classifyLogs).toEqual(['Prompt classify: haiku low · 0ms · none'])
})

test('the classify log row lists the types found', async ($, on) => {
  const s = world($, on, { types: JSON.stringify({ types: ['research', 'execute'] }) })
  await submit($, `${KOREAN} +++`)
  expect(s.classifyLogs).toEqual(['Prompt classify: haiku low · 0ms · research, execute'])
  expect(s.logs).toEqual([])
})

test('each Korean prompt gets its own instruction and nothing is kept for the next submit', async ($, on) => {
  const s = world($, on)
  await submit($, `${KOREAN} +++`)
  await submit($, '짧은 다음 질문 하나만 더 +++')
  expect(s.entered).toEqual([KOREAN, '짧은 다음 질문 하나만 더'])
  expect(s.contexts).toEqual([COMMON, COMMON])
})

test('a prompt without Korean is upgraded like a Korean prompt, after the prompt type call', async ($, on) => {
  const s = world($, on, { types: JSON.stringify({ types: ['research'] }) })
  const result = await submit($, `${LONG} +++`)
  expect(result).toMatchObject({ text: LONG })
  expect(s.others).toEqual([])
  expect(s.classified).toHaveLength(1)
  expect(s.classified[0]?.prompt).toContain(`<prompt>${LONG}</prompt>`)
  expect(s.entered).toEqual([LONG])
  expect(s.contexts).toEqual([RESEARCH])
})

test('the off trigger sends the prompt as it is, with the trigger, without a model call, even when every prompt is upgraded', async ($, on) => {
  const s = world($, on, { extra: { 'skip-silent-trigger': true } })
  const result = await submit($, `${KOREAN} ---`, { turnId: 'turn-1' })
  expect(result).toMatchObject({ text: `${KOREAN} ---` })
  expect(s.classified).toEqual([])
  expect(s.entered).toEqual([`${KOREAN} ---`])
  expect(s.contexts).toEqual([undefined])
})

test('the off trigger sends the prompt without spaces and new lines at both ends', async ($, on) => {
  const s = world($, on, { extra: { 'skip-silent-trigger': true } })
  expect(await submit($, `\n${KOREAN} ---\n `)).toMatchObject({ text: `${KOREAN} ---` })
  expect(s.classified).toEqual([])
  expect(s.entered).toEqual([`${KOREAN} ---`])
  expect(s.contexts).toEqual([undefined])
})

test('the off trigger with the silent trigger removes only the silent trigger, without a model call', async ($, on) => {
  const s = world($, on, { extra: { 'skip-silent-trigger': true } })
  expect(await submit($, `+++ ${KOREAN} ---`)).toMatchObject({ text: `${KOREAN} ---` })
  expect(s.classified).toEqual([])
  expect(s.entered).toEqual([`${KOREAN} ---`])
  expect(s.contexts).toEqual([undefined])
})

test('a prompt through Remote Control is upgraded like one at the composer', async ($, on) => {
  const s = world($, on, { types: JSON.stringify({ types: ['research'] }) })
  expect(await submit($, `${KOREAN} +++`, { origin: { kind: 'bridge' } })).toMatchObject({ text: KOREAN })
  expect(s.classified).toHaveLength(1)
  expect(s.entered).toEqual([KOREAN])
  expect(s.contexts).toEqual([RESEARCH])
})

test('without skip-silent-trigger a prompt without the trigger passes through untouched', async ($, on) => {
  const s = world($, on)
  expect(await submit($, KOREAN)).toMatchObject({ text: KOREAN })
  expect(s.classified).toEqual([])
})

test('skip-silent-trigger upgrades a Korean prompt without the trigger and a short one with the common rules and no classify call', async ($, on) => {
  const s = world($, on, { extra: { 'skip-silent-trigger': true } })
  await submit($, KOREAN)
  expect(s.classified).toHaveLength(1)
  await submit($, '짧은 말')
  expect(s.entered).toEqual([KOREAN, '짧은 말'])
  expect(s.contexts).toEqual([COMMON, COMMON])
  expect(s.classified).toHaveLength(1)
})

test('env.CLAUDE_CODE_ENABLE_TODO_TOOLS set to 1 adds the todo lines to the hard rule, for a long and a short prompt', async ($, on) => {
  const s = world($, on, { extra: { 'skip-silent-trigger': true }, env: { CLAUDE_CODE_ENABLE_TODO_TOOLS: '1' } })
  await submit($, KOREAN)
  await submit($, '짧은 말')
  const rules = `${FLOW_COMMON_RULES}\n${FLOW_TODO_RULES}`
  expect(s.entered).toEqual([KOREAN, '짧은 말'])
  expect(s.contexts).toEqual([ruled(rules), ruled(rules)])
})

test('env.CLAUDE_CODE_ENABLE_TODO_TOOLS with any other value adds no todo line', async ($, on) => {
  const s = world($, on, { extra: { 'skip-silent-trigger': true }, env: { CLAUDE_CODE_ENABLE_TODO_TOOLS: '0' } })
  await submit($, KOREAN)
  expect(s.entered).toEqual([KOREAN])
  expect(s.contexts).toEqual([COMMON])
})

test('models.classify from the settings reaches the classify call and its log row', async ($, on) => {
  const s = world($, on, { extra: { models: { classify: { model: 'sonnet', effort: 'medium' } } } })
  await submit($, `${KOREAN} +++`)
  expect(s.classified.map(c => `${c.model} ${c.effort}`)).toEqual(['sonnet medium'])
  expect(s.classifyLogs[0]).toMatch(/^Prompt classify: sonnet medium · /)
})

test('the removed keys in the settings change nothing', async ($, on) => {
  const removed = {
    'use-rewrite': true,
    'use-questions': true,
    'use-silent-upgrade': false,
    model: 'opus',
    effort: 'high',
    models: { ask: { model: 'opus', effort: 'high' }, rewrite: { model: 'opus', effort: 'high' } },
  }
  const s = world($, on, { extra: removed })
  const result = await submit($, `${KOREAN} +++`)
  expect(result).toMatchObject({ text: KOREAN })
  expect(s.others).toEqual([])
  expect(s.classified.map(c => `${c.model} ${c.effort}`)).toEqual(['haiku low'])
  expect(s.filled).toEqual([])
})
