# C4-3D

[![CI](https://github.com/vjself/c4-3d/actions/workflows/ci.yml/badge.svg)](https://github.com/vjself/c4-3d/actions/workflows/ci.yml)

A command-line tool that turns [Mermaid C4](https://mermaid.js.org/syntax/c4.html) diagrams in Markdown files into an interactive 3D view, and checks them for consistency.

**[Try the live demo](https://vjself.github.io/c4-3d/)**: a small made-up online shop, with a step-by-step story.

[![The Online Shop example in C4-3D: the system on top, and its containers on a floor below it](docs/screenshot.png)](https://vjself.github.io/c4-3d/)

## Why

The [C4 model](https://c4model.com) describes software at four levels: context, containers, components and code. Teams that keep architecture as code often write each level as a separate Mermaid diagram in their docs. It is then hard to see how the levels fit together, and easy for them to drift apart.

C4-3D reads all those diagrams at once and:

- **stacks the levels in 3D.** Each box sits above what is inside it, so you can open a system, then a container, and follow a link across levels.
- **joins the same thing drawn in several files**, even under different aliases. When it isn't sure, it asks.
- **checks the diagrams against each other**: links a lower level adds or leaves out, elements with no links or no description. `c4-3d check` can fail a CI job.
- **plays `C4Dynamic` diagrams as stories**, one step at a time.
- **keeps your docs private.** The view runs only on your computer, and an export is one HTML file you choose who to share with.

It reads `C4Context`, `C4Container`, `C4Component` and `C4Dynamic` blocks from any Markdown file. For example:

````markdown
```mermaid
C4Container
title Online Shop — Containers
Person(shopper, "Shopper")
System_Boundary(shop, "Online Shop") {
  Container(web, "Web Store", "React")
  Container(api, "Shop API", "Node.js")
  ContainerDb(db, "Orders Database", "PostgreSQL")
}
Rel(shopper, web, "Shops using", "HTTPS")
Rel(web, api, "Calls", "JSON/HTTPS")
Rel(api, db, "Reads and writes", "SQL")
```
````

The full example is in [`examples/story-example.md`](examples/story-example.md).

## Install

You need Node.js 22 or later. Run it straight from GitHub, with no install:

```
npx github:vjself/c4-3d docs/  # any folder of Markdown files with Mermaid C4 diagrams
```

The first run builds the command, so it takes longer than later runs. To try it on a made-up example, clone the repo and run it on `examples/`.

To keep the `c4-3d` command on your computer, install it from a clone (`npm install -g github:…` does not work, because of an npm bug with global installs that need a build).

From a clone:

```
npm install     # also builds the command
npm link        # optional: makes the c4-3d command available everywhere
```

Without `npm link`, run `node dist/cli/c4-3d.js` instead of `c4-3d`.

## Command

```
c4-3d docs/                     open docs/ in 3D; updates when you save a file
c4-3d check docs/               list errors, checks and possible duplicates
c4-3d check --strict docs/      also fail on warnings (for CI)
c4-3d stats docs/ --top 10      the elements with the most links
c4-3d export docs/ -o model.html
                                one HTML file that opens without this tool
```

Run `c4-3d --help` for every option. The `open` view serves only to this computer (127.0.0.1).

`check` exits with 1 on errors, so it can fail a CI job.

An exported file contains your diagrams. Share it only with people who may see them.

## In the 3D view

| | Mouse or trackpad | Keyboard |
|---|---|---|
| Turn | drag | Q E, Shift+← → |
| Tilt | drag | Shift+↑ ↓ |
| Move | right-drag, Shift+drag | arrows, WASD |
| Zoom | scroll, pinch | + − |
| Fit everything | Fit button | F |

Click a box to see its details; double-click to look inside it. Search with `/`. The Key button shows these controls too.

When the same thing seems to be drawn in two files under different names, the view asks whether to combine them. Save your answers as `c4-3d.json` beside your Markdown; the command reads it from there.

## Working on the 3D view

The view only runs inside the command; there is no separate web app. To work on it with hot reload:

```
c4-3d open docs/ --port 4173 --no-open    # supplies the files
npm run dev                               # Vite passes api/ to the command
```

Set `C4_API` to use a different address for the command.

## Folders

| Folder | What is in it |
|---|---|
| `src/core` | Reading, joining and checking diagrams. No browser code, so the command and the view share it. |
| `src/layout` | Where each box goes in 3D |
| `src/app` | The 3D view the command serves: scene, panels, state |
| `src/cli` | The `c4-3d` command |
| `examples` | A made-up example with a story |
| `tests` | Tests (`npm test`) |

## License

MIT. See `LICENSE`.
