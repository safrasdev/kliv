# Kliv

Shake your mouse anywhere on your Mac, draw around what you mean, and ask. Kliv answers right on your screen: it
points at the real buttons, explains, and when you want, takes its own cursor and shows you step by step, live,
waiting for your okay before each step. Like a friend sitting next to you.

Kliv runs on the AI you already have:

- **Kliv's own AI**: a headless [Claude Code](https://claude.com/claude-code) run (Sonnet, low effort for answers,
  medium for live guides). No API key to paste: it uses your Claude Code sign-in.
- **Your agents**: your named Claude Code sessions (`/rename` in Claude Code), and any Claude Code or Codex session
  running on your Mac, can be connected in Settings and called into
  Kliv with `/call <name>`. It answers from a copy of its own session, so it knows what it was working on, and your
  real session is never touched.

## Use it

| Do | What happens |
|---|---|
| Shake the mouse, or press `⌃⌥K` | Kliv opens where your cursor is |
| Drag | Draw around what you mean |
| Click | Goes through to the app under Kliv (Kliv stays open) |
| Right-click | Open the question bar, type, press Return |
| `/call max` | Your agent named "Max" answers from now on |
| `/call kliv` | Kliv answers again |
| "show me how to …" / "do … for me" | Live guide: Kliv's cursor shows each step and waits for your okay |
| Escape, or shake again | Close |

Kliv never presses Send, Pay, Delete or similar beyond what you asked without asking you first, and it never changes
your System Settings: it points and lets you switch.

## Build it

Kliv is built from source (macOS 14 or newer, Apple Silicon, Xcode command line tools, Node 24, pnpm):

```sh
git clone <this repo> kliv
cd kliv
pnpm install
pnpm build:mac
open dist/mac-arm64/Kliv.app
```

The first time, macOS asks for two permissions (Kliv's Settings window has buttons for both):

- **Screen Recording**: so Kliv can see what you see.
- **Accessibility**: so Kliv can point at real buttons, pass your clicks through and click for you in a guide.
  Grant it to both **Kliv** and **Kliv Cursor**.

Kliv needs Claude Code installed and signed in (`claude` in a terminal once).

macOS ties the two permissions to the exact build when the app is signed ad hoc, so after a rebuild you grant them
again. To keep them, build with your own signing identity: `KLIV_SIGN_IDENTITY="Apple Development: …" pnpm build:mac`.

## Develop

```sh
pnpm build:helpers   # the two small native helpers (Swift)
pnpm dev             # run Kliv from source
pnpm test
pnpm typecheck
```

While you develop (`pnpm dev`), Kliv Cursor trusts any Electron inside this checkout's `node_modules`. Use a built
`Kliv.app` day to day: it only trusts itself.

## License

MIT. Parts of Kliv (the computer-use helper and pieces of the screen layer) come from
Orca (Copyright (c) 2026 Lovecast Inc.), also MIT: see [LICENSE](LICENSE).
