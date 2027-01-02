import { categoryOf } from "./document.js";
import { element } from "./shell.js";
import { CATEGORIES } from "../data/levelSchema.js";
import { visibleInScene } from "../rooms/level.js";

const symbols = { model: "◇", surface: "▧", marker: "⌖", light: "✦", group: "▤", primitive: "□" };
const fixedVisibility = new Set(["fixed", "spawn", "linked"]);

export class Hierarchy {
  constructor(tree) {
    this.tree = tree;
    this.collapsed = new Set(["corridor", "maintenance"]);
  }

  render(level, editor) {
    const scroll = this.tree.scrollTop;
    const term = editor.get("search").value.trim().toLowerCase();
    const { room, selection, doc } = editor;
    const entries = [...level.entries.values()].filter((entry) => !entry.removed)
      .sort((a, b) => a.name.localeCompare(b.name));
    const parentOf = (entry) => doc.layout.objects[entry.id]?.parent ?? level.rootOf(entry.originalParent)?.id;
    const byParent = new Map();
    for (const entry of entries) {
      const parent = parentOf(entry);
      if (parent) {
        if (!byParent.has(parent)) byParent.set(parent, []);
        byParent.get(parent).push(entry);
      }
    }
    const matches = (entry) => !term || `${entry.id} ${entry.name} ${entry.category} ${entry.asset ?? ""}`.toLowerCase().includes(term) ||
      byParent.get(entry.id)?.some(matches);
    this.tree.replaceChildren();
    const collapse = (id, label) => {
      const closed = !term && this.collapsed.has(id);
      const button = element("button", closed ? "▸" : "▾", { "aria-label": `${closed ? "Expand" : "Collapse"} ${label}` });
      button.setAttribute("aria-expanded", !closed);
      button.onclick = () => {
        if (closed) this.collapsed.delete(id);
        else this.collapsed.add(id);
        this.render(level, editor);
      };
      return button;
    };
    const addObject = (entry, depth = 0) => {
      const row = element("div", null, {
        class: `ed-object-row${visibleInScene(entry.object) ? "" : " ed-muted"}`,
        "aria-selected": selection.has(entry.id), role: "treeitem",
      });
      row.style.paddingLeft = `${15 + depth * 13}px`;
      const children = byParent.get(entry.id)?.filter(matches) ?? [];
      if (children.length) row.append(collapse(entry.id, entry.name));
      row.append(element("span", symbols[entry.kind] ?? "·", { class: "ed-kind", "aria-hidden": "true" }));
      const name = element("button", entry.name, { class: "ed-name", title: entry.id, "data-object": entry.id });
      name.onclick = (event) => editor.select(entry.id, event.shiftKey || event.metaKey || event.ctrlKey);
      name.ondblclick = () => editor.focus();
      row.append(name);
      if (!fixedVisibility.has(entry.protection)) {
        const visibility = element("button", entry.visible ? "◉" : "○", {
          title: entry.visible ? "Hide" : "Show", "aria-label": `${entry.visible ? "Hide" : "Show"} ${entry.name}`,
        });
        visibility.onclick = () => editor.patchObject(entry.id, { visible: !entry.visible }, "Change visibility");
        row.append(visibility);
      } else row.append(element("span", "·", { class: "ed-kind", title: "Protected gameplay or architecture" }));
      this.tree.append(row);
      if (term || !this.collapsed.has(entry.id)) for (const child of children) addObject(child, depth + 1);
    };
    for (const [id, data] of Object.entries(level.rooms)) {
      const roomMatch = data.name.toLowerCase().includes(term);
      const items = entries.filter((entry) => entry.room === id && !parentOf(entry) && (roomMatch || matches(entry)));
      if (term && !roomMatch && !items.length) continue;
      const row = element("div", null, { class: "ed-room-row", "aria-selected": room === id && !selection.size });
      const name = element("button", data.name, { class: "ed-name", "data-room": id });
      name.onclick = () => editor.selectRoom(id);
      name.ondblclick = () => editor.focus();
      row.append(collapse(id, data.name), name, element("span", String(entries.filter((entry) => entry.room === id).length), { class: "ed-muted" }));
      this.tree.append(row);
      if (!term && this.collapsed.has(id)) continue;
      for (const category of CATEGORIES) {
        const objects = items.filter((entry) => categoryOf(entry) === category);
        if (!objects.length) continue;
        this.tree.append(element("div", category, { class: "ed-room-category" }));
        for (const entry of objects) addObject(entry);
      }
    }
    if (!this.tree.children.length) this.tree.append(element("p", "No matching objects.", { class: "ed-empty" }));
    this.tree.scrollTop = scroll;
  }
}
