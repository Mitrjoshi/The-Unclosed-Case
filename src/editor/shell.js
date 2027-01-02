const icons = {
  move: '<path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3"/>',
  rotate: '<path d="M4 10a8 8 0 1 1 2.5 7.7M4 4v6h6"/>',
  scale: '<path d="M14 3h7v7m0-7-9 9M10 6H4v14h14v-6"/>',
  focus: '<circle cx="12" cy="12" r="4"/><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  play: '<path d="m8 5 12 7-12 7z" fill="currentColor" stroke="none"/>',
  undo: '<path d="m9 5-5 5 5 5m-5-5h10a5 5 0 0 1 0 10"/>',
  redo: '<path d="m15 5 5 5-5 5m5-5H10a5 5 0 0 0 0 10"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">${icons[name]}</svg>`;

export const overlays = {
  grid: "Grid", axes: "Axes", bounds: "Selection bounds", collision: "Colliders", interactions: "Interaction anchors",
  spawn: "Player spawn", door: "Door swing", audio: "Audio sources & paths", lights: "Light helpers",
  ghost: "Apparition anchors", rooms: "Room outlines",
};

export function createShell() {
  const root = document.createElement("main");
  root.className = "editor-root";
  root.innerHTML = `
    <header class="ed-header">
      <div class="ed-brand"><span class="ed-logo">${icon("layers")}</span><div><strong>The Unclosed Case</strong><small>LEVEL EDITOR</small></div></div>
      <div class="ed-file"><span id="ed-dirty" class="ed-dot"></span><span>layouts/level.json</span><small id="ed-save-state">Loading</small></div>
      <div class="ed-actions">
        <button id="ed-save" title="Save the active room">Save</button>
        <button id="ed-save-all" title="Save all rooms · Ctrl/⌘+S">Save All</button>
        <details class="ed-menu"><summary>File ▾</summary><div class="ed-popover">
          <button id="ed-export">Export Layout</button><button id="ed-import">Import Layout</button>
          <button id="ed-revert">Revert to Disk</button>
        </div></details>
        <span class="ed-dev">DEV</span>
      </div>
    </header>
    <nav class="ed-toolbar" aria-label="Editor tools">
      <div class="ed-toolgroup">
        <button id="ed-undo" title="Undo · Ctrl/⌘+Z" aria-label="Undo">${icon("undo")}</button>
        <button id="ed-redo" title="Redo · Ctrl/⌘+Shift+Z" aria-label="Redo">${icon("redo")}</button>
      </div>
      <div class="ed-toolgroup">
        <button data-mode="translate" title="Translate · G" aria-label="Translate">${icon("move")}<kbd>G</kbd></button>
        <button data-mode="rotate" title="Rotate · R" aria-label="Rotate">${icon("rotate")}<kbd>R</kbd></button>
        <button data-mode="scale" title="Scale · S" aria-label="Scale">${icon("scale")}<kbd>S</kbd></button>
        <button id="ed-focus" title="Frame selection · F" aria-label="Focus selection">${icon("focus")}</button>
      </div>
      <div class="ed-toolgroup ed-view-tools">
        <select id="ed-space" aria-label="Transform space"><option value="world">World</option><option value="local">Local</option></select>
        <details class="ed-menu"><summary>Snap ▾</summary><div class="ed-popover ed-fields">
          <label><input id="ed-snap" type="checkbox"> Enable transform snapping</label>
          <label>Move (m) <input id="ed-move-snap" type="number" min="0.01" step="0.05" value="0.25"></label>
          <label>Rotate (°) <input id="ed-rotate-snap" type="number" min="1" step="1" value="15"></label>
          <label>Scale <input id="ed-scale-snap" type="number" min="0.01" step="0.05" value="0.1"></label>
          <label><input id="ed-ground-place" type="checkbox"> Place on ground</label>
          <label><input id="ed-normal-place" type="checkbox"> Align to surface normal</label>
        </div></details>
        <select id="ed-view" aria-label="Viewport projection">
          <option value="perspective">Perspective</option><option value="top">Top</option><option value="front">Front</option><option value="side">Side</option>
        </select>
        <button id="ed-orbit" title="Toggle left-drag orbit · Alt+left drag also orbits">Orbit</button>
        <button id="ed-cutaway" title="Hide ceilings in the editor view">Cutaway</button>
      </div>
      <div class="ed-toolgroup ed-preview-tools">
        <details class="ed-menu"><summary>Overlays ▾</summary><div class="ed-popover ed-fields">
          ${Object.entries(overlays).map(([id, title]) => `<label><input data-overlay="${id}" type="checkbox" ${id === "grid" ? "checked" : ""}> ${title}</label>`).join("")}
        </div></details>
        <select id="ed-lighting" aria-label="Lighting preview">
          <option value="normal">Normal lighting</option><option value="full">Full lighting</option><option value="flicker">Flicker</option>
          <option value="temporary">Temporary blackout</option><option value="permanent">Permanent blackout</option>
          <option value="flashlight">Flashlight only</option>
        </select>
        <button id="ed-horror">Horror</button>
        <button id="ed-play" class="ed-primary">${icon("play")} Playtest</button>
      </div>
    </nav>
    <div class="ed-workspace">
      <aside id="ed-hierarchy-panel" class="ed-panel ed-hierarchy">
        <div class="ed-panel-heading"><h2>Hierarchy</h2><button id="ed-add-room" title="Add a room" aria-label="Add room">+ Room</button><button id="ed-hide-hierarchy" aria-label="Collapse hierarchy">‹</button></div>
        <div class="ed-filter"><input id="ed-search" type="search" placeholder="Search hierarchy…" aria-label="Search hierarchy"></div>
        <div id="ed-tree" class="ed-scroll" aria-label="Scene hierarchy"></div>
        <div class="ed-panel-footer"><button id="ed-group" title="Group selected objects">Group</button><button id="ed-duplicate" title="Duplicate · Ctrl/⌘+D">Duplicate</button><button id="ed-delete" title="Delete selected objects">Delete</button></div>
        <div class="ed-resize ed-resize-left" data-resize="left" title="Resize hierarchy"></div>
      </aside>
      <section id="ed-viewport" class="ed-viewport" aria-label="Level viewport">
        <div class="ed-view-head"><button id="ed-show-hierarchy" aria-label="Expand hierarchy" hidden>☰ Hierarchy</button><span id="ed-view-label">PERSPECTIVE</span><button id="ed-show-inspector" aria-label="Expand inspector" hidden>Inspector ☷</button></div>
        <div id="ed-horror-panel" class="ed-floating" hidden></div>
        <div id="ed-play-panel" class="ed-floating" hidden></div>
        <div class="ed-view-foot">
          <span id="ed-camera-hint" title="Middle drag to pan · Alt+left drag to orbit · wheel with RMB to adjust speed">
            <span>RMB + Mouse — Look</span><span>RMB + WASD — Move</span><span>Q / E — Vertical</span>
            <span>Shift — Boost</span><span>F — Focus</span>
          </span>
          <span id="ed-view-hint" hidden></span><span id="ed-camera-readout"></span>
        </div>
        <div id="ed-error" class="ed-error" role="alert" hidden></div>
      </section>
      <aside id="ed-inspector-panel" class="ed-panel ed-inspector">
        <div class="ed-panel-heading"><h2>Inspector</h2><button id="ed-hide-inspector" aria-label="Collapse inspector">›</button></div>
        <div id="ed-inspector" class="ed-scroll"></div>
        <div class="ed-resize ed-resize-right" data-resize="right" title="Resize inspector"></div>
      </aside>
    </div>
    <section class="ed-panel ed-library" aria-label="Asset library">
      <div class="ed-resize ed-resize-bottom" data-resize="assets" title="Resize asset library"></div>
      <div class="ed-library-head"><h2>Asset Library</h2><div id="ed-asset-filters" class="ed-chips"></div>
        <input id="ed-asset-search" type="search" placeholder="Find an asset…" aria-label="Search assets">
        <button id="ed-import-asset">Import Asset</button><button id="ed-hide-assets" aria-label="Collapse asset library">⌄</button>
      </div>
      <div id="ed-assets" class="ed-asset-list"></div>
    </section>
    <footer class="ed-status"><span><i></i><span id="ed-message" role="status">Loading scene…</span></span><span id="ed-stats" title="Frame and cache statistics"></span></footer>
    <input id="ed-layout-file" type="file" accept=".json,application/json" hidden>
    <input id="ed-asset-file" type="file" accept=".glb,.gltf,.png,.jpg,.jpeg,.webp" hidden>
  `;
  document.body.append(root);
  return { root, get: (id) => root.querySelector(`#ed-${id}`) };
}

export function element(tag, text, attributes = {}) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

export const isTyping = (target) => target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable=false])");
