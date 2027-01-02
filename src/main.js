if (import.meta.env.DEV && new URLSearchParams(location.search).get("editor") === "true") {
  await import("./editor/index.js");
} else {
  await import("./game.js");
}
