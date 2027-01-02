import { builtinObject, CATEGORIES, validateLevel } from "../data/levelSchema.js";

const api = (endpoint) => `${import.meta.env.BASE_URL}__level-editor/${endpoint}`;
export const objectID = () => `placed-${crypto.randomUUID()}`;
export const roomID = () => `room-${crypto.randomUUID()}`;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const roomOf = (id, layout) => layout.objects[id]?.room ?? builtinObject(id, layout.rooms)?.room;

async function request(endpoint, options) {
  const response = await fetch(api(endpoint), options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? `Editor request failed (${response.status}).`);
  return { data, revision: response.headers.get("ETag") };
}

export const projectAssets = async () => (await request("assets")).data;
export const importAsset = async (file) => (await request(`import?name=${encodeURIComponent(file.name)}`, {
  method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file,
})).data;

export class LevelDocument {
  constructor() {
    this.history = [];
    this.redoStack = [];
  }

  get dirty() {
    return this.layout && !same(this.layout, this.saved);
  }

  async read() {
    const { data, revision } = await request("layout");
    return { data: validateLevel(data), revision };
  }

  setDisk({ data, revision }) {
    this.layout = structuredClone(data);
    this.saved = data;
    this.revision = revision;
    this.history.length = this.redoStack.length = 0;
  }

  push(layout, selection, label, previousSelection) {
    const change = { before: this.layout, after: layout, selection, previousSelection, label };
    this.history.push(change);
    if (this.history.length > 80) this.history.shift();
    this.redoStack.length = 0;
    this.layout = layout;
  }

  async save(room) {
    let layout = this.layout;
    if (room) {
      layout = structuredClone(this.saved);
      if (Object.hasOwn(this.layout.rooms, room)) layout.rooms[room] = this.layout.rooms[room];
      else delete layout.rooms[room];
      const ids = new Set([...Object.keys(this.layout.objects), ...Object.keys(this.saved.objects)]);
      for (const id of ids) {
        if (roomOf(id, this.layout) !== room && roomOf(id, this.saved) !== room) continue;
        if (this.layout.objects[id]) layout.objects[id] = this.layout.objects[id];
        else delete layout.objects[id];
      }
      try {
        validateLevel(layout);
      } catch (error) {
        throw new Error(`This change spans rooms. Use Save All. ${error.message}`);
      }
    }
    if (same(layout, this.saved)) return false;
    const { data, revision } = await request("layout", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-Match": this.revision },
      body: JSON.stringify(layout),
    });
    this.saved = data;
    this.revision = revision;
    return true;
  }
}

export function objectPatch(layout, id, values) {
  const patch = layout.objects[id] ??= {};
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete patch[key];
    else patch[key] = value;
  }
  if (!Object.keys(patch).length) delete layout.objects[id];
}

export function categoryOf(entry) {
  return CATEGORIES.includes(entry.category) ? entry.category : "Props";
}
