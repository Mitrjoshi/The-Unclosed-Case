import { LOCKED_VISUALS, REPLACEMENT_DEFAULTS } from "../data/levelSchema.js";
import { modelRig } from "../rooms/modelReplacement.js";
import { objectPatch } from "./document.js";
import { element } from "./shell.js";

export class ModelReplacement {
  constructor(editor) {
    this.editor = editor;
    this.request = 0;
  }

  get active() {
    return !!this.entry;
  }

  open(entry) {
    if (!this.editor.editable) return;
    const { library, get } = this.editor;
    this.editor.cancelPlacement();
    this.entry = entry;
    this.settings = { ...REPLACEMENT_DEFAULTS, ...this.editor.doc.layout.objects[entry.id]?.replacement };
    this.previousLibrary = { filter: library.filter, search: library.search.value };
    if (get("assets").hidden) get("hide-assets").click();
    library.search.value = "";
    library.pickModel(true);
    this.form = this.createForm();
    this.editor.refresh();
    this.editor.message(`Choose a GLB or GLTF to replace ${entry.name}.`);
  }

  createForm() {
    const form = element("div", null, { class: "ed-replacement" });
    const { entry, settings } = this;
    const structural = LOCKED_VISUALS.has(entry.id) || entry.kind === "surface";
    const linked = Boolean(entry.link);
    const rig = modelRig(entry.id);
    const checkbox = (label, checked, disabled, onChange) => {
      const row = element("label", null, { class: "ed-inline" });
      const input = element("input", null, { type: "checkbox" });
      input.checked = checked;
      input.disabled = disabled;
      row.append(input, element("span", label));
      form.append(row);
      input.onchange = () => {
        onChange(input.checked);
        this.previewModel();
      };
    };
    const select = (label, options, value, disabled, key) => {
      const row = element("label", null, { class: "ed-field" });
      const input = element("select");
      for (const [value, text] of options) input.append(element("option", text, { value }));
      input.value = value;
      input.disabled = disabled;
      row.append(element("span", label), input);
      form.append(row);
      input.onchange = () => {
        settings[key] = input.value;
        this.previewModel();
      };
    };
    const importButton = element("button", "Import Model…");
    importButton.onclick = () => {
      this.editor.get("asset-file").accept = ".glb,.gltf";
      this.editor.get("asset-file").click();
    };
    form.append(element("p", "Choose a GLB or GLTF from the Asset Library, or import one for this replacement.", { class: "ed-note" }), importButton);
    this.keepName = this.keepPose = true;
    checkbox("Keep object name", true, false, (value) => { this.keepName = value; });
    checkbox("Keep position and rotation", true, structural, (value) => { this.keepPose = value; });
    select("Sizing", [["bounds", "Match existing bounds"], ["scale", "Use source size and object scale"]], settings.fit, structural, "fit");
    checkbox("Keep existing collision bounds", settings.keepCollision, structural, (value) => { settings.keepCollision = value; });
    checkbox("Keep interaction anchors", settings.keepAnchors, !linked, (value) => { settings.keepAnchors = value; });
    checkbox("Keep linked audio and horror placement", settings.keepLinks, !linked, (value) => { settings.keepLinks = value; });
    if (rig) {
      select("Animation", [
        ["compatible", "Preserve animation · compatible model"],
        ["visual", rig === "door" ? "Use as a panel on the existing hinge" : "Keep gameplay rig · static replacement"],
      ], settings.rig, false, "rig");
    }
    form.append(element("p", "The object ID and gameplay links stay with the object.", { class: "ed-note" }));
    this.status = element("p", "Waiting for an asset.", { class: "ed-note", role: "status", "data-model-preview-status": "" });
    form.append(this.status);
    const actions = element("div", null, { class: "ed-inline" });
    this.applyButton = element("button", "Apply", { class: "ed-primary" });
    this.applyButton.disabled = true;
    this.applyButton.onclick = () => this.apply();
    const cancel = element("button", "Cancel");
    cancel.onclick = () => this.close();
    actions.append(this.applyButton, cancel);
    if (this.editor.doc.layout.objects[entry.id]?.replacement) {
      const reset = element("button", "Reset to Original");
      reset.onclick = () => this.reset(entry);
      actions.append(reset);
    }
    form.append(actions);
    return form;
  }

  choose(asset) {
    if (!this.active || (asset.kind !== "model" && asset.kind !== "prop")) return;
    this.asset = asset;
    this.settings.asset = asset.path;
    return this.previewModel();
  }

  values() {
    const values = { replacement: { ...this.settings } };
    if (!this.keepName) values.name = this.asset.name.slice(0, 100);
    if (!this.keepPose) {
      values.position = undefined;
      values.rotation = undefined;
    }
    return values;
  }

  async previewModel() {
    if (!this.active || !this.asset) return;
    const request = ++this.request;
    const { id } = this.entry;
    const label = this.asset.name;
    const draft = structuredClone(this.editor.doc.layout);
    objectPatch(draft, id, this.values());
    this.applyButton.disabled = true;
    this.status.dataset.state = "loading";
    this.status.textContent = `Preparing ${label}…`;
    this.disposePreview();
    try {
      const preview = await this.editor.prepareScene(draft, true);
      if (request !== this.request) {
        preview.world.dispose();
        return;
      }
      this.preview = preview;
      this.editor.view.setCutaway(this.editor.view.cutaway, preview.level);
      this.editor.applyLighting(preview, this.editor.lighting);
      this.editor.frameStatsAt = 0;
      const binding = preview.level.entries.get(id).replacement;
      const details = binding.rigWarning ? `${binding.rigWarning} ` : "";
      const visual = this.settings.rig !== "visual" ? "" : modelRig(id) === "door"
        ? " The original frame, hinge and clearance are retained."
        : " The original rig runs behind the static replacement.";
      this.status.dataset.state = details ? "warning" : "ready";
      this.status.textContent = `${details}Previewing ${label}.${visual}`;
      this.applyButton.disabled = false;
    } catch (error) {
      if (request !== this.request) return;
      this.status.dataset.state = "error";
      this.status.textContent = `${error.message} Choose a compatible model or change the animation option.`;
    }
  }

  apply() {
    if (!this.preview || this.applyButton.disabled || this.editor.busy) return;
    const { id, name } = this.entry;
    const values = this.values();
    this.close();
    return this.editor.patchObject(id, values, `Replace model · ${name}`);
  }

  reset(entry) {
    this.close();
    return this.editor.patchObject(entry.id, { replacement: undefined }, `Reset model · ${entry.name}`);
  }

  disposePreview() {
    if (!this.preview) return;
    this.preview.world.dispose();
    this.preview = null;
    this.editor.renderer.renderLists.dispose();
    if (this.editor.scene) this.editor.scene.world.shadowsDirty = true;
  }

  close(refresh = true) {
    if (!this.active) return;
    this.request++;
    this.disposePreview();
    this.entry = this.asset = null;
    const { library } = this.editor;
    library.filter = this.previousLibrary.filter;
    library.search.value = this.previousLibrary.search;
    library.pickModel(false);
    this.editor.get("asset-file").accept = ".glb,.gltf,.png,.jpg,.jpeg,.webp";
    if (refresh) this.editor.refresh();
    this.editor.message("Model replacement closed.");
  }
}
