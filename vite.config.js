import { defineConfig } from "vite";

export default defineConfig(async ({ command, isPreview }) => {
  if (command !== "serve" || isPreview) return {};
  const { levelEditor } = await import("./dev/levelEditor.js");
  return { plugins: [levelEditor()] };
});
