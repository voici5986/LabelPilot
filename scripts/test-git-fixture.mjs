import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** @param {string} cwd @param {...string} args */
export function git(cwd, ...args) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}

/** @param {string} cwd @param {string} file @param {string} content */
export function write(cwd, file, content) {
  fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
  fs.writeFileSync(path.join(cwd, file), content);
}

/** @param {string} prefix */
export function createTempGitRepo(prefix) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  git(cwd, "init", "-q");
  return cwd;
}

/** @param {string[]} directories */
export function removeTempDirectories(directories) {
  for (const directory of directories.splice(0))
    fs.rmSync(directory, { recursive: true, force: true });
}
