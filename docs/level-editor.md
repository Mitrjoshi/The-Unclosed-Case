# Level editor

Run `npm run dev` and open [localhost:5173/?editor=true](http://localhost:5173/?editor=true). The office starts lit, with no intro or investigation running. The normal game is available at `/`.

## Authoring

- **Navigate:** Hold the right mouse button for mouse look and `WASD` flight, then release it to select objects. `Q` descends, `E` rises, `Shift` boosts, and the wheel changes flight speed while looking. Middle-drag pans; Alt+left drag orbits around the selection. On a Mac trackpad, Ctrl+drag also flies, and Shift+Alt+left drag pans. Flight has no collisions or gravity. The projection menu has Top, Front and Side views, and **Cutaway** hides ceilings.
- **Select:** Click a mesh or choose an object from the searchable hierarchy. Shift-click to extend the selection. Light and spawn markers can be picked when their overlays are on. The Inspector shows local transforms, world position, dimensions, material slots, and gameplay links.
- **Edit:** Use the gizmo or enter values in the Inspector. Group and duplicate from the hierarchy. Moving a fixture moves its attached light; moving a clue moves its gameplay target. Select a room to change its dimensions or wall thickness. **+ Room** extends the farthest room along the positive Z axis and makes a rear opening for the connection. New rooms expose their origin and opening widths in the Inspector. The office exit, its aperture, and other structural or gameplay-critical objects are protected.
- **Place:** Choose a model, reusable prop, primitive or light in the Asset Library, then click a surface. The **Snap** menu controls snapping, ground placement and optional surface-normal alignment. Choose a material or texture with a mesh selected to apply it to the selected material slot. **Import Asset** copies local GLB, self-contained glTF, PNG, JPEG or WebP into `public/assets/*/imported/`; glTF imports must embed their buffers and images.
- **Replace a model:** Select a model or a visible procedural surface and click **Replace Model** in the Inspector. Pick a GLB/GLTF from the Asset Library or use **Import Model**. The replacement is previewed in the scene until you **Apply** or **Cancel**. **Reset to Original** restores the original artwork while retaining authored object and room settings. Model changes are undoable.
- **Preview:** Use the lighting presets and independent overlays without changing the layout. **Horror** runs individual events and exposes the mandatory timeline and hunt. **Playtest** starts at the authored spawn or a clear, standing-height Perspective camera position. Choose Act I, the Act I finale, or the sealed start of Act II. Collision, horror, invulnerability and flashlight faults can be adjusted for that session. The flashlight has no battery timer; the unlimited option suppresses faults.

During playtesting, click the viewport to capture the mouse. Use the usual gameplay controls or **Stop Playtest** / `Shift+Esc` to return. **Reset Preview** or `Esc` ends a horror preview. Both use temporary scenes and in-memory saves; authored edits and player progress are restored independently. Active preview commands are also available through `window.levelEditor.commands`.

| Shortcut | Action |
| --- | --- |
| `G` / `R` / `S` | Translate / rotate / scale (`S` moves backward during flight) |
| `F` | Frame the selection or active room |
| `Delete` | Delete the selection after confirmation |
| `Ctrl/⌘+D` | Duplicate |
| `Ctrl/⌘+Z` / `Ctrl/⌘+Shift+Z` | Undo / redo |
| `Ctrl/⌘+S` | Save all rooms |
| `Esc` | Cancel placement, clear selection or end a horror preview |

## Layout and saves

`public/layouts/level.json` is the versioned project layout. It is separate from `unclosed-case-save-v1`. Production loads it with the same room builders as the editor.

```json
{
  "version": 1,
  "rooms": {
    "office": { "depth": 6.6, "thickness": 0.18 }
  },
  "objects": {
    "office.chair": { "position": [-3.6, -0.2, -0.8] },
    "placed-example": {
      "kind": "primitive", "asset": "box", "name": "Utility box",
      "room": "maintenance", "category": "Props",
      "position": [0, 0, 16], "rotation": [0, 0, 0], "scale": [0.5, 0.4, 0.5],
      "collision": true,
      "materials": { "all": { "color": "#547169", "roughness": 0.8 } }
    }
  }
}
```

The layout records overrides on stable built-in IDs and complete entries for placed objects. Positions and dimensions are in metres; stored Euler rotations are XYZ in radians (the Inspector uses degrees). Groups reference each other by `parent` ID. A `removed` flag suppresses a built-in prop. The shared validator is in `src/data/levelSchema.js`.

A model override lives under the existing object ID as `replacement`, for example `{"asset":"assets/models/sofa/sofa.glb","fit":"bounds"}`. The default fits artwork to the original bounds and preserves collision, interaction anchors, and linked sound and horror placement. The Inspector can use the asset's source size with the authored object scale, or derive anchors and bounds from the new model. The existing object ID keeps its gameplay bindings even if you rename it.

Door and window opening sizes are separate office settings. Their replacements fit the existing opening and keep the original collision. Full door visuals require separate panel and frame mesh branches (`01_01_0` and `02_02_0`); an arbitrary model can instead skin the working panel inside the original frame. Safe and cabinet models need compatible animated parts to show the original motion. The static replacement option keeps the underlying puzzle and gameplay rig while displaying static artwork.

**Save** writes the active room. **Save All** commits the entire draft, including edits to connected rooms. **Revert to Disk** reloads the saved version; **Export Layout** downloads the current draft, and **Import Layout** replaces the draft as one undoable edit. To move a layout between checkouts, copy any imported assets it references as well. Dev writes are limited to the project layout and approved asset imports; a stale tab cannot overwrite a newer layout.

Rooms are procedural shells rather than a free-form mesh editor. Changing architecture rebuilds the shared scene with cached assets. Texture MiB in the status bar estimates visible image memory from dimensions and mipmaps; it does not measure total GPU allocation.
