#!/usr/bin/env node
/** Build the Claude Desktop extension (.mcpb): manifest + dist + prod node_modules + docs. */
import archiver from "archiver";
import { createWriteStream, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { execSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)) + "/..");
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));

const stage = path.join(root, "dist", ".mcpb-stage");
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
writeFileSync(path.join(stage, "package.json"), JSON.stringify({ ...pkg, scripts: {} }, null, 2));
execSync("npm install --omit=dev --no-audit --no-fund --ignore-scripts", { cwd: stage, stdio: "inherit" });

const manifest = {
  manifest_version: 0.2,
  name: "tubealfred-mvp",
  display_name: "TubeAlfred MVP",
  version: pkg.version,
  description:
    "Keyless self-hosted YouTube research MCP server: transcripts, video, channel, search, comments, playlists, related, batches.",
  author: { name: "tubealfred-mvp contributors" },
  server: {
    entrypoint: "dist/index.js",
    mcp_config: { command: "node", args: ["dist/index.js"] },
  },
  license: "MIT",
};

const outPath = path.join(root, "dist", `tubealfred-mvp-${pkg.version}.mcpb`);
const archive = archiver("zip", { zlib: { level: 9 } });
const out = createWriteStream(outPath);
archive.pipe(out);
archive.append(JSON.stringify(manifest, null, 2), { name: "manifest.json" });
archive.file(path.join(root, "package.json"), { name: "package.json" });
archive.directory(path.join(stage, "node_modules"), "node_modules");
archive.directory(path.join(root, "dist"), "dist", (e) =>
  e.name.includes(".mcpb") || e.name.includes(".mcpb-stage") ? false : e
);
archive.directory(path.join(root, "contracts"), "contracts");
archive.directory(path.join(root, "skills"), "skills");
for (const doc of ["README.md", "LICENSE", "AGENTS.md", "CHANGELOG.md"]) {
  archive.file(path.join(root, doc), { name: doc });
}
archive.on("warning", (e) => console.error(`[mcpb] ${e}`));
await archive.finalize();
await new Promise((r) => out.on("close", r));
rmSync(stage, { recursive: true, force: true });
const kb = Math.round((await import("node:fs")).statSync(outPath).size / 1024);
console.log(`mcpb built: ${outPath} (${kb} KB)`);
