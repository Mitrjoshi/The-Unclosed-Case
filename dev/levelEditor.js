import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, readFile, readdir, realpath, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { MODEL_PATH, TEXTURE_PATH, validateLevel } from "../src/data/levelSchema.js";

const API = "/__level-editor/";
const JSON_LIMIT = 1024 * 1024;
const MODEL_LIMIT = 32 * 1024 * 1024;
const IMAGE_LIMIT = 12 * 1024 * 1024;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const importedPath = /^assets\/(?:models|textures)\/imported\/[\w-]+-[a-f\d-]{36}\.(?:glb|gltf|png|jpe?g|webp)$/;
const contentTypes = {
  ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
};

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sameOrigin(req, url) {
  if (!LOOPBACK.has(url.hostname)) throw new RequestError(403, "The level editor API requires localhost.");
  const origin = req.headers.origin;
  if ((origin && origin !== url.origin) || req.headers["sec-fetch-site"] === "cross-site") {
    throw new RequestError(403, "Editor requests must originate from this Vite page.");
  }
}

function requireType(req, type) {
  if (req.headers["content-type"]?.split(";")[0] !== type) throw new RequestError(415, `Expected ${type}.`);
}

function body(req, limit) {
  return new Promise((resolve, reject) => {
    if (Number(req.headers["content-length"]) > limit) {
      req.resume();
      reject(new RequestError(413, "Upload exceeds the editor size limit."));
      return;
    }
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
      else chunks.length = 0;
    });
    req.on("end", () => {
      if (size > limit) reject(new RequestError(413, "Upload exceeds the editor size limit."));
      else resolve(Buffer.concat(chunks));
    });
    req.on("error", reject);
  });
}

function reply(res, status, data, etag) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (etag) res.setHeader("ETag", etag);
  res.end(JSON.stringify(data));
}

const revision = (bytes) => `"${createHash("sha256").update(bytes).digest("base64url")}"`;

async function scanAssets(directory, relative = "") {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = `${relative}${entry.name}`;
    if (entry.isDirectory() && !entry.name.startsWith(".")) {
      files.push(...await scanAssets(path.join(directory, entry.name), `${name}/`));
    } else if (entry.isFile() && (MODEL_PATH.test(name) || TEXTURE_PATH.test(name))) {
      files.push({ path: name, kind: MODEL_PATH.test(name) ? "model" : "texture" });
    }
  }
  return files;
}

async function assetList(publicRoot) {
  return (await Promise.all(["models", "textures"].map(async (folder) => {
    const relative = `assets/${folder}`;
    const directory = path.join(publicRoot, relative);
    if (await realpath(directory) !== directory) throw new RequestError(403, "Asset directories must be inside public/assets.");
    return scanAssets(directory, `${relative}/`);
  }))).flat().sort((a, b) => a.path.localeCompare(b.path));
}

function verifyModel(bytes, extension) {
  let text;
  if (extension === ".glb") {
    if (bytes.length < 20 || bytes.toString("ascii", 0, 4) !== "glTF" || bytes.readUInt32LE(4) !== 2 ||
        bytes.readUInt32LE(8) !== bytes.length || bytes.toString("ascii", 16, 20) !== "JSON") {
      throw new RequestError(422, "Expected a glTF 2.0 binary model.");
    }
    const jsonEnd = 20 + bytes.readUInt32LE(12);
    if (jsonEnd > bytes.length) throw new RequestError(422, "Invalid GLB JSON chunk.");
    text = bytes.toString("utf8", 20, jsonEnd);
  } else {
    text = bytes.toString("utf8");
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new RequestError(422, "Model JSON is invalid.");
  }
  if (data?.asset?.version !== "2.0" || !Array.isArray(data.scenes)) throw new RequestError(422, "Expected a glTF 2.0 scene.");
  const pending = [data];
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== "object") continue;
    for (const [key, item] of Object.entries(value)) {
      if (key === "uri" && (typeof item !== "string" ||
          !/^data:(?:application\/(?:octet-stream|gltf-buffer)|image\/(?:png|jpeg|webp));base64,[+/=\da-z]+$/i.test(item))) {
        throw new RequestError(422, "Local imports must embed all buffers and images. External URIs are unsupported.");
      }
      if (typeof item === "object") pending.push(item);
    }
  }
}

function verifyImage(bytes, extension) {
  const png = bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const webp = bytes.length >= 16 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if ((extension === ".png" && png) || ([".jpg", ".jpeg"].includes(extension) && jpeg) || (extension === ".webp" && webp)) return;
  throw new RequestError(422, "Image data does not match its extension.");
}

async function importAsset(req, root, url) {
  requireType(req, "application/octet-stream");
  const filename = url.searchParams.get("name") ?? "";
  if (!/^[\w .-]{1,110}$/.test(filename)) throw new RequestError(422, "Use a local filename without a path.");
  const extension = path.extname(filename).toLowerCase();
  const model = [".glb", ".gltf"].includes(extension);
  if (!model && ![".png", ".jpg", ".jpeg", ".webp"].includes(extension)) throw new RequestError(415, "Unsupported asset format.");
  const bytes = await body(req, model ? MODEL_LIMIT : IMAGE_LIMIT);
  if (model) verifyModel(bytes, extension);
  else verifyImage(bytes, extension);
  const relative = `assets/${model ? "models" : "textures"}/imported`;
  const folder = path.join(root, relative);
  if (await realpath(path.dirname(folder)) !== path.dirname(folder)) throw new RequestError(403, "Import directory is outside public/assets.");
  await mkdir(folder, { recursive: true });
  if (await realpath(folder) !== folder) throw new RequestError(403, "Import directory may not be a symlink.");
  const stem = path.basename(filename, path.extname(filename)).replace(/[^\w-]+/g, "-").slice(0, 60) || "asset";
  const name = `${stem}-${randomUUID()}${extension}`;
  await writeFile(path.join(folder, name), bytes, { flag: "wx" });
  return { path: `${relative}/${name}`, kind: model ? "model" : "texture" };
}

async function serveImported(req, res, root, relative) {
  const file = path.join(root, relative);
  const stats = await lstat(file).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!stats?.isFile() || await realpath(file) !== file) return false;
  res.statusCode = 200;
  res.setHeader("Content-Type", contentTypes[path.extname(relative)]);
  res.setHeader("Content-Length", stats.size);
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  if (req.method === "HEAD") res.end();
  else {
    const stream = createReadStream(file);
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  }
  return true;
}

export function levelEditor() {
  return {
    name: "unclosed-case-level-editor",
    apply: "serve",
    config: () => ({ server: { watch: { ignored: ["**/public/layouts/**"] } } }),
    configureServer(server) {
      const base = server.config.base;
      const prefix = `${base.replace(/\/$/, "")}${API}`;
      let writes = Promise.resolve();
      server.middlewares.use(async (req, res, next) => {
        const isAPI = req.url?.startsWith(prefix);
        const relative = req.url?.split("?")[0].slice(base.length) ?? "";
        const isImport = ["GET", "HEAD"].includes(req.method) && req.url?.startsWith(base) && importedPath.test(relative);
        if (!isAPI && !isImport) return next();
        try {
          const host = req.headers.host ?? "";
          const scheme = req.socket.encrypted ? "https" : "http";
          const url = new URL(req.url, `${scheme}://${host}`);
          sameOrigin(req, url);
          const root = await realpath(server.config.publicDir);
          // Vite's public-file index is updated by the watcher. Serve newly
          // imported URLs immediately, including the first thumbnail request.
          if (isImport) {
            if (!await serveImported(req, res, root, relative)) next();
            return;
          }
          const method = req.method;
          const endpoint = url.pathname.slice(prefix.length);
          if (endpoint === "assets" && method === "GET") return reply(res, 200, await assetList(root));
          if (endpoint === "import" && method === "POST") return reply(res, 201, await importAsset(req, root, url));
          if (endpoint !== "layout") throw new RequestError(404, "Unknown editor endpoint.");

          const file = path.join(root, "layouts", "level.json");
          if (!(await lstat(file)).isFile() || await realpath(file) !== file) throw new RequestError(403, "Layout is outside the allowed file.");
          if (method === "GET") {
            const bytes = await readFile(file);
            return reply(res, 200, validateLevel(JSON.parse(bytes)), revision(bytes));
          }
          if (method !== "PUT") throw new RequestError(405, "Use GET or PUT for the layout.");
          requireType(req, "application/json");
          const bytes = await body(req, JSON_LIMIT);
          let layout;
          try {
            const known = new Set((await assetList(root)).map((asset) => asset.path));
            layout = validateLevel(JSON.parse(bytes), known);
          } catch (error) {
            throw new RequestError(422, error.message);
          }
          const commit = writes.then(async () => {
            const current = await readFile(file);
            if (req.headers["if-match"] !== revision(current)) {
              throw new RequestError(409, "The layout on disk changed. Export your edits before reloading the saved layout.");
            }
            const serialized = `${JSON.stringify(layout, null, 2)}\n`;
            const temporary = path.join(path.dirname(file), `.layout-${randomUUID()}.tmp`);
            try {
              await writeFile(temporary, serialized, { flag: "wx" });
              await rename(temporary, file);
            } finally {
              await unlink(temporary).catch((error) => { if (error.code !== "ENOENT") throw error; });
            }
            return revision(serialized);
          });
          writes = commit.catch(() => {});
          return reply(res, 200, layout, await commit);
        } catch (error) {
          if (!error.status) server.config.logger.error(error.stack);
          reply(res, error.status ?? 500, { error: error.status ? error.message : "Editor request failed. See the Vite terminal." });
        }
      });
    },
  };
}
