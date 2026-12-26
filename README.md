# dsh-cad-workbench

[![CI](https://github.com/Mike-0816/dsh-cad-workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/Mike-0816/dsh-cad-workbench/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Mike-0816/dsh-cad-workbench)](https://github.com/Mike-0816/dsh-cad-workbench/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

CAD helper for DeepSeek Harness agents, distilled from a real 3D-printing modeling session
(pH electrode holder → pH + temperature probe bracket → 50 mL beaker matrix tray → beaker lid).

It gives the agent four host-side tools and one skill:

| Tool | What it does |
|---|---|
| `cad_env` | Which Python / trimesh / numpy is importable here (Windows notes: the Microsoft Store stub, the DSH bundled python). |
| `cad_check` | Dependency-free STL QA: bbox, volume (cm³), surface, watertightness, edge topology, bodies, z-level histogram, cross-section loops at any plane → centre, Ø min–max, area. |
| `cad_render` | Pure-Node software renderer (z-buffer + Lambert): 2×2 PNG sheet — top, front, right, isometric — with optional red section outlines at `sectionZ`. |
| `cad_open_solidworks` | Windows: opens the STL in SolidWorks via COM (launches it if needed), shaded isometric + zoom-to-fit, saves `<name>_SolidWorks.png` and `<name>.SLDPRT`, brings the window to front. |
| skill `cad-workbench` | The playbook: measure → parameterise → build → `cad_check` → `cad_render` → deliver; and the traps learned (invisible taper, straight-cup contact depth, print orientation, break-away supports, SolidWorks graphics-body import, …). |

## Preview

The sheet below was rendered by `cad_render` (pure Node, zero dependencies) from
[`examples/sample_holder.stl`](examples/sample_holder.stl), a tapered cup holder on a Ø76 mm flange
(inner bore Ø47.2 → Ø41 mm, ~4° per side), with `sectionZ: [26]` drawing the red cross-section outlines
on the top view:

![2×2 orthographic and isometric preview rendered by cad_render](docs/sample_preview.png)

Regenerate the STL, run `cad_check`'s underlying QA, and re-render the sheet in one command:

```sh
npm run example
```

## Install

From the DeepSeek Harness plugin manager: add this package as a bundle.

Locally:

```text
plugin_manager install_bundle { "spec": "<path to this folder or npm spec>" }
```

Then enable the bundle if needed and compose. No client code, no configuration, no build step.

## Quick start

1. `cad_env` — find the Python that has trimesh.
2. Write a parameterised `make_part.py` (`P = { ... }`), export `part_v1.stl`.
3. `cad_check` with `planes: [{axis:"z", at: ...}]` — confirm watertight, volume, hole diameters.
4. `cad_render` → open the PNG with the image reader and look at it.
5. `cad_open_solidworks` → the user sees it in SolidWorks.

## Testing

Requires Node.js ≥ 18; no `npm install` step is needed because the tools have zero runtime npm dependencies:

```sh
npm test
```

This runs the mesh/render smoke test (`test/smoke.mjs`) and a packaging guard
(`test/package.test.mjs`) that verifies the `files` whitelist actually ships every local module
imported at runtime (including `skill.js` and `guidance.js`). CI runs both on Node 18/20/22 across
Ubuntu, Windows and macOS, plus `npm pack --dry-run`.

More detail on parameters, verified geometry numbers and limits: [docs/DETAIL.md](docs/DETAIL.md).

## Limits (honest list)

- `cad_check` / `cad_render` are pure Node, work on any OS. They read triangle meshes only; an STL has no units (treated as mm) and no feature tree.
- `cad_open_solidworks` is Windows-only, needs a desktop SolidWorks install and Python `pywin32` (`pip install pywin32`), and imports STL as a graphics body: no feature tree, no smart dimensions. It does not create native features.
- The renderer is a preview (orthographic, no labels). It is meant for "does this look right" checks, not for publication.
- The skill records what worked in one session; treat its numbers (clearances, print advice) as defaults to verify against the user's printer.

## License

MIT
