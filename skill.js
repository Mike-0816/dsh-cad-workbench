/**
 * The `cad-workbench` skill: how to run a 3D-printing modeling session that a
 * user can actually print, distilled from a long real session (pH electrode
 * holder, pH electrode + temperature probe bracket, beaker tray, beaker lid).
 */

const SKILL = {
  name: 'cad-workbench',
  description:
    'Run a parametric CAD / STL 3D-printing session: measure, model with Python (trimesh + manifold3d), verify the mesh numerically (cad_check), render and inspect a preview (cad_render), and hand the file to SolidWorks (cad_open_solidworks).',
  whenToUse:
    'Any request to design, modify, verify or hand off a 3D-printable part, STL mesh, SolidWorks model, bracket, tray, holder, or dimensioned CAD file.',
  source: 'custom',
  invocation: { modelInvocable: true, userInvocable: true },
  content: `# cad-workbench — parametric modeling for 3D printing

This skill is the distilled experience of a real session that iterated pH-electrode holders,
a beaker tray, its print supports and a 50 mL beaker lid with a user who printed every version.

## Tools in this plugin

- \`cad_env\` — which Python / trimesh / manifold3d is available on this machine (windows quirks included).
- \`cad_check\` — parse an STL and report: size, bbox, volume (cm³), surface area, watertightness, edge
  topology, connected bodies, z-level histogram, and cross-section loops at any plane
  (centre, radius/diameter min–max, area). Use \`planes: [{axis:"z", at: 20}, ...]\` to measure hole diameters.
- \`cad_render\` — dependency-free software renderer: 2×2 sheet (top, front, right, isometric) to PNG.
  \`sectionZ: [12, 30]\` overlays the slice outline in red on the top view. Then OPEN the PNG with the
  image reader and look at it — never deliver an image you did not look at.
- \`cad_open_solidworks\` — Windows: opens the STL in SolidWorks (launching it if needed) via COM,
  sets shaded isometric + zoom-to-fit, saves a PNG screenshot (\`*_SolidWorks.png\`) and a \`.SLDPRT\`.
  It also tries to bring the window to the front.

## The loop that works

1. **Measure first.** Ask for caliper numbers and tolerances (hole vs part, clearances). Restate the
   brief in a small table before modeling. If two readings are ambiguous (e.g. "80 mm" = total length
   or hole-centre distance), ask once with concrete numbers instead of guessing.
2. **One parameterised source of truth.** A Python file \`make_<part>.py\` with a \`P = { ... }\` (or
   \`PARAMS\`) dict at the top and every dimension derived from it. Rebuild with one command; export
   \`<part>_vN.stl\`. Bump the version, never silently overwrite the STL the user already printed.
3. **Build from primitives + booleans.** \`trimesh.creation.box / cylinder / extrude_polygon\` plus
   \`trimesh.boolean.union|difference|intersection([...], engine="manifold")\`. Install stack:
   \`pip install trimesh manifold3d shapely numpy\` (matplotlib optional for annotated drawings).
4. **Verify numerically — always.** Right after export: \`cad_check\`; assert watertight, single body,
   expected bbox, expected volume, and slice diameters at the top and bottom of every conical/round feature.
   A number you did not check is a claim you cannot make.
5. **Render + look.** \`cad_render\` (with \`sectionZ\` at key heights) → open the PNG. Check orientation,
   holes at the right place, taper visible, no stray supports. Fix and re-run.
6. **Hand off.** \`cad_open_solidworks\`, then tell the user what changed in a compact table, the file
   paths, print orientation, supports/brim advice, and what you verified.

## Geometry traps learned the hard way

- **Invisible taper.** Ø47.6 → Ø46.4 over 30 mm is 1.15° per side — it *looks* like a straight cylinder.
  When the user asks for a "倒圆台 / paper-cup taper", make it visible: 3–5° per side
  (e.g. Ø48.6 top → Ø45.4 bottom over 30 mm = 3.05°). Then state where the cup contacts the cone.
- **Straight-walled cup in a big cone.** Contact depth d = (D_top − cup_OD)/2 / tan(angle). A 3° cone
  with 1 mm clearance stops the cup ~10–20 mm below the rim. Compute d and tell the user the cup bottom
  height and its distance to the magnet: magnetic stirring needs the cup bottom ~5–8 mm above the magnet.
  If a bolt-on answer: smaller angle (0.8°) = invisible; bigger angle = cup sits high. Report the trade-off
  with numbers instead of silently choosing.
- **Cup bottom.** If the user says "下孔不要到0，下孔也掏空，靠锥形斜坡支撑烧杯", cut the frustum **through**
  (no floor, no tall grid support inside the well). A closed 3 mm floor was wrong for that brief.
- **Supports inside a well.** An integrated support grid inside a cup well is wrong when the well is a
  tapered through-hole (it is nearly self-supporting). Delete the well grid and the pad under the hole;
  keep the support only under the flat bottom of the flipped tray.
- **Print orientation.** Flip STL 180° about X so the top plate sits on the bed (z=0). Cone walls with
  ≤45° overhang from vertical print without support. Flat closed bottoms (bridges) need support.
- **Break-away supports in one STL.** 0.4 mm bottom membrane + 0.8 mm grid ribs @ 10 mm pitch
  (2 mm wide) + 0.2 mm gap to the part; a 26 mm pull tab: the membrane peels, the grid snaps off.
  Slice the part and the support as two closed shells in one STL; turn the slicer's auto-support OFF.
- **Clearances.** 0.3–0.5 mm per side for a printed drop-in fit; 0.2 mm per side for a gentle press;
  measure the real object — nominal "50 mL beaker" can be Ø42 or Ø50; the user's caliper read Ø46.48.
  Add side clearance deliberately and say so (e.g. top Ø48.6 = +1.06 per side).
- **Walls near holes.** Keep ≥1.5–2 mm between a hole and the outer wall; when enlarging a hole,
  reduce the cup's outer wall (2.2 → 1.7 mm) instead of letting the wall vanish.
- **Dovetail / modular tiles.** Tongue on +X +Y, slot on −X −Y with 0.2 mm per-side clearance;
  two identical tiles join without rotation. Wire arches cut into the wall bottom (10×8) let cables pass.

## Python / Windows pitfalls

- On this machine \`python\` may be the Microsoft Store stub. Use the DSH bundled python
  (\`%USERPROFILE%\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe\`) or \`py -3.11\`.
  \`cad_env\` lists candidates.
- \`trimesh.creation.cylinder(radius=..., height=...)\` is along **Z**; rotate it with
  \`trimesh.transformations.rotation_matrix(math.pi/2, [1,0,0])\` to align Y before placing holes.
- \`mesh.contains(points)\` needs **rtree**; \`mesh.section(...).to_planar()\` needs **scipy**. If missing,
  do not fake it — use \`cad_check\` sections (pure Node) or slice vertices by z bands.
- OpenCV \`cv2.imread\` fails on non-ASCII (Chinese) paths — use Pillow or trimesh.
- Text in matplotlib: put "Microsoft YaHei" **first** in \`font.sans-serif\` (matplotlib does not fall
  back across fonts); avoid CJK sub/superscript glyphs that show as tofu; check every rendered PNG by eye.
- After changing a parameter, re-run the build script from the workspace root (relative paths!).

## SolidWorks via COM — what is actually reliable

- Open STL: \`doc = app.LoadFile4(path, "r", $null, [ref]$err)\` (PowerShell) /
  \`app.LoadFile4(path, "r", VARIANT(VT_DISPATCH, None), err)\` (pywin32). \`OpenDoc6\` / \`GetImportFileData\`
  / \`LoadFile4(path,"r",None,err)\` from python fail — pass the VARIANT.
- An STL import is a **graphics body**: \`GetBodies2\` returns nothing, there is no feature tree and
  **smart dimensions cannot be attached**. Do not promise in-SolidWorks dimensioning of an imported STL —
  measure with \`cad_check\` and deliver a dimensioned drawing instead.
- \`doc.ViewDisplayShaded()\`, \`doc.ShowNamedView2("*Isometric", 7)\`, \`doc.ViewZoomtofit2()\` before
  \`doc.SaveBMP(png, w, h)\` gives a well framed screenshot even when the screen viewport is stale.
  On-screen \`ViewZoomtofit2\` / \`ViewZoomto2\` / window-resize may not repaint; tell the user "press F".
- \`doc.Extension.SaveAs(sldprt, 0, 1, $null, [ref]$err, [ref]$warn)\` — same VARIANT-null callout,
  returns $false with err=1 when the target file is open/locked (close it first).
- Bringing the window to front: \`(New-Object -ComObject WScript.Shell).AppActivate($pid)\`; if another
  SolidWorks instance exists, use the right PID, else the old window steals focus.
- The standard template here is \`gb_part.prtdot\`. Direct sketch/extrude automation through late binding
  is brittle (\`FeatureCut4\`/"找不到成员"/rebuild property vs method) — prefer building geometry in
  Python and using SolidWorks only to view / screenshot / save the import.

## Delivering

- Answer with: what changed (table of numbers), one picture, file links (STL / preview / .SLDPRT),
  print notes (orientation, supports, infill %, approximate grams), and the setting names to tweak.
- Say exactly what was checked (e.g. "watertight, single body, 169.8 cm³, Ø50.4→46.0 over 30 mm
  verified by section at z=53.5/40/25") and what is an assumption (e.g. beaker straight-walled Ø46.48).
`,
}

export function registerSkill(ctx) {
  ctx.skills.register(SKILL)
}
