# CAD workbench

A small, dependency-free CAD toolkit for DeepSeek Harness agents: verify an STL numerically, look at
an orthographic preview, and open the file in SolidWorks. It comes with the `cad-workbench` skill that
captures the working method and the geometry traps from a long real session of 3D-printable part design.

## Tools

**cad_check(path, planes?, zHistogram?)** — pure Node STL reader and QA: triangles, bounding box, size,
volume (cm³), surface area (mm²), watertight flag, edge counts (closed / open / non-manifold), connected
bodies, the sorted z-level vertex histogram, and cross-section loops at any plane you name. Each loop
reports its centre, radius range, Ø min–max and area, so you can state a cone's top and bottom diameter
from measurements rather than from the build script.

**cad_render(path, out?, cell?, sectionZ?)** — a tiny z-buffer software renderer writes a 2×2 PNG sheet:
top view (−Z), front view (−Y), right view (+X), isometric. `sectionZ: [12, 30]` overlays the slice
outlines in red on the top view. Works on every OS, no Python needed.

**cad_open_solidworks(path, screenshot?, sldprt?)** — Windows only. Launches SolidWorks if needed,
LoadFile4-STL import, shaded isometric, zoom-to-fit, `SaveBMP` screenshot converted to PNG, a `.SLDPRT`
copy via `SaveAs`, and brings the window to the front. An imported STL is a graphics body: no feature
tree and no smart dimensions — measure with `cad_check` instead.

**cad_env()** — reports python candidates (`py -3.11`, bundled DSH python, `python`) and whether
trimesh / numpy import, plus DSH paths.

## Skill: cad-workbench

Load it for any 3D-modeling task. It summarises the workflow — measure first, one parameterised
`make_part.py`, booleans with trimesh + manifold3d, `cad_check` before claiming a number, `cad_render`
and look before delivering — and the traps that cost the most time:

- a 0.6 mm taper over 30 mm (1.15°/side) is invisible; use 3–5°/side when a visible 倒圆台 is wanted;
- for a straight-walled cup in a cone, contact depth = clearance / tan(angle): a 3° cone stops a
  Ø46.48 cup 10–20 mm below the rim and pushes it away from the stir magnet;
- print orientation: flip the STL about X so the top plate is on the bed; ≤45° cone walls need no support;
- break-away supports in one STL: 0.4 mm membrane + 0.8 mm grid ribs @ 10 mm + 0.2 mm gap + pull tab;
- don't leave a support grid inside a tapered through-hole;
- SolidWorks COM recipes that worked (LoadFile4 with null VARIANT, SaveBMP framing, SaveAs, AppActivate).

## Verification status

- `cad_check` and `cad_render` were exercised on a 5432-triangle beaker-tray STL: watertight, 170.0 cm³,
  130×130×54 mm; slices at z=53.5/40/25 returned Ø≈51.4 / 48.3 / 46.1 mm, matching the designed
  50.4→46.0 mm cone. The 2×2 PNG renderer was inspected (top/前/右/iso, section overlay).
- `cad_open_solidworks` follows the exact COM calls verified in the source session
  (LoadFile4 with a null callout, ViewDisplayShaded, ShowNamedView2("*Isometric",7), ViewZoomtofit2,
  SaveBMP → PNG, Extension.SaveAs → .SLDPRT).

## Limitations

- STL has no units; everything is treated as millimetres.
- The renderer makes preview images only (no text labels, orthographic).
- SolidWorks hand-off is Windows + desktop SolidWorks only, and STL imports stay graphics bodies.
- The skill's clearances and print advice are defaults from one session, not a universal spec.
