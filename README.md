# dsh-cad-workbench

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

## Limits (honest list)

- `cad_check` / `cad_render` are pure Node, work on any OS. They read triangle meshes only; an STL has no units (treated as mm) and no feature tree.
- `cad_open_solidworks` is Windows-only, needs a desktop SolidWorks install, and imports STL as a graphics body: no feature tree, no smart dimensions. It does not create native features.
- The renderer is a preview (orthographic, no labels). It is meant for "does this look right" checks, not for publication.
- The skill records what worked in one session; treat its numbers (clearances, print advice) as defaults to verify against the user's printer.

## License

MIT
