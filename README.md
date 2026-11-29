<p align="center"><img src="docs/images/icon.png" width="128" alt="Kliv"></p>

<h1 align="center">Kliv</h1>

<p align="center">Shake your mouse, draw around anything on your screen, and ask.<br>
An AI answers right on your screen, points at the real buttons, and walks you through it live.</p>

---

Kliv is a small macOS app that lets an AI work with you the way a friend sitting next to you would. You don't copy
screenshots into a chat or describe where things are: you shake the mouse, circle what you mean, and ask. The answer
appears next to it, pointing at the exact button or field. Ask it to show you how, and Kliv takes its own cursor and
goes step by step, waiting for your okay before each one.

It runs on the AI you already have: [Claude Code](https://claude.com/claude-code), and your own agents.

## What it does

- **Ask about anything on screen.** Shake the mouse (or press `⌃⌥K`), drag a circle around what you mean, right-click,
  type your question. The answer shows next to it.
- **Points at the real thing.** Answers mark the actual button, field or menu, read from the app itself.
- **Shows you, live.** "Show me how to make a new folder in Finder": Kliv's own cursor moves, marks each step, explains
  it, and waits for your okay. It can click and type for you in the background while your own mouse stays yours.
- **Stays out of the way.** A plain click goes through Kliv to the app underneath, and scrolling works as normal, so
  you can switch pages and show it examples while it's open.
- **Calls your agents in.** Switch on any of your named Claude Code sessions (or a Claude Code / Codex session running
  in Terminal or iTerm) and type `/call <name>`: your question goes into that agent's own chat, it works with its own
  memory, and answers back on your screen. `/call kliv` gives Kliv back.
- **Careful by default.** Kliv never sends, pays, deletes or publishes beyond what you asked without asking first, and it
  never changes your System Settings: it points and lets you switch.

<p align="center"><img src="docs/images/settings.png" width="460" alt="Kliv's Settings window"></p>

## How to use it

| Do | What happens |
|---|---|
| Shake the mouse, or press `⌃⌥K` | Kliv opens where your cursor is |
| Drag | Draw around what you mean |
| Click | Goes through to the app under Kliv; Kliv stays open |
| Right-click | Opens the question bar: type, then Return |
| "show me how to …" / "do … for me" | A live guide with Kliv's own cursor |
| `/call max` | Your agent named "Max" answers from now on |
| `/call kliv` | Kliv answers again |
| Escape, or shake again | Close |

## Download

Get **Kliv-…-mac-arm64.zip** from [Releases](https://github.com/safrasdev/kliv/releases), unzip it and move **Kliv** to
Applications. Kliv isn't signed with a paid Apple Developer ID yet, so macOS blocks it the first time. Allow it either way:

- **In System Settings:** double-click Kliv and click **Done** on the warning. Open **System Settings → Privacy &
  Security**, scroll down, click **Open Anyway** next to Kliv and confirm. Kliv Cursor, the small helper Kliv uses for
  live guides, may ask the same once more the first time you run a guide: allow it the same way.
- **In Terminal, all at once:**

  ```sh
  xattr -dr com.apple.quarantine /Applications/Kliv.app
  ```

You need macOS 14 or newer on Apple Silicon, and Claude Code installed and signed in. Or build it yourself:

## Build it

Kliv is built from source. You need:

- macOS 14 or newer on Apple Silicon
- Xcode's command line tools (`xcode-select --install`), for the two small Swift helpers
- Node 24 and pnpm
- Claude Code, installed and signed in (run `claude` once in a terminal)

```sh
git clone https://github.com/safrasdev/kliv
cd kliv
pnpm install
pnpm build:mac
open dist/mac-arm64/Kliv.app
```

Kliv lives in the menu bar (its cursor icon) and opens its Settings window. There, switch on the two permissions
macOS asks for:

- **Screen Recording**, so Kliv can see what you see.
- **Accessibility**, for **Kliv** and for **Kliv Cursor** (the small helper that reads and presses buttons in a live
  guide).

The app you build is signed ad hoc: no Apple account is needed, and macOS opens it because you built it on your own
Mac. macOS ties the permissions to that exact build, so after a rebuild you switch them on again. To keep them across
rebuilds, build with your own signing identity:

```sh
KLIV_SIGN_IDENTITY="Apple Development: you@example.com (TEAMID)" pnpm build:mac
```

## Your agents and `/call`

Settings lists your Claude Code sessions that have a name (give one with `/rename` in Claude Code), plus any Claude Code
or Codex session running right now. Switch one on and give it the name you'll call it by.

When you `/call` it, Kliv puts your question, a screenshot of your screen and where you pointed into the agent's real
chat, and the agent answers with a tiny `kliv` command Kliv installs for it. Kliv reaches the chat through:

- **Terminal or iTerm:** Kliv types the question into the tab the agent runs in (macOS asks once to let Kliv control
  Terminal).
- **Any app that can take a message into a chat:** set a send command in Kliv's settings file
  (`~/Library/Application Support/Kliv/settings.json`), with `{chat}` for the chat's name and `{key}` for a unique id;
  the message comes on stdin:

  ```json
  { "deliver": ["/path/to/send-tool", "--to", "{chat}", "--key", "{key}"] }
  ```

If Kliv can't reach the chat, a copy of the agent's session answers instead (its real session is never touched), and
the answer says so.

## Develop

```sh
pnpm build:helpers   # the two native helpers (Swift)
pnpm dev             # run Kliv from source
pnpm test
pnpm typecheck
pnpm icons           # redraw the logo and icons from the cursor's own shader
```

While you develop (`pnpm dev`), Kliv Cursor trusts any Electron inside this checkout's `node_modules`. Use a built
`Kliv.app` day to day: it only trusts itself.

## Status

Kliv is new (0.1). If something doesn't work on your Mac, please open an issue with what you did and what you saw.
Voice (speaking and hearing) is not in this version yet.

## Made by

[@safrasdev](https://github.com/safrasdev), building with Claude.

## License

MIT, see [LICENSE](LICENSE). Parts of Kliv (the computer-use helper and pieces of the screen layer) come from Orca
(Copyright (c) 2026 Lovecast Inc.), also MIT: see [NOTICE](NOTICE).
