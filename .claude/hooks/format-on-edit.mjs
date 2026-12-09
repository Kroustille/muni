#!/usr/bin/env node
// PostToolUse hook (Edit|Write|MultiEdit): formats the file Claude just changed with the
// repo's own Prettier, so agents never have to run it by hand. Files outside the project,
// unknown types and paths in .prettierignore are left alone. Never fails the tool call.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

let input = "";
for await (const chunk of process.stdin) input += chunk;

try {
  const { tool_input: toolInput = {}, tool_response: toolResponse = {} } = JSON.parse(input);
  const file = toolResponse.filePath ?? toolInput.file_path;
  const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
  const prettier = path.join(root, "node_modules", ".bin", "prettier");
  const rel = file ? path.relative(root, path.resolve(root, file)) : "";
  const insideProject = rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
  if (insideProject && existsSync(path.join(root, rel)) && existsSync(prettier)) {
    spawnSync(prettier, ["--write", "--ignore-unknown", "--log-level", "silent", rel], {
      cwd: root,
      stdio: "ignore",
      timeout: 20_000,
    });
  }
} catch {
  // A formatter hiccup must never block an edit.
}
process.exit(0);
