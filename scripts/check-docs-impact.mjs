import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

export const policy = {
  ui: ["docs/UI_DESIGN_SPEC.md", "README.md", "README.zh-CN.md"],
  generation: ["docs/ARCHITECTURE.md", "docs/DEVELOPMENT.md"],
  settings: ["docs/ARCHITECTURE.md", "docs/DEVELOPMENT.md"],
  "layout-input": ["docs/ARCHITECTURE.md", "README.md", "README.zh-CN.md"],
  tooling: [
    "docs/DEVELOPMENT.md",
    "docs/release.md",
    "README.md",
    "README.zh-CN.md",
  ],
  runtime: ["docs/ARCHITECTURE.md", "docs/DEVELOPMENT.md"],
  release: ["docs/release.md"],
};
const recordPath = "docs/documentation-impact.json";
/** @typedef {{mode: string, type: string, oid: string}} Entry */
/** @typedef {Map<string, Entry>} Tree */
/** @typedef {{sourceFingerprint: string, reason: string}} Assessment */
/** @typedef {{schemaVersion: 1, groups: Record<string, Assessment>}} RecordFile */

/** @param {string} file @returns {keyof typeof policy | null} */
export function classify(file) {
  if (
    /\.md$/i.test(file) ||
    file.startsWith("docs/") ||
    /(?:^|\/)(?:fixtures?|__fixtures__|__tests__|test)\//.test(file) ||
    /\.(?:test|spec)\./.test(file)
  )
    return null;
  if (
    /^src\/(?:App\.|main\.|index\.css|components\/|i18n|translations|hooks\/(?:use.*Modal|usePreviewViewport)|utils\/(?:guidedTour|zoomMath|screenCalibration|i18n|translations))/.test(
      file,
    )
  )
    return "ui";
  if (
    /^src\/(?:utils\/(?:pdf|generation)|hooks\/(?:usePdfGeneration|useFrameProgress|useGenerationReadiness))/.test(
      file,
    )
  )
    return "generation";
  if (file.startsWith("src/store/")) return "settings";
  if (
    /^src\/utils\/(?:layoutMath|textValidation|qrCode|imageLimits|jpegMetadata|pngMetadata)/.test(
      file,
    )
  )
    return "layout-input";
  if (!file.includes("/") || /^(?:scripts\/|\.github\/|\.husky\/)/.test(file))
    return "tooling";
  return "runtime";
}

/** @param {string[]} args @param {string} cwd @param {string | Buffer} [input] @param {boolean} [trim] */
function git(args, cwd, input, trim = true) {
  const output = execFileSync("git", args, {
    cwd,
    input,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
  return trim ? output.trimEnd() : output;
}
/** @param {string} ref @param {string} cwd */
function commit(ref, cwd) {
  return git(
    ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`],
    cwd,
  );
}
/** @param {string | null} ref @param {string} cwd @returns {Tree} */
function tree(ref, cwd) {
  if (ref === null) return new Map();
  return new Map(
    git(["ls-tree", "-rz", "--full-tree", ref], cwd)
      .split("\0")
      .filter(Boolean)
      .map((line) => {
        const tab = line.indexOf("\t");
        const [mode, type, oid] = line.slice(0, tab).split(" ");
        return [line.slice(tab + 1), { mode, type, oid }];
      }),
  );
}
/** Git's --stdin-paths accepts C-quoted paths, not JSON Unicode escapes.
 * @param {string} file
 */
function quoteGitPath(file) {
  return `"${[...Buffer.from(file)]
    .map((byte) =>
      byte >= 32 && byte <= 126 && byte !== 34 && byte !== 92
        ? String.fromCharCode(byte)
        : `\\${byte.toString(8).padStart(3, "0")}`,
    )
    .join("")}"`;
}
/** @param {string} cwd @param {boolean} staged @returns {Tree} */
function localTree(cwd, staged) {
  /** @type {Tree} */
  const result = new Map();
  for (const line of git(["ls-files", "--stage", "-z"], cwd)
    .split("\0")
    .filter(Boolean)) {
    const tab = line.indexOf("\t");
    const [mode, oid, stage] = line.slice(0, tab).split(" ");
    if (stage !== "0")
      throw new Error("Resolve index conflicts before checking documentation.");
    result.set(line.slice(tab + 1), {
      mode,
      type: mode === "160000" ? "commit" : "blob",
      oid,
    });
  }
  if (staged) return result;
  const files = new Set([
    ...result.keys(),
    ...git(["ls-files", "--others", "--exclude-standard", "-z"], cwd)
      .split("\0")
      .filter(Boolean),
  ]);
  const trustMode = git(["config", "--get", "core.filemode"], cwd) === "true";
  /** @type {string[]} */
  const regularFiles = [];
  for (const file of files) {
    const full = path.join(cwd, file);
    let stat;
    try {
      stat = fs.lstatSync(full);
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== "ENOENT")
        throw error;
      result.delete(file);
      continue;
    }
    if (stat.isDirectory())
      throw new Error(
        `Unsupported directory/submodule in working tree: ${file}`,
      );
    const symlink = stat.isSymbolicLink();
    const mode = symlink
      ? "120000"
      : trustMode
        ? stat.mode & 0o111
          ? "100755"
          : "100644"
        : (result.get(file)?.mode ?? "100644");
    const oid = symlink
      ? git(["hash-object", "--stdin"], cwd, fs.readlinkSync(full))
      : "";
    if (!symlink) regularFiles.push(file);
    result.set(file, { mode, type: "blob", oid });
  }
  if (regularFiles.length) {
    // No -w: compute clean-filtered Git IDs without writing objects or the index.
    const ids = git(
      ["hash-object", "--stdin-paths"],
      cwd,
      `${regularFiles.map(quoteGitPath).join("\n")}\n`,
    ).split("\n");
    if (
      ids.length !== regularFiles.length ||
      ids.some((id) => !/^[a-f0-9]{40,64}$/.test(id))
    )
      throw new Error("Git returned an invalid working-tree hash manifest.");
    regularFiles.forEach((file, index) => {
      /** @type {Entry} */ (result.get(file)).oid = ids[index];
    });
  }
  return result;
}
/** @param {Tree} snapshot @param {string} file @param {string} cwd @param {"worktree" | "staged" | "range"} mode @param {string | null} ref */
function read(snapshot, file, cwd, mode, ref) {
  if (!snapshot.has(file)) return null;
  return mode === "worktree"
    ? fs.readFileSync(path.join(cwd, file), "utf8")
    : git(
        ["show", mode === "staged" ? `:${file}` : `${ref}:${file}`],
        cwd,
        undefined,
        false,
      );
}

/** @param {unknown} before @param {unknown} after */
function ordinaryVersionUpdate(before, after) {
  if (
    typeof before !== "string" ||
    typeof after !== "string" ||
    before === after
  )
    return false;
  const version = /^([~^]?)(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
  const previous = version.exec(before);
  return previous !== null && previous[1] === version.exec(after)?.[1];
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** @param {string} before @param {string} after @returns {"tooling" | "release" | null} */
function packageGroup(before, after) {
  const previous = JSON.parse(before);
  const current = JSON.parse(after);
  if (!isObject(previous) || !isObject(current)) return "tooling";
  const { version: oldVersion, ...oldFields } = previous;
  const { version: newVersion, ...newFields } = current;
  if (!isDeepStrictEqual(oldVersion, newVersion))
    return isDeepStrictEqual(oldFields, newFields) ? "release" : "tooling";

  // Undo only recognized updates in the parsed copy. Additions, removals,
  // moves between sections and changes to any other field remain visible.
  for (const field of ["dependencies", "devDependencies"]) {
    const from = oldFields[field];
    const to = newFields[field];
    if (!isObject(from) || !isObject(to)) continue;
    for (const [name, spec] of Object.entries(from)) {
      if (ordinaryVersionUpdate(spec, to[name])) to[name] = spec;
    }
  }
  return isDeepStrictEqual(oldFields, newFields) ? null : "tooling";
}

/**
 * Recognize simple top-level settings and two-space scalar mappings only.
 * Read the entire file so a scalar body cannot masquerade as overrides.
 * @param {string} before @param {string} after
 */
function overrideVersionsOnly(before, after) {
  const oldLines = before.split(/\r?\n/);
  const newLines = after.split(/\r?\n/);
  if (oldLines.length !== newLines.length) return false;
  const seen = new Set();
  let section = "";
  let changed = false;
  // Keep the selector and trailing comment separate from the version.
  // YAML reserves a leading @, so scoped package names need quotes.
  const item =
    /^(?<prefix>  (?!@)(["']?)(?<name>[\w@./][\w@./~^=<>+-]*)\2: +)(["']?)(?<spec>[\w.^~+-]+)\4(?<suffix> *| +#.*)$/;
  for (const [index, line] of oldLines.entries()) {
    const next = newLines[index];
    if (line === next && /^ *(?:#.*)?$/.test(line)) continue;
    const root = /^([A-Za-z][\w-]*):(?: +([\w.]+))?(?: +#.*)? *$/.exec(line);
    if (root) {
      if (line !== next || seen.has(root[1])) return false;
      seen.add(root[1]);
      section = root[2] ? "" : root[1];
      continue;
    }
    const entry = item.exec(line)?.groups;
    if (!section || !entry) return false;
    const key = `${section}:${entry.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    if (line === next) continue;
    const updated = item.exec(next)?.groups;
    if (
      section !== "overrides" ||
      !updated ||
      entry.prefix !== updated.prefix ||
      entry.suffix !== updated.suffix ||
      !ordinaryVersionUpdate(entry.spec, updated.spec)
    )
      return false;
    changed = true;
  }
  return changed;
}

/**
 * Recognize only an indentation-based YAML subset. Unknown syntax fails closed;
 * block scalar bodies and multiline scalars must never become workflow keys.
 * This is deliberately not a general YAML parser.
 * @param {string} content
 * @returns {Map<number, string> | null}
 */
function actionRevisionLines(content) {
  /** @type {{indent: number, key: string}[]} */
  const parents = [];
  const actions = new Map();
  let scalarIndent = Infinity;
  let blockIndent = Infinity;
  for (const [index, line] of content.split("\n").entries()) {
    if (/^\s*(?:#.*)?$/.test(line)) continue;
    const leading = line.match(/^ */)?.[0].length ?? 0;
    if (leading > blockIndent) continue;
    blockIndent = Infinity;
    if (leading > scalarIndent || /\t/.test(line.slice(0, leading + 1)))
      return null;
    while ((parents.at(-1)?.indent ?? -1) >= leading) parents.pop();
    let body = line.slice(leading);
    let indent = leading;
    if (body.startsWith("- ")) {
      parents.push({ indent, key: "[]" });
      indent += 2;
      body = body.slice(2);
    }
    while ((parents.at(-1)?.indent ?? -1) >= indent) parents.pop();
    const mapping = /^([A-Za-z_][A-Za-z0-9_-]*):(?: +(.*))?$/.exec(body);
    if (!mapping) {
      // Single-line plain sequence values (e.g. branches) carry no keys.
      if (indent !== leading && /^[A-Za-z0-9_./*-]+(?: +#.*)?$/.test(body)) {
        scalarIndent = indent;
        continue;
      }
      return null;
    }
    const [, key, raw = ""] = mapping;
    const value = raw.trimEnd();
    if (!value || value.startsWith("#")) {
      parents.push({ indent, key });
      scalarIndent = Infinity;
      continue;
    }
    scalarIndent = indent;
    if (/^[|>][1-9+-]*(?: +#.*)?$/.test(value)) {
      blockIndent = indent;
      continue;
    }
    if (
      /^["']/.test(value) &&
      !/^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*')(?: +#.*)?$/.test(value)
    )
      return null;
    if (/^[!&*?%@`]/.test(value)) return null;
    if (/^[[{]/.test(value) && !/[\]}](?: +#.*)?$/.test(value)) return null;
    const ancestry = parents.map((entry) => entry.key);
    const step =
      ancestry.length === 4 &&
      ancestry[0] === "jobs" &&
      ancestry[2] === "steps" &&
      ancestry[3] === "[]";
    const job = ancestry.length === 2 && ancestry[0] === "jobs";
    if (key !== "uses" || (!step && !job)) continue;
    const pinned =
      /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*)@[a-fA-F0-9]{40}(?: +# +v?\d+(?:\.\d+)*(?:[-+][A-Za-z0-9.-]+)?)?$/.exec(
        value,
      );
    if (pinned)
      actions.set(
        index,
        `${line.slice(0, line.length - raw.length)}${pinned[1]}@<revision>`,
      );
  }
  return actions;
}
/** @param {string} before @param {string} after */
function actionRevisionsOnly(before, after) {
  // Checkout CRLF conversion does not change the workflow's YAML fields.
  before = before.replaceAll("\r\n", "\n");
  after = after.replaceAll("\r\n", "\n");
  const oldActions = actionRevisionLines(before);
  const newActions = actionRevisionLines(after);
  if (!oldActions || !newActions) return false;
  const oldLines = before.split("\n");
  const newLines = after.split("\n");
  return (
    oldLines.length === newLines.length &&
    oldLines.some((line, index) => line !== newLines[index]) &&
    oldLines.every(
      (line, index) =>
        line === newLines[index] ||
        (oldActions.has(index) &&
          oldActions.get(index) === newActions.get(index) &&
          line.match(/@([a-fA-F0-9]{40})/)?.[1] !==
            newLines[index].match(/@([a-fA-F0-9]{40})/)?.[1]),
    )
  );
}
/** @param {string | null} content @returns {RecordFile} */
function records(content) {
  if (content === null) return { schemaVersion: 1, groups: {} };
  const value = JSON.parse(content);
  if (
    !isObject(value) ||
    Object.keys(value).sort().join() !== "groups,schemaVersion" ||
    value.schemaVersion !== 1 ||
    !isObject(value.groups)
  )
    throw new Error("Invalid documentation-impact.json schema.");
  for (const [group, entry] of Object.entries(value.groups)) {
    const e = /** @type {Assessment} */ (entry);
    if (
      !Object.hasOwn(policy, group) ||
      !isObject(e) ||
      Object.keys(e).sort().join() !== "reason,sourceFingerprint" ||
      typeof e.reason !== "string" ||
      e.reason.trim().length < 20 ||
      typeof e.sourceFingerprint !== "string" ||
      !/^[a-f0-9]{64}$/.test(e.sourceFingerprint)
    )
      throw new Error(`Invalid assessment for ${group}.`);
  }
  return /** @type {RecordFile} */ (value);
}

/**
 * Historical records establish freshness only; they never authorize an exception.
 * Keep comparable entries even if an obsolete schema or another entry is invalid,
 * while allowing a malformed historical file to be repaired or removed.
 * @param {string | null} content
 * @returns {Record<string, Partial<Assessment> | null>}
 */
function historicalGroups(content) {
  if (content === null) return {};
  try {
    const value = JSON.parse(content);
    if (
      value?.groups &&
      typeof value.groups === "object" &&
      !Array.isArray(value.groups)
    )
      return value.groups;
  } catch {
    // Strict validation of the current snapshot still requires a valid replacement.
  }
  return {};
}
/** @param {string[]} argv @param {NodeJS.ProcessEnv} env */
function options(argv, env) {
  let mode = "worktree";
  let explicit = false;
  /** @type {string | undefined} */ let base, head, assess, reason;
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (["--worktree", "--staged", "--ci"].includes(flag)) {
      if (explicit) throw new Error("Choose one comparison mode.");
      mode = flag.slice(2);
      explicit = true;
    } else if (["--base", "--head", "--assess", "--reason"].includes(flag)) {
      const value = argv[++i];
      if (!value || value.startsWith("--"))
        throw new Error(`Missing value for ${flag}.`);
      if (flag === "--base" && base === undefined) base = value;
      else if (flag === "--head" && head === undefined) head = value;
      else if (flag === "--assess" && assess === undefined) assess = value;
      else if (flag === "--reason" && reason === undefined) reason = value;
      else throw new Error(`Duplicate option ${flag}.`);
    } else throw new Error(`Unknown option ${flag}.`);
  }
  if (base !== undefined || head !== undefined) {
    if (!base || !head || explicit)
      throw new Error("Use --base and --head together without another mode.");
    mode = "range";
  }
  if (
    (assess !== undefined) !== (reason !== undefined) ||
    (assess &&
      (!Object.hasOwn(policy, assess) ||
        (reason?.trim().length ?? 0) < 20 ||
        !["worktree", "staged"].includes(mode)))
  )
    throw new Error(
      "Assessment requires a known group, a reason of at least 20 characters, and a local mode.",
    );
  if (mode === "ci") {
    if (!env.GITHUB_EVENT_PATH) throw new Error("Missing GITHUB_EVENT_PATH.");
    const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
    if (env.GITHUB_EVENT_NAME === "pull_request") {
      base = event.pull_request?.base?.sha;
      head = event.pull_request?.head?.sha;
    } else if (env.GITHUB_EVENT_NAME === "push") {
      base = event.before;
      head = event.after;
    } else throw new Error("Unsupported or missing CI event name.");
    if (
      typeof base !== "string" ||
      typeof head !== "string" ||
      !/^[a-f0-9]{40}$/.test(base) ||
      !/^[a-f0-9]{40}$/.test(head) ||
      /^0+$/.test(head) ||
      (env.GITHUB_EVENT_NAME === "pull_request" && /^0+$/.test(base))
    )
      throw new Error("Missing or malformed CI commit evidence.");
  }
  return { mode, base, head, assess, reason };
}

/** @param {string[]} [argv] @param {string} [cwd] @param {NodeJS.ProcessEnv} [env] */
export function run(
  argv = process.argv.slice(2),
  cwd = process.cwd(),
  env = process.env,
) {
  const opt = options(argv, env);
  cwd = git(["rev-parse", "--show-toplevel"], cwd);
  const local = opt.mode === "worktree" || opt.mode === "staged";
  let baseRef = local
    ? commit("HEAD", cwd)
    : /^0+$/.test(opt.base ?? "")
      ? null
      : commit(opt.base ?? "", cwd);
  const headRef = local ? null : commit(opt.head ?? "", cwd);
  if (opt.mode === "ci" && env.GITHUB_EVENT_NAME === "pull_request")
    baseRef = git(
      [
        "merge-base",
        /** @type {string} */ (baseRef),
        /** @type {string} */ (headRef),
      ],
      cwd,
    );
  const before = tree(baseRef, cwd);
  const after = local
    ? localTree(cwd, opt.mode === "staged")
    : tree(headRef, cwd);
  const mode = opt.mode === "staged" ? "staged" : local ? "worktree" : "range";
  const baseline = historicalGroups(
    read(before, recordPath, cwd, "range", baseRef),
  );
  const current = records(read(after, recordPath, cwd, mode, headRef));
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
    (file) =>
      JSON.stringify(before.get(file)) !== JSON.stringify(after.get(file)),
  );
  /** @param {string} file */
  const groupFor = (file) => {
    const oldEntry = before.get(file);
    const newEntry = after.get(file);
    if (
      oldEntry?.type !== "blob" ||
      newEntry?.type !== "blob" ||
      oldEntry.mode !== newEntry.mode ||
      !["100644", "100755"].includes(newEntry.mode)
    )
      return classify(file);
    if (file === "pnpm-lock.yaml") return null;
    const workflow = /^\.github\/workflows\/[^/]+\.ya?ml$/.test(file);
    if (file !== "package.json" && file !== "pnpm-workspace.yaml" && !workflow)
      return classify(file);
    const previous = read(before, file, cwd, "range", baseRef) ?? "";
    const current = read(after, file, cwd, mode, headRef) ?? "";
    if (file === "package.json") return packageGroup(previous, current);
    const exempt = workflow ? actionRevisionsOnly : overrideVersionsOnly;
    return exempt(previous, current) ? null : classify(file);
  };
  /** @param {string} group */
  const fingerprint = (group) =>
    createHash("sha256")
      .update(
        JSON.stringify(
          [...after]
            .filter(([file]) =>
              group === "release"
                ? file === "package.json"
                : classify(file) === group,
            )
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([file, e]) => [file, e.mode, e.type, e.oid]),
        ),
      )
      .digest("hex");
  if (opt.assess) {
    // Preserve other worktree entries even when computing a staged source fingerprint.
    const output = records(
      fs.existsSync(path.join(cwd, recordPath))
        ? fs.readFileSync(path.join(cwd, recordPath), "utf8")
        : null,
    );
    output.groups[opt.assess] = {
      sourceFingerprint: fingerprint(opt.assess),
      reason: /** @type {string} */ (opt.reason).trim(),
    };
    fs.mkdirSync(path.join(cwd, "docs"), { recursive: true });
    fs.writeFileSync(
      path.join(cwd, recordPath),
      `${JSON.stringify(output, null, 2)}\n`,
    );
    return `Assessment written for ${opt.assess}.${opt.mode === "staged" ? " Stage docs/documentation-impact.json before checking." : ""}`;
  }
  const affected = new Set(changed.map(groupFor).filter((g) => g !== null));
  const failures = [];
  for (const group of affected) {
    if (
      policy[group].some((doc) => {
        const entry = after.get(doc);
        return (
          entry?.type === "blob" &&
          ["100644", "100755"].includes(entry.mode) &&
          entry.oid !== before.get(doc)?.oid
        );
      })
    )
      continue;
    const entry = current.groups[group];
    const previous = baseline[group];
    if (
      entry &&
      entry.sourceFingerprint === fingerprint(group) &&
      (!previous ||
        entry.sourceFingerprint !== previous.sourceFingerprint ||
        entry.reason !== previous.reason)
    )
      continue;
    failures.push(
      `${group}: update ${policy[group].join(" or ")}, or record a fresh assessment for this source snapshot.`,
    );
  }
  if (failures.length)
    throw new Error(
      `Documentation impact check failed:\n${failures.join("\n")}`,
    );
  return `Documentation impact check passed (${affected.size} affected groups).`;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    console.log(run());
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
