# cc-chat-tweaks

Chat tweaks for Claude Code. Each tweak is a mod feature with its own `use-*` switch in your settings.

## Install

```
/plugin install cc-chat-tweaks --marketplace BlueCross7262/cc-chat-tweaks
```

Answer `y` to add the marketplace, then pick a scope.

## Settings

Tool folding, the Edit/Write summary, the answer colours, the session band, the turn log, the session rename and the character count are off until you turn them on. The prompt upgrade is on by default, and it needs no setting to run. Switches live under `ccChatTweaks` in any settings file (`settings.json`, `settings.local.json`, project or user). Tool folding sits in `ccChatTweaks.chat.tool-fold`, the Edit/Write summary in `ccChatTweaks.chat`, the answer colours in `ccChatTweaks.chat.answer-colors`, the session band in `ccChatTweaks.chat.band`, the turn log in `ccChatTweaks.chat.turn-log`, the session rename in `ccChatTweaks.chat.session-rename`, the prompt upgrade in `ccChatTweaks.prompt.prompt-upgrade` and the character count in `ccChatTweaks.prompt.char-count`. A later prompt feature gets its own group under `ccChatTweaks.prompt`. A boolean in a higher-precedence source wins. A key that is absent uses its default.

| Group | Key | Default | Feature |
|---|---|---|---|
| `chat.tool-fold` | `use` | `false` | Fold consecutive tool calls into one line, and shorten the notice of a background task that completed. |
| `chat.tool-fold` | `unfolded-tools` | `["AskUserQuestion", "Skill", "Agent"]` | Option of `use`. The tools that are never folded. Each keeps its own row and ends the run before it. |
| `chat` | `use-edit-summary` | `false` | Draw `Edit` and `Write` calls as one summary line. |
| `chat.answer-colors` | `use` | `false` | Draw the row that holds your answers to Claude's questions in three colours: title, question and answer. |
| `chat.band` | `use` | `false` | Draw one band above the prompt with the session at a glance. |
| `chat.band` | `use-model` | `true` | Option of `use`. Show the model and effort of the last request, as `Opus 5.6 (high)`. |
| `chat.band` | `use-turns` | `true` | Option of `use`. Show the number of prompts you sent at the input or through Remote Control. |
| `chat.band` | `use-turns-total` | `true` | Option of `use-turns`. Show the turn count of the session after the number of prompts, as `12/34`. |
| `chat.band` | `use-elapsed` | `true` | Option of `use`. Show the time since your last prompt, as `hh:mm:ss`. |
| `chat.band` | `use-speed` | `true` | Option of `use`. Show the output speed of the current or last turn. |
| `chat.band` | `use-speed-average` | `true` | Option of `use-speed`. Show the average speed of the session after the speed of the turn, as `125 t/s | 98 t/s`. |
| `chat.band` | `use-turn-cost` | `true` | Option of `use`. Show the cost since your last prompt. |
| `chat.band` | `use-session-cost` | `true` | Option of `use`. Show the cost of the session. |
| `chat.band` | `use-context` | `true` | Option of `use`. Show how full the context window is. |
| `chat.band` | `use-cache` | `true` | Option of `use`. Show the time left on the prompt cache. |
| `chat.band` | `order` | `["model", "turns", "elapsed", "speed", "turn-cost", "session-cost", "context", "cache"]` | Option of `use`. The order of the items. An item that is not in the array goes to the end, in the default order, except `model`, which goes to the front. Unknown names and repeats are left out. |
| `chat.turn-log` | `use` | `false` | Write one JSON line per finished turn with its tokens, cost, time and prompt key. `/turn-log` sums the lines per prompt. |
| `chat.session-rename` | `use` | `false` | Run `/rename` when a main turn ends. |
| `chat.session-rename` | `use-haiku-generated-name` | `false` | Option of `use`. Pass a name that a Haiku call makes from the turn, instead of letting `/rename` make one. |
| `prompt.prompt-upgrade` | `use` | `true` | Send a prompt in any language with an instruction and answer rules added. |
| `prompt.prompt-upgrade` | `skip-silent-trigger` | `true` | Option of `use`. When `true`, the trigger check is skipped and every prompt is upgraded; a prompt shorter than `min-length` gets no prompt type call and only the common rules in the `<hard rule>` block. When `false`, only a prompt with the trigger is upgraded. |
| `prompt.prompt-upgrade` | `skip-hard-rule` | `false` | Option of `use`. When `true`, the instruction has no `<hard rule>` block and no prompt type call is made. |
| `prompt.prompt-upgrade` | `silent-triggers` | `["+++"]` | The trigger texts for the silent upgrade, as an array of strings. |
| `prompt.prompt-upgrade` | `silent-off-triggers` | `["---"]` | The texts that turn the silent upgrade off for one prompt, as an array of strings. The prompt is sent as it is, with the text, without the spaces and new lines at its start and its end. A silent trigger in the same prompt is removed. `[]` turns this off. |
| `prompt.prompt-upgrade` | `min-length` | `10` | Shortest prompt that gets the prompt type call and the type rules, in characters. A shorter prompt gets the common rules only. A character is a grapheme, the unit the character count label uses, and white space at both ends is left out. |
| `prompt.prompt-upgrade` | `models.classify.model`, `models.classify.effort` | `haiku`, `low` | The model and effort of the prompt type call. The model is an alias or a full model id. The effort is `low`, `medium`, `high`, `xhigh` or `max`. |
| `prompt.char-count` | `use` | `false` | Show the number of characters in the prompt box at the right end of the line under it. |

```json
{
  "ccChatTweaks": {
    "chat": {
      "tool-fold": {
        "use": true,
        "unfolded-tools": ["AskUserQuestion", "Skill", "Agent"]
      },
      "use-edit-summary": false,
      "answer-colors": {
        "use": true
      },
      "band": {
        "use": true,
        "use-model": true,
        "use-turns": true,
        "use-turns-total": true,
        "use-elapsed": true,
        "use-speed": true,
        "use-speed-average": true,
        "use-turn-cost": true,
        "use-session-cost": true,
        "use-context": true,
        "use-cache": true,
        "order": ["model", "turns", "elapsed", "speed", "turn-cost", "session-cost", "context", "cache"]
      },
      "turn-log": {
        "use": true
      },
      "session-rename": {
        "use": true,
        "use-haiku-generated-name": false
      }
    },
    "prompt": {
      "prompt-upgrade": {
        "use": true
      },
      "char-count": {
        "use": true
      }
    }
  }
}
```

The tool folding keys are read only from `ccChatTweaks.chat.tool-fold`. The old `ccChatTweaks.chat.use-tool-fold` and `ccChatTweaks.chat.unfolded-tools` have no effect.

The prompt upgrade keys are read only from `ccChatTweaks.prompt.prompt-upgrade`. Keys left in `ccChatTweaks.prompt` or `ccChatTweaks.chat` by an earlier version have no effect, and neither do the old `use-prompt-upgrade` key (now `use`) and the old `silent-trigger` key. The removed keys `use-rewrite`, `use-questions`, `use-silent-upgrade`, `model`, `effort`, `models.ask` and `models.rewrite` are not read either, and doctor does not warn about them, so remove them by hand.

`/tweaks-doctor` writes the new groups with defaults and leaves the old keys where they are, so move your values by hand. If you had `use-tool-fold` set to `true`, folding is off until you set `chat.tool-fold.use`.

## Doctor

```
/tweaks-doctor
```

First it writes every key your user `settings.json` lacks, switches and value keys alike, with its default, so you can see and flip them. It never changes a value that is already there. It leaves a file that is not plain JSON alone and says so.

Then it prints each switch and each value key (`unfolded-tools`, `min-length`, `silent-triggers`, `silent-off-triggers`, `models.classify.model`, `models.classify.effort` and `order`) by its path under `ccChatTweaks`, such as `chat.tool-fold.use`, with its value and the source it came from, the fold counters, the prompt upgrade threshold, the environment and a list of checks. The checks include one warning for each old key `type-model` or `type-effort` found in your settings, because the mod no longer reads them.

## Features

### `chat.tool-fold.use`

Consecutive tool calls with no assistant message between them fold into one line:

```
● Calling 5 times Edit, Read, replace_content … +9 -3
● Called 7 times in 12.4s, thought 5.1s Bash, Edit, Grep, Read … +13 -5
● Calling 9 times Edit, Read, 1 failed … +9 -3
● Called 8 times Bash, Edit, Grep, Read, 1 failed … +2 -1
● Called 7 times Edit, Read, replace_content, 2 failed … +13 -5
● Called 7 times Bash, Edit, Grep, Read, 2 failed … +13 -5
● Called 7 times Bash, Edit, Grep, Read, 2 failed
● Called 7 times Bash, Edit, Grep, Read …
```

- Tool names sort with capital letters first, then lowercase, each from a to z. The line shows the 4 most used tools.
- The order after the names is `N failed`, then `…`, then `+N -M`.
- `N failed` is set off from the names by a comma. A cut list and a list of exactly 4 names look the same in front of `N failed`.
- A `…` is set off by a space, never by a comma. It sits in front of the `+N -M` total whenever the line has one. A cut name list with nothing after it ends with ` …`, as in the last line above. A cut name list followed by `N failed` and no total shows no `…`.
- `in 12.4s` after the count is the time from the start of the first call to the end of the last call in the line. The end of a call is the moment the mod sees it finish. Its start is that moment minus the run time the engine reports for the call, so the time of a permission prompt is not in it. Calls that run at the same time count once. A gap between two calls, such as the model writing the next call, is in the time. The time is left out while the line says `Calling`, and when any call has no reported time.
- `thought 5.1s` is the time the model spent thinking before the calls in the line, added up over its responses. Thinking that comes before a call in the same response counts for that call, also when the call failed.
  - The time runs from the moment the first piece of the thinking arrives to the first piece of anything else. Thinking before that first piece is not in it, so a short thought can show as a few milliseconds.
  - It is left out while the line says `Calling`, and when no thinking was measured for the calls in the line.
  - The thinking of a response without a tool call, of a subagent, and before a call that does not fold is not shown.
  - `in 12.4s` is not changed by it. The thinking between two calls is in both times, and the thinking before the first call is only in `thought`.
- `Calling` with a blinking blue `●` while a call has no result yet. `Called` with a green `●` once every call has finished. The colours follow your theme.
- The `+N -M` total counts the lines changed by `Edit`, `Write` and Serena's `replace_content`, `insert_after_symbol`, `insert_before_symbol` and `replace_symbol_body`. `Edit` and `Write` read the exact diff. The Serena figures come from the call arguments and are approximate: `replace_symbol_body` counts added lines only.
- Every run folds, even a single call: `● Called 1 time Edit … +3 -1`. A failed call folds in too: its row and error text are hidden, and the header adds an orange `N failed` count.
- A call row is not drawn while the model is still writing the call. The folded line appears when the call is stored. A call that is in no run, such as one made by a subagent, stays hidden until it has a result.
- Calls made by subagents are not folded.
- The calls of a resumed session fold the same way, whether `claude --resume` started the session or `/resume` switched to it in a running one.
  - The runs are built again from the transcript, and a prompt or a text from the model ends a run as it did live.
  - Every user row without a tool result counts as a prompt. A notice that came in during a turn, such as a task notification, ends the run there, so the resumed line can be split where the live line was not.
  - The `+N -M` total comes from the stored call results. The call time and the thinking time after the count are left out, because the transcript has neither.
  - Only the newest 4096 entries of the transcript are read. A call older than that is not folded.
- The notice of a background task that completed leaves out the name or command of the task, as in `Background command completed (exit code 0)`. A notice of a task that failed or was stopped keeps its full text. The full transcript (`ctrl+o`) shows every notice in full, and the text the model gets does not change.
- The tools in `unfolded-tools` are never folded. The default is `AskUserQuestion`, `Skill` and `Agent`. Each keeps its own row and ends the run before it.
  - The names are the exact tool names, with the same letter case, such as `Bash` or `mcp__serena__find_symbol`. A name that matches no tool does nothing.
  - Each entry is 1 to 100 characters after trimming. A blank or non-text entry is dropped, a repeated entry counts once, and only the first 50 entries are used.
  - An empty array `[]` means every tool folds. An array with no valid entry uses the default list. The list in the highest-precedence source wins and is not merged with the others.
  - The list is read on every tool call, so a change applies to the next call. Runs already stored keep the grouping they got.
- Rows inside a folded line cannot be opened from the line. Use the full transcript (`ctrl+o`).
- Clicking a folded line for `Grep`, MCP tools and other calls the engine groups can still select the row (a blank line below, an inverted background). The engine draws that, and a plugin cannot turn it off.

### `use-edit-summary`

An `Edit` or `Write` call that is not folded draws as one line. The diff body is hidden until you click the line. Calls fold while `chat.tool-fold.use` is on, so this row shows when that switch is off. A count of zero is left out.

```
● Update(src/app.ts) +3 -1
● Write(notes.md) +12
```

### `chat.answer-colors.use`

The row the engine draws after you answer an `AskUserQuestion` dialog is drawn again with one colour for each zone: a cyan title, a light blue question and an amber answer:

```
● User answered Claude's questions:
  ⎿  · <question> → <answer>
```

- The title and its `●` are `rgb(95,158,160)`, the question with its `·` and `→` is `rgb(143,188,203)` and the answer is `rgb(255,200,100)`. The `⎿` keeps the theme's dim colour.
- A free text response is drawn as `· <response>`, the answer in the answer colour. As in the engine row, the question rows are left out when there is a response and no follow-up.
- The title text follows the engine's: `User asked Claude for more questions` is drawn for a follow-up.
- A dialog you decline is drawn the same way: the `User declined to answer questions` title in the title colour and one line per question, `· <question> (<option> / <option>)`, in the question colour. The lines come from the call input, since the declined row belongs to the call row and not to its result. An aborted call keeps the engine row.
- An answer the dialog filled in by itself after an idle time, an errored call and every other tool keep the engine row.
- The colours are constants in `hooks/answer-view.ts`. They are not settings.

### `chat.band.use`

One band above the prompt shows the session at a glance:

```
 Opus 5.6 (high) | Turn 12/34 | 00:02:05 | 84 t/s | 79 t/s | $0.31 | $4.20 | 42% | 07:12
```

- `Opus 5.6 (high)` is the model and effort of the last request of the main conversation, in cyan. Subagent requests are left out. A change of model or effort shows from the next request on. A model without effort has no brackets, and a model id the plugin does not know is shown as it is. It shows `—` until the first request after the plugin loaded, so also right after `/reload-plugins` or a resume.
- `Turn 12` is the number of prompts you sent at the input or through Remote Control in this session. Notifications, scheduled prompts and prompts of other sessions or plugins do not count. The count is kept in the plugin store under the session id, so after `/reload-plugins` or a resume of the same session your next prompt goes on from the last number. It shows `—` until that prompt. The store keeps the counts of the newest 200 sessions. A session that gets a new id starts at 1. `Turn` and the number are yellow while a turn runs or a subagent of the session is not done, and go back to their usual look after that.
- `/34` is the turn count of the session as Claude Code gives it through `$.session.turns()`. It is read each time the band is drawn and is not stored. It is not shown while the number of prompts shows `—`, or when `use-turns-total` or `use-turns` is off.
- The time after the turn number runs from your last prompt, as `hh:mm:ss`. It counts each second while a turn works and stops at the end of the last turn that followed the prompt, notifications included. It shows `--:--:--` until your first prompt after the plugin loaded.
- The first speed is output tokens per second over the current turn. Each model request is timed from its first text, thinking or tool chunk to its end, less the time of tools the API ran itself (the advisor is one). The requests of a turn are added up. Subagent requests are left out. The value of the last turn stays until the new turn has at least 20 tokens over half a second.
- `79 t/s` is the average speed of the session: the output tokens of all its main turns divided by their output time, so a long turn weighs more than a short one. A request faster than 1000 t/s is left out. The sums are kept in the plugin store under the session id, so the average goes on after `/reload-plugins` or a resume of the same session. The store keeps the sums of the newest 200 sessions, and a session that gets a new id starts over. A turn that ran while the band was off, or before this version, is not in it. It is not shown while the speed shows `—`, or when `use-speed-average` or `use-speed` is off.
- The first cost is what the session spent since your last prompt, the second the session. It takes in every turn, subagent and notification that followed that prompt, and the prompt upgrade of that prompt. A prompt whose start cost could not be read shows `—`. The first cost is green, turns yellow at 50% of the session cost, orange at 100% and red at 200%.
- The percentage is the context window fill. It turns orange at 50% and red at 80%.
- The countdown is the time left on the 1-hour prompt cache since the last answer. The band gets an amber frame 20 minutes before it expires and a red one at 10, and the hourglass and the time take that colour. It shows `…` while a turn runs, `expired` at zero and `--:--` before the first answer.
- A value the session does not have yet shows `—`.
- In the terminal the band is one row while all its items fit. When they do not, it goes to two rows: the first takes as many items as fit, the second the rest. Claude Code keeps five columns at the right for its `[-]` mark, and the band uses two for its padding and two more for the frame of the cache countdown. So the line above, 87 cells without its leading space, is one row from a 96-column window with the frame.
- An item that does not fit in the second row either is cut at the right, so the last items in `order` go first.
- Outside the terminal the band stays one row. Under 52 cells its icons get smaller.
- Each item has its own `use-*` switch, and `order` sets their order. The band is not drawn while a survey holds it, before your first prompt, or when every item is off.
- After you change a switch, run `/reload-plugins`.

### `chat.turn-log.use`

Each finished turn adds one JSON line to a file of its session:

```
{"at":"2026-11-18T21:04:05.009+09:00","sessionId":"…","turnId":"…","agentId":null,"reason":"answer","durationMs":12345,"model":"claude-opus-5-5","inputTokens":10,"outputTokens":812,"cacheReadTokens":40210,"cacheCreationTokens":1530,"costUsd":0.31,"sessionCostUsd":4.2,"contextPercent":42,"promptTurnId":"…"}
```

- The file is `<git dir>/cc-chat-tweaks/turns/<session id>.jsonl`. The git dir is the `.git` folder found from the session's working directory upward. In a linked worktree it is the main repository's `.git`, read from the worktree's `.git` file and its `commondir`. Git does not track it, so it needs no `.gitignore` entry.
- Outside a git repository the file is `~/.claude/cc-chat-tweaks/turns/<session id>.jsonl`.
- `at` is Korea time. `durationMs` is the wall-clock length of the turn. The token fields are the usage the turn reports.
- `costUsd` is what the session spent since the line before, so it takes in subagent and prompt upgrade costs that came between. The first line after the plugin loads has no line before, so it gets the whole cost of this process. `sessionCostUsd` is the cost since this process started: after a resume it starts again from 0, so it is not the cost of the whole session. `contextPercent` is the context window fill.
- A subagent turn gets its own line with its `agentId`. `reason` is `answer`, `aborted`, `refusal` or `error`.
- `promptTurnId` is the `turnId` of the main turn that your last typed prompt started. The turns that follow it share it: its subagent turns and its continuation turns, for example after a Stop hook. A turn that ends before any prompt was seen since the plugin loaded has `null`.
- A value the turn does not have is `null`.
- A file stops growing at 4 MiB, the read and write limit of the plugin file system.
- After you change the switch, run `/reload-plugins`.
- `/turn-log` shows the file of this session as a table: one row per prompt, and a total row. A row joins the lines that share a `promptTurnId`, in the order each prompt first shows. A line with no `promptTurnId` is a row of its own.
  - `at` is the time of the first line of the prompt.
  - `time` is the sum of the main-loop lines' `durationMs`. A subagent's time is inside the main turn that waits for it. A row with subagent lines only takes the sum of those lines.
  - `in`, `out`, `cache r`, `cache w` and `cost` are the sums of the prompt's lines. `runs` is the number of its lines.
  - A value that no line of the row has is `—` and counts as 0 in the total.

### `chat.session-rename.use`

When a main turn ends, the session is renamed with the built-in `/rename`.

- It runs at the same point where the band stops the turn time: on an answer, an interrupt, a refusal or an error.
- A subagent turn does not rename the session.
- With `use-haiku-generated-name` off, `/rename` gets no name and makes one from the conversation itself.
- With `use-haiku-generated-name` on, a Haiku call reads your last prompt and the answer and returns a short name in Korean.
  Code identifiers, file names and commands in the name stay as they are.
  The name ends with a verb in the `-하기` form, such as `밴드 턴 시간 수정하기`, and not with `세션`.
  The name is one phrase: only the first sentence of the reply is kept, and a name longer than 30 characters is cut at the last word that fits.
  A label in front of the name, such as `세션 제목:` or `Title:`, is removed.
  Haiku reads the text you typed, not the instruction of the prompt upgrade.
  If that call fails or returns nothing, `/rename` gets no name.
- The command is queued after the turn hook ends and runs when the session is idle.
- The session is renamed at most once for each prompt you type.
  A turn that ends while a rename still runs does not queue a second one.
  A continuation turn of the same prompt, for example after a Stop hook, does not rename again.
  If the rename fails, the next turn end of the same prompt tries again.
- Each rename costs something on every turn:
  - a `/rename` line in the transcript,
  - a note to the model that names the session,
  - and a model call, either the one inside `/rename` or the Haiku call.
- After you change a switch, run `/reload-plugins`.

### `prompt.prompt-upgrade.use`

A prompt you type at the prompt box or send through Remote Control is sent at once. With the default `skip-silent-trigger` every prompt is upgraded, and one shorter than `min-length` gets the common rules only. With `false` only a prompt that starts or ends with the trigger `+++` is. A prompt that starts or ends with `---` is sent as it is.

- A prompt waits for the prompt type call, up to 5 seconds.
  It is then sent as you typed it, without the silent trigger.
  - The mod attaches an instruction that asks Claude to write a prompt from your text, print it and answer it, and that says it is not an approval to run anything.
  - The common answer rules and the rules for its type follow between `<hard rule>` tags.
    The task list rules join them when `env.CLAUDE_CODE_ENABLE_TODO_TOOLS` is `"1"` in settings.
  - The mod builds the instruction in code, so the rules reach Claude as they are written.
  - The chat, the up arrow history and `/rewind` show your prompt alone.
    Claude still gets the instruction and the rules.
  - With `skip-hard-rule` set to `true`, the prompt type call is skipped and there is no `<hard rule>` block.
- A prompt in any language is upgraded, with or without Korean characters.
- Each upgraded prompt of at least `min-length` characters costs one prompt type call on your plan or API key. The default model is `haiku`. While `skip-hard-rule` is `true`, no prompt type call is made.
- A prompt with an image or another attachment is upgraded like any other, and the attachments go on with it.
- Slash commands, shell commands that start with `!`, and prompts with an `@file` or `@agent` mention pass through unchanged. Pasted material counts toward the length, so a prompt that is only a paste is upgraded like any other.
- `/prompt-upgrade status | threshold <n> | probe on|off|show|clear` shows and tunes the feature.

Details and limits: [docs/prompt-upgrade.md](docs/prompt-upgrade.md). Proof-of-concept results: [docs/prompt-upgrade-poc-results.md](docs/prompt-upgrade-poc-results.md).

### `prompt.char-count.use`

The number of characters in the prompt box shows as a bare number among the dim mode labels at the right end of the line under the prompt box:

```
? for shortcuts                                    focus & 12
```

- A character is one grapheme, the unit you see: `안녕` is 2, `👨‍👩‍👧` is 1 and `é` written as `e` plus a combining accent is 1. Where the runtime has no `Intl.Segmenter`, the count falls back to code points, and those two examples count 5 and 2.
- Spaces and line breaks count.
- The label is left out while the box is empty.
- The count follows each key and paste, a draft the prompt upgrade puts in the box, and text another plugin fills in.
- A prompt that is sent as it is gets the box counted again after it is sent. A prompt that the prompt upgrade holds back keeps the old count until the draft lands in the box.
- The terminal and desktop surfaces draw the mode labels. Other surfaces show no count.
- After you change the switch, run `/reload-plugins`.

## Develop

```
claude --plugin-dir <path to this folder>
claude plugin validate <path to this folder>
claude plugin test <path to this folder>
```

The sources are TypeScript loaded as is, with no build step.

| File | Role |
|---|---|
| `hooks/register.tsx` | The hooks module: the tool-call features and the doctor command. It calls `registerUpgrade(on)`, `registerCharCount(on)` and `registerBand(on)`, and the band's `startBandTick($)` and `completeBand($, e)` from its own `session.start` and `turn.complete` hooks. `$` crosses an import only into a function declaration, so a function that takes `$` from another file is written `function name($) { ... }`, as `recount` in `hooks/char-count.tsx` is. |
| `hooks/upgrade.tsx` | The prompt upgrade hooks and command. |
| `hooks/char-count.tsx` | The character count hooks and `recount`, which the prompt upgrade calls after it fills the box and after a prompt is sent. |
| `hooks/answer-colors.tsx` | `drawAnswer` and `drawDeclined`, which draw the answer row and the declined row in their colours. `register.tsx` calls them from its `ToolResult` and `ToolUse` hooks. |
| `hooks/band.tsx` | The session band: its `turn.step` and `AbovePrompt` hooks, `startBandTick`, `completeBand`, and `startPrompt`, which the `prompt.submit` hook in `hooks/upgrade.tsx` calls first. |
| `hooks/band-logic.ts` | Pure band logic: item order, model name, step timing and speed, cache countdown text and warning colour, rows and icon size by width. |
| `hooks/turn-log.tsx` | The turn log: `logTurn`, which the `turn.complete` hook in `hooks/register.tsx` calls, finds the log folder and adds the line with the prompt key that the hook read before its first wait. `noteUserTurn`, which the `turn.start` hook calls, keeps that key. `turnLogReport` answers `/turn-log`. |
| `hooks/session-rename.ts` | The session rename: `renameSession`, which the `turn.complete` hook in `hooks/register.tsx` calls, queues `/rename`. `noteTurnStart` keeps the last main prompt for the summary. |
| `hooks/turn-log-logic.ts` | Pure turn log logic: `.git` file and `commondir` reading, the file path, Korea time, the cost since the last line, the record, the `/turn-log` table with one row per prompt. |
| `hooks/answer-view.ts` | Pure reading of an `AskUserQuestion` result into a title, rows and a response, and of its call input into the declined lines, and the three colours. |
| `hooks/char-count-logic.ts` | Pure grapheme and code point counting and the label, the count alone. |
| `hooks/upgrade-logic.ts` | Pure gate, flow and parsing logic for the prompt upgrade. |
| `hooks/upgrade-prompts.ts` | The Haiku system prompts for the prompt upgrade. |
| `hooks/settings.ts` | The `use-*` switches, their defaults, their lookup across settings sources and the missing-switch merge. |
| `hooks/doctor.ts` | Pure report building for `/tweaks-doctor`. |
| `hooks/runs.ts` | Pure run bookkeeping: boundaries, pending state, change totals. |
| `hooks/run-store.ts` | The fold records in `$.state`: `foldCall` per call, `foldRun` per run and `foldIndex` for the order. Run changes go through one queue, and each job writes `foldIndex` first, because a dispatch reads `$.state` as of its first read until it writes. Rows never read `foldIndex`, so a new run does not redraw them all. |
| `hooks/edit-counts.ts` | Pure line counting and unified-diff building. |
| `types/index.d.ts` | The `$.state` contract. |

To add a feature, add its key and default to `FLAG_DEFAULTS` and to `flagsOf` in `hooks/settings.ts`, and read the flag in the hook that draws it.

## License

MIT
