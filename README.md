# C4-3D

Turns Mermaid C4 diagrams in Markdown files into an interactive 3D view.

## Setup

```
npm install
npm run build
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
