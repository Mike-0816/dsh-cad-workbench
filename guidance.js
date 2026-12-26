/**
 * One compact system-prompt section (the 100–129 tool-guidance band):
 * CAD/STL work goes through the cad_* tools and the cad-workbench skill.
 */
const SECTION_NAME = 'dsh-cad-workbench:guidance'

const GUIDANCE_TEXT =
  'For 3D modeling / STL / CAD work, load the "cad-workbench" skill first and use its tools instead of ad-hoc shell: ' +
  'cad_check verifies a mesh (watertight, volume, bounding box, z-levels, cross-section diameters), ' +
  'cad_render draws a 2×2 top/front/right/isometric PNG preview (optionally with section outlines), ' +
  'cad_open_solidworks opens an STL in SolidWorks on Windows and saves a properly framed screenshot, ' +
  'cad_env reports which Python/trimesh toolchain is available. ' +
  'Never claim a dimension without a cad_check number behind it, and always look at the rendered PNG before delivering.'

export function registerGuidance(ctx) {
  ctx.systemPrompt.section({
    name: SECTION_NAME,
    order: 116,
    text: () => GUIDANCE_TEXT,
  })
}
