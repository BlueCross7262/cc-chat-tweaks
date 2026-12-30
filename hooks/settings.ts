import { BAND_ITEMS, isBandItem, type BandItem } from './band-logic'

export const SETTINGS_NAMESPACE = 'ccChatTweaks'
export const SETTINGS_SOURCES = ['policy', 'flag', 'local', 'project', 'user'] as const

export const FLAG_DEFAULTS = {
  'use-tool-fold': false,
  'use-edit-summary': false,
  'use-prompt-upgrade': true,
  'skip-silent-trigger': true,
  'skip-hard-rule': false,
  'use-char-count': false,
  'use-answer-colors': false,
  'use-band': false,
  'use-band-model': true,
  'use-band-turns': true,
  'use-band-turns-total': true,
  'use-band-elapsed': true,
  'use-band-speed': true,
  'use-band-speed-average': true,
  'use-band-turn-cost': true,
  'use-band-session-cost': true,
  'use-band-context': true,
  'use-band-cache': true,
  'use-turn-log': false,
  'use-session-rename': false,
  'use-session-rename-haiku-generated-name': false,
} as const

export type FlagKey = keyof typeof FLAG_DEFAULTS

export const CHAT_PATH: readonly string[] = ['chat']
export const TOOL_FOLD_PATH: readonly string[] = ['chat', 'tool-fold']
export const PROMPT_UPGRADE_PATH: readonly string[] = ['prompt', 'prompt-upgrade']
export const CHAR_COUNT_PATH: readonly string[] = ['prompt', 'char-count']
export const ANSWER_COLORS_PATH: readonly string[] = ['chat', 'answer-colors']
export const BAND_PATH: readonly string[] = ['chat', 'band']
export const TURN_LOG_PATH: readonly string[] = ['chat', 'turn-log']
export const SESSION_RENAME_PATH: readonly string[] = ['chat', 'session-rename']

export const FLAG_PATHS: Record<FlagKey, readonly string[]> = {
  'use-tool-fold': TOOL_FOLD_PATH,
  'use-edit-summary': CHAT_PATH,
  'use-prompt-upgrade': PROMPT_UPGRADE_PATH,
  'skip-silent-trigger': PROMPT_UPGRADE_PATH,
  'skip-hard-rule': PROMPT_UPGRADE_PATH,
  'use-char-count': CHAR_COUNT_PATH,
  'use-answer-colors': ANSWER_COLORS_PATH,
  'use-band': BAND_PATH,
  'use-band-model': BAND_PATH,
  'use-band-turns': BAND_PATH,
  'use-band-turns-total': BAND_PATH,
  'use-band-elapsed': BAND_PATH,
  'use-band-speed': BAND_PATH,
  'use-band-speed-average': BAND_PATH,
  'use-band-turn-cost': BAND_PATH,
  'use-band-session-cost': BAND_PATH,
  'use-band-context': BAND_PATH,
  'use-band-cache': BAND_PATH,
  'use-turn-log': TURN_LOG_PATH,
  'use-session-rename': SESSION_RENAME_PATH,
  'use-session-rename-haiku-generated-name': SESSION_RENAME_PATH,
}

const FLAG_PROPS: Partial<Record<FlagKey, string>> = {
  'use-tool-fold': 'use',
  'use-prompt-upgrade': 'use',
  'use-char-count': 'use',
  'use-answer-colors': 'use',
  'use-band': 'use',
  'use-band-model': 'use-model',
  'use-band-turns': 'use-turns',
  'use-band-turns-total': 'use-turns-total',
  'use-band-elapsed': 'use-elapsed',
  'use-band-speed': 'use-speed',
  'use-band-speed-average': 'use-speed-average',
  'use-band-turn-cost': 'use-turn-cost',
  'use-band-session-cost': 'use-session-cost',
  'use-band-context': 'use-context',
  'use-band-cache': 'use-cache',
  'use-turn-log': 'use',
  'use-session-rename': 'use',
  'use-session-rename-haiku-generated-name': 'use-haiku-generated-name',
}

export const propOf = (key: FlagKey): string => FLAG_PROPS[key] ?? key

export const GROUP_PATHS: readonly (readonly string[])[] = [CHAT_PATH, TOOL_FOLD_PATH, PROMPT_UPGRADE_PATH, CHAR_COUNT_PATH, ANSWER_COLORS_PATH, BAND_PATH, TURN_LOG_PATH, SESSION_RENAME_PATH]

export const pathText = (path: readonly string[]): string => [SETTINGS_NAMESPACE, ...path].join('.')

export const OPTION_KEYS: readonly FlagKey[] = [
  'skip-silent-trigger',
  'skip-hard-rule',
  'use-band-model',
  'use-band-turns',
  'use-band-turns-total',
  'use-band-elapsed',
  'use-band-speed',
  'use-band-speed-average',
  'use-band-turn-cost',
  'use-band-session-cost',
  'use-band-context',
  'use-band-cache',
  'use-session-rename-haiku-generated-name',
]

export const isFeatureKey = (key: FlagKey): boolean => !OPTION_KEYS.includes(key)

export type Flags = Record<FlagKey, boolean>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const groupAt = (source: unknown, path: readonly string[]): Record<string, unknown> | undefined => {
  let node: unknown = isRecord(source) ? source[SETTINGS_NAMESPACE] : undefined

  for (const name of path) {
    node = isRecord(node) ? node[name] : undefined
  }

  return isRecord(node) ? node : undefined
}

const groupOf = (source: unknown, key: FlagKey): Record<string, unknown> | undefined =>
  groupAt(source, FLAG_PATHS[key])

const upgradeValueOf = (source: unknown, key: string): unknown => groupAt(source, PROMPT_UPGRADE_PATH)?.[key]

export const isFlagOn = (sources: readonly unknown[], key: FlagKey): boolean => {
  for (const source of sources) {
    const value = groupOf(source, key)?.[propOf(key)]

    if (typeof value === 'boolean') return value
  }

  return FLAG_DEFAULTS[key]
}

export const flagKeys = Object.keys(FLAG_DEFAULTS) as FlagKey[]

export const describeFlags = (
  named: readonly (readonly [string, unknown])[],
): { key: FlagKey; value: boolean; from: string }[] =>
  flagKeys.map(key => {
    const hit = named.find(([, source]) => hasFlag(source, key))

    return {
      key,
      value: isFlagOn(
        named.map(([, source]) => source),
        key,
      ),
      from: hit === undefined ? 'default' : hit[0],
    }
  })

export const DEFAULT_MIN_LENGTH = 10
export const DEFAULT_SILENT_TRIGGERS: readonly string[] = ['+++']
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
export const CALL_NAMES = ['classify'] as const
export type CallName = (typeof CALL_NAMES)[number]
export const MODELS_KEY = 'models'
export const DEFAULT_MODELS: Record<CallName, { model: string; effort: Effort }> = {
  classify: { model: 'haiku', effort: 'low' },
}
export const IGNORED_KEYS = ['type-model', 'type-effort'] as const
export const MIN_LENGTH_KEY = 'min-length'
export const SILENT_TRIGGERS_KEY = 'silent-triggers'
export const MAX_SILENT_TRIGGERS = 10
export const DEFAULT_SILENT_OFF_TRIGGERS: readonly string[] = ['---']
export const SILENT_OFF_TRIGGERS_KEY = 'silent-off-triggers'
export const UNFOLDED_TOOLS_KEY = 'unfolded-tools'
export const DEFAULT_UNFOLDED_TOOLS: readonly string[] = ['AskUserQuestion', 'Skill', 'Agent']
export const MAX_UNFOLDED_TOOLS = 50
export const BAND_ORDER_KEY = 'order'

const EXTRA_DEFAULTS = {
  [MIN_LENGTH_KEY]: DEFAULT_MIN_LENGTH,
  [SILENT_TRIGGERS_KEY]: DEFAULT_SILENT_TRIGGERS,
  [SILENT_OFF_TRIGGERS_KEY]: DEFAULT_SILENT_OFF_TRIGGERS,
  'models.classify.model': DEFAULT_MODELS.classify.model,
  'models.classify.effort': DEFAULT_MODELS.classify.effort,
  [UNFOLDED_TOOLS_KEY]: DEFAULT_UNFOLDED_TOOLS,
  [BAND_ORDER_KEY]: BAND_ITEMS,
} as const

const EXTRA_PATHS: Record<keyof typeof EXTRA_DEFAULTS, readonly string[]> = {
  [MIN_LENGTH_KEY]: PROMPT_UPGRADE_PATH,
  [SILENT_TRIGGERS_KEY]: PROMPT_UPGRADE_PATH,
  [SILENT_OFF_TRIGGERS_KEY]: PROMPT_UPGRADE_PATH,
  'models.classify.model': PROMPT_UPGRADE_PATH,
  'models.classify.effort': PROMPT_UPGRADE_PATH,
  [UNFOLDED_TOOLS_KEY]: TOOL_FOLD_PATH,
  [BAND_ORDER_KEY]: BAND_PATH,
}

export const labelOf = (key: AddedKey): string =>
  isExtraKey(key) ? [...EXTRA_PATHS[key], key].join('.') : [...FLAG_PATHS[key], propOf(key)].join('.')

export type ExtraKey = keyof typeof EXTRA_DEFAULTS

export type AddedKey = FlagKey | ExtraKey

const isExtraKey = (key: AddedKey): key is ExtraKey => key in EXTRA_DEFAULTS

export type SettingValue = boolean | number | string | string[]

const copyOf = (value: number | string | readonly string[]): number | string | string[] =>
  typeof value === 'object' ? [...value] : value

export const defaultOf = (key: AddedKey): SettingValue =>
  isExtraKey(key) ? copyOf(EXTRA_DEFAULTS[key]) : FLAG_DEFAULTS[key]

export const withMissingDefaults = (
  settings: unknown,
): { settings: Record<string, unknown>; added: AddedKey[] } => {
  const root: Record<string, unknown> = isRecord(settings) ? { ...settings } : {}
  const namespace: Record<string, unknown> = isRecord(root[SETTINGS_NAMESPACE])
    ? { ...(root[SETTINGS_NAMESPACE] as Record<string, unknown>) }
    : {}
  const copies = new Set<unknown>([namespace])
  const added: AddedKey[] = []

  const groupIn = (path: readonly string[]): Record<string, unknown> => {
    let node = namespace

    for (const name of path) {
      const child = node[name]

      if (isRecord(child) && copies.has(child)) {
        node = child
      } else {
        const copy: Record<string, unknown> = isRecord(child) ? { ...child } : {}

        copies.add(copy)
        node[name] = copy
        node = copy
      }
    }

    return node
  }

  for (const path of GROUP_PATHS) {
    groupIn(path)
  }

  for (const key of flagKeys) {
    const group = groupIn(FLAG_PATHS[key])

    if (group[propOf(key)] === undefined) {
      group[propOf(key)] = FLAG_DEFAULTS[key]
      added.push(key)
    }
  }

  for (const key of Object.keys(EXTRA_DEFAULTS) as ExtraKey[]) {
    const segments = key.split('.')
    const prop = segments[segments.length - 1] as string
    const group = groupIn([...EXTRA_PATHS[key], ...segments.slice(0, -1)])

    if (group[prop] === undefined) {
      group[prop] = copyOf(EXTRA_DEFAULTS[key])
      added.push(key)
    }
  }

  root[SETTINGS_NAMESPACE] = namespace

  return { settings: root, added }
}

const hasFlag = (source: unknown, key: FlagKey): boolean => typeof groupOf(source, key)?.[propOf(key)] === 'boolean'

export const TODO_TOOLS_ENV = 'CLAUDE_CODE_ENABLE_TODO_TOOLS'

export const todoToolsOf = (sources: readonly unknown[]): boolean => {
  for (const source of sources) {
    const value = isRecord(source) && isRecord(source.env) ? source.env[TODO_TOOLS_ENV] : undefined

    if (typeof value === 'string') return value === '1'
  }

  return false
}

export const minLengthOf = (sources: readonly unknown[]): number | undefined => {
  for (const source of sources) {
    const value = upgradeValueOf(source, MIN_LENGTH_KEY)

    if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10000) return value
  }

  return undefined
}

const triggersOf = (sources: readonly unknown[], key: string, isEmptyAllowed: boolean): string[] | undefined => {
  for (const source of sources) {
    const value = upgradeValueOf(source, key)

    if (!Array.isArray(value)) continue
    if (isEmptyAllowed && value.length === 0) return []
    const triggers = [
      ...new Set(
        value
          .filter((item): item is string => typeof item === 'string')
          .map(item => item.trim())
          .filter(item => item.length >= 1),
      ),
    ].slice(0, MAX_SILENT_TRIGGERS)

    if (triggers.length > 0) return triggers
  }

  return undefined
}

export const silentTriggersOf = (sources: readonly unknown[]): string[] | undefined =>
  triggersOf(sources, SILENT_TRIGGERS_KEY, false)

export const silentOffTriggersOf = (sources: readonly unknown[]): string[] | undefined =>
  triggersOf(sources, SILENT_OFF_TRIGGERS_KEY, true)

export type Effort = (typeof EFFORTS)[number]

const entryAt = (source: unknown, call: CallName): Record<string, unknown> | undefined => {
  const models = upgradeValueOf(source, MODELS_KEY)
  const entry = isRecord(models) ? models[call] : undefined

  return isRecord(entry) ? entry : undefined
}

export const modelIn = (sources: readonly unknown[], call: CallName): string | undefined => {
  for (const source of sources) {
    const value = entryAt(source, call)?.model

    if (typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= 100) return value.trim()
  }

  return undefined
}

export const effortIn = (sources: readonly unknown[], call: CallName): Effort | undefined => {
  for (const source of sources) {
    const value = entryAt(source, call)?.effort

    if (typeof value === 'string' && (EFFORTS as readonly string[]).includes(value.trim())) return value.trim() as Effort
  }

  return undefined
}

export const resolveModel = (sources: readonly unknown[], call: CallName): string =>
  modelIn(sources, call) ?? DEFAULT_MODELS[call].model

export const resolveEffort = (sources: readonly unknown[], call: CallName): Effort =>
  effortIn(sources, call) ?? DEFAULT_MODELS[call].effort

export type IgnoredKey = { key: string; from: string }

export const ignoredKeysOf = (named: readonly (readonly [string, unknown])[]): IgnoredKey[] =>
  named.flatMap(([from, source]) => {
    const group = groupAt(source, PROMPT_UPGRADE_PATH)

    return group === undefined ? [] : IGNORED_KEYS.filter(key => group[key] !== undefined).map(key => ({ key, from }))
  })

export const unfoldedToolsOf = (sources: readonly unknown[]): string[] | undefined => {
  for (const source of sources) {
    const value = groupAt(source, TOOL_FOLD_PATH)?.[UNFOLDED_TOOLS_KEY]

    if (!Array.isArray(value)) continue
    if (value.length === 0) return []
    const tools = [
      ...new Set(
        value
          .filter((item): item is string => typeof item === 'string')
          .map(item => item.trim())
          .filter(item => item.length >= 1 && item.length <= 100),
      ),
    ].slice(0, MAX_UNFOLDED_TOOLS)

    if (tools.length > 0) return tools
  }

  return undefined
}

export const bandOrderOf = (sources: readonly unknown[]): BandItem[] | undefined => {
  for (const source of sources) {
    const value = groupAt(source, BAND_PATH)?.[BAND_ORDER_KEY]

    if (!Array.isArray(value)) continue
    if (value.length === 0) return []
    const items = [
      ...new Set(
        value
          .filter((item): item is string => typeof item === 'string')
          .map(item => item.trim())
          .filter(isBandItem),
      ),
    ]

    if (items.length > 0) return items
  }

  return undefined
}

export type ExtraReport = { key: ExtraKey; value: number | string | string[]; from: string }

type ExtraReader = (sources: readonly unknown[]) => number | string | string[] | undefined

const extraReader = (key: ExtraKey): ExtraReader => {
  switch (key) {
    case MIN_LENGTH_KEY:
      return minLengthOf
    case SILENT_TRIGGERS_KEY:
      return silentTriggersOf
    case SILENT_OFF_TRIGGERS_KEY:
      return silentOffTriggersOf
    case 'models.classify.model':
      return sources => modelIn(sources, 'classify')
    case 'models.classify.effort':
      return sources => effortIn(sources, 'classify')
    case UNFOLDED_TOOLS_KEY:
      return unfoldedToolsOf
    case BAND_ORDER_KEY:
      return bandOrderOf
    default: {
      const unhandled: never = key

      return unhandled
    }
  }
}

export const extraKeys = Object.keys(EXTRA_DEFAULTS) as ExtraKey[]

export const describeExtras = (named: readonly (readonly [string, unknown])[]): ExtraReport[] =>
  extraKeys.map(key => {
    const read = extraReader(key)
    const hit = named.find(([, source]) => read([source]) !== undefined)

    return {
      key,
      value: read(named.map(([, source]) => source)) ?? copyOf(EXTRA_DEFAULTS[key]),
      from: hit === undefined ? 'default' : hit[0],
    }
  })

export const flagsOf = (sources: readonly unknown[]): Flags => ({
  'use-tool-fold': isFlagOn(sources, 'use-tool-fold'),
  'use-edit-summary': isFlagOn(sources, 'use-edit-summary'),
  'use-prompt-upgrade': isFlagOn(sources, 'use-prompt-upgrade'),
  'skip-silent-trigger': isFlagOn(sources, 'skip-silent-trigger'),
  'skip-hard-rule': isFlagOn(sources, 'skip-hard-rule'),
  'use-char-count': isFlagOn(sources, 'use-char-count'),
  'use-answer-colors': isFlagOn(sources, 'use-answer-colors'),
  'use-band': isFlagOn(sources, 'use-band'),
  'use-band-model': isFlagOn(sources, 'use-band-model'),
  'use-band-turns': isFlagOn(sources, 'use-band-turns'),
  'use-band-turns-total': isFlagOn(sources, 'use-band-turns-total'),
  'use-band-elapsed': isFlagOn(sources, 'use-band-elapsed'),
  'use-band-speed': isFlagOn(sources, 'use-band-speed'),
  'use-band-speed-average': isFlagOn(sources, 'use-band-speed-average'),
  'use-band-turn-cost': isFlagOn(sources, 'use-band-turn-cost'),
  'use-band-session-cost': isFlagOn(sources, 'use-band-session-cost'),
  'use-band-context': isFlagOn(sources, 'use-band-context'),
  'use-band-cache': isFlagOn(sources, 'use-band-cache'),
  'use-turn-log': isFlagOn(sources, 'use-turn-log'),
  'use-session-rename': isFlagOn(sources, 'use-session-rename'),
  'use-session-rename-haiku-generated-name': isFlagOn(sources, 'use-session-rename-haiku-generated-name'),
})
