import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { run } from "./check-docs-impact.mjs";
import {
  createTempGitRepo,
  git,
  removeTempDirectories,
  write,
} from "./test-git-fixture.mjs";

/** @type {string[]} */
const temporaryDirectories = [];
const explanation =
  "Internal cleanup preserves the documented external behavior.";
const recordPath = "docs/documentation-impact.json";
const manifest = {
  version: "1.0.0",
  packageManager: "pnpm@12.0.0",
  engines: { node: ">=24", pnpm: ">=12" },
  scripts: { test: "vitest" },
  dependencies: { app: "^1.0.0", fixed: "1.0.0" },
  devDependencies: { test: "~1.0.0" },
};
const upgraded = {
  ...manifest,
  dependencies: { fixed: "1.1.0", app: "^2.0.0" },
  devDependencies: { test: "~1.0.1" },
};
const workspace = `allowBuilds:
  esbuild: true
minimumReleaseAge: 60
overrides:
  "workbox-build>glob": "15.0.3"
  other: ^1.0.0
  '@scope/tool': ~2.0.0 # scoped
`;
/** @param {string} cwd */
function save(cwd) {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-qm", "fixture");
  return git(cwd, "rev-parse", "HEAD");
}
function fixture() {
  const cwd = createTempGitRepo("labelpilot docs impact ");
  temporaryDirectories.push(cwd);
  git(cwd, "config", "user.email", "fixture@example.invalid");
  git(cwd, "config", "user.name", "Fixture");
  git(cwd, "config", "core.autocrlf", "false");
  git(cwd, "config", "core.hooksPath", "disabled-hooks");
  for (const file of [
    "src/App.tsx",
    "src/components/Other.tsx",
    "src/store/useStore.ts",
    "src/utils/pdfGenerator.ts",
    "docs/UI_DESIGN_SPEC.md",
    "docs/ARCHITECTURE.md",
    "docs/DEVELOPMENT.md",
    "docs/release.md",
    "README.md",
  ])
    write(cwd, file, "initial\n");
  write(
    cwd,
    "package.json",
    JSON.stringify({ version: "1.0.0", scripts: { test: "vitest" } }),
  );
  save(cwd);
  return cwd;
}
/** @param {string} cwd @param {string} group @param {boolean} [staged] */
function assess(cwd, group, staged = false) {
  return run(
    [
      "--assess",
      group,
      "--reason",
      explanation,
      ...(staged ? ["--staged"] : []),
    ],
    cwd,
  );
}
/** @param {string} cwd @param {string} eventName @param {unknown} event */
function ci(cwd, eventName, event) {
  // Keep event evidence outside the repository's source manifest.
  const eventPath = path.join(
    os.tmpdir(),
    `impact-event-${path.basename(cwd)}.json`,
  );
  fs.writeFileSync(eventPath, JSON.stringify(event));
  try {
    return run(["--ci"], cwd, {
      GITHUB_EVENT_NAME: eventName,
      GITHUB_EVENT_PATH: eventPath,
    });
  } finally {
    fs.rmSync(eventPath);
  }
}
afterEach(() => {
  removeTempDirectories(temporaryDirectories);
});

// Real Git subprocesses are slower on Windows than in-memory unit tests.
describe("documentation impact snapshots", { timeout: 30_000 }, () => {
  it("exempts existing package and override updates in each snapshot independently", () => {
    const cwd = fixture();
    write(cwd, "package.json", JSON.stringify(manifest));
    write(cwd, "pnpm-workspace.yaml", workspace);
    write(cwd, "pnpm-lock.yaml", "packages: {}\n");
    const base = save(cwd);
    write(cwd, "package.json", JSON.stringify(upgraded, null, 2));
    write(
      cwd,
      "pnpm-workspace.yaml",
      workspace
        .replace("15.0.3", "16.0.0")
        .replace("^1.0.0", "^1.1.0")
        .replace("~2.0.0", "~2.0.1")
        .replaceAll("\n", "\r\n"),
    );
    write(cwd, "pnpm-lock.yaml", "packages: {app@2.0.0: {}}\n");
    expect(run([], cwd)).toContain("passed (0 affected");
    git(cwd, "add", "-A");
    write(cwd, "package.json", JSON.stringify({ ...upgraded, scripts: {} }));
    expect(() => run([], cwd)).toThrow("tooling:");
    expect(run(["--staged"], cwd)).toContain("passed (0 affected");
    git(cwd, "commit", "-qm", "versions only");
    const head = git(cwd, "rev-parse", "HEAD");
    expect(run(["--base", base, "--head", head], cwd)).toContain(
      "passed (0 affected",
    );
    expect(ci(cwd, "push", { before: base, after: head })).toContain(
      "passed (0 affected",
    );
    expect(
      ci(cwd, "pull_request", {
        pull_request: { base: { sha: base }, head: { sha: head } },
      }),
    ).toContain("passed (0 affected");
  });

  it("ignores JSON formatting and key order while preserving release and configuration checks", () => {
    const cwd = fixture();
    const file = "package.json";
    write(cwd, file, JSON.stringify(manifest));
    save(cwd);
    const reordered = Object.fromEntries(Object.entries(manifest).reverse());
    write(cwd, file, JSON.stringify(reordered, null, 4));
    expect(run([], cwd)).toContain("passed (0 affected");
    write(cwd, file, JSON.stringify({ ...reordered, version: "1.0.1" }));
    expect(() => run([], cwd)).toThrow("release:");
    for (const change of [
      { version: "1.0.1" },
      { scripts: { test: "different" } },
      { packageManager: "pnpm@12.1.0" },
      { engines: { ...manifest.engines, node: ">=26" } },
      { engines: { ...manifest.engines, pnpm: ">=13" } },
      { dependencies: { ...manifest.dependencies, added: "1.0.0" } },
      { devDependencies: {} },
      { devDependencies: { renamed: "~1.0.0" } },
      {
        devDependencies: {},
        dependencies: { ...manifest.dependencies, test: "~1.0.0" },
      },
      ...[
        "2.0.0",
        "latest",
        "*",
        "git+https://example.org/app.git",
        "file:../app",
        "npm:other@1.0.0",
      ].map((app) => ({ dependencies: { ...manifest.dependencies, app } })),
    ]) {
      write(cwd, file, JSON.stringify({ ...upgraded, ...change }));
      expect(() => run([], cwd), JSON.stringify(change)).toThrow("tooling:");
    }
  });

  it("requires review for changed override selectors, workspace policies and ambiguous YAML", () => {
    const cwd = fixture();
    const file = "pnpm-workspace.yaml";
    write(cwd, file, workspace);
    const base = save(cwd);
    const next = workspace.replace("15.0.3", "15.0.4");
    for (const content of [
      next + "  added: 1.0.0\n",
      next.replace("  other: ^1.0.0\n", ""),
      next.replace("workbox-build>glob", "glob"),
      next.replace("^1.0.0", "~1.0.1"),
      next.replace("true", "false"),
      next.replace("60", "0"),
      next + "minimumReleaseAgeExclude:\n  - package\n",
      next + "otherSetting: true\n",
    ]) {
      write(cwd, file, content);
      expect(() => run([], cwd), content).toThrow("tooling:");
    }
    const head = save(cwd);
    expect(() => run(["--base", base, "--head", head], cwd)).toThrow(
      "tooling:",
    );
    for (const yaml of [
      workspace + "  'other': 1.0.0\n",
      workspace.replace("'@scope/tool'", "@scope/tool"),
      workspace.replace("overrides:", "overrides: &shared"),
      workspace.replace("overrides:", "overrides: |"),
    ]) {
      write(cwd, file, yaml);
      save(cwd);
      write(cwd, file, yaml.replace("15.0.3", "15.0.4"));
      expect(() => run([], cwd), yaml).toThrow("tooling:");
    }
  });

  it("only exempts content changes to existing regular lockfiles with the same mode", () => {
    const cwd = fixture();
    const file = "pnpm-lock.yaml";
    write(cwd, file, "packages: {}\n");
    expect(() => run([], cwd)).toThrow("tooling:");
    save(cwd);
    write(cwd, file, "packages: {test@1.0.0: {}}\n");
    expect(run([], cwd)).toContain("passed (0 affected");
    git(cwd, "add", file);
    git(cwd, "update-index", "--chmod=+x", file);
    expect(() => run(["--staged"], cwd)).toThrow("tooling:");
    const oid = git(cwd, "rev-parse", `:${file}`);
    git(cwd, "update-index", "--cacheinfo", `120000,${oid},${file}`);
    expect(() => run(["--staged"], cwd)).toThrow("tooling:");
    fs.rmSync(path.join(cwd, file));
    expect(() => run([], cwd)).toThrow("tooling:");
  });

  it("keeps mixed UI and tooling changes in scope and binds tooling to final versions", () => {
    const cwd = fixture();
    write(cwd, "package.json", JSON.stringify(manifest));
    const base = save(cwd);
    write(cwd, "package.json", JSON.stringify(upgraded));
    write(cwd, "src/App.tsx", "changed");
    expect(() => run([], cwd)).toThrow("ui:");
    write(cwd, "docs/UI_DESIGN_SPEC.md", "updated UI");
    expect(run([], cwd)).toContain("passed (1 affected");
    write(cwd, "release.ps1", "changed");
    expect(() => run([], cwd)).toThrow("tooling:");
    assess(cwd, "tooling");
    const assessed = save(cwd);
    expect(run(["--base", base, "--head", assessed], cwd)).toContain(
      "passed (2 affected",
    );
    write(
      cwd,
      "package.json",
      JSON.stringify({ ...upgraded, devDependencies: { test: "~1.0.2" } }),
    );
    expect(run([], cwd)).toContain("passed (0 affected");
    const head = save(cwd);
    expect(() => run(["--base", base, "--head", head], cwd)).toThrow(
      "tooling:",
    );
  });

  it("accepts a pinned Checkout update in the actual CI workflow without a documentation change", () => {
    const cwd = fixture();
    const file = ".github/workflows/ci.yml";
    const workflow = fs.readFileSync(
      new URL(`../${file}`, import.meta.url),
      "utf8",
    );
    const checkout = workflow.match(/actions\/checkout@([a-fA-F0-9]{40})/);
    expect(checkout).not.toBeNull();
    const revision = /** @type {RegExpMatchArray} */ (checkout)[1];
    write(cwd, file, workflow);
    const base = save(cwd);
    write(
      cwd,
      file,
      workflow.replace(
        `actions/checkout@${revision}`,
        `actions/checkout@${revision === "a".repeat(40) ? "b".repeat(40) : "a".repeat(40)}`,
      ),
    );
    const head = save(cwd);
    expect(git(cwd, "diff", "--name-only", base, head)).toBe(file);
    expect(
      ci(cwd, "pull_request", {
        pull_request: { base: { sha: base }, head: { sha: head } },
      }),
    ).toContain("passed (0 affected");
  });

  it("accepts pinned Action revision updates from a Dependabot-style PR", () => {
    const cwd = fixture();
    const file = ".github/workflows/ci.yml";
    const workflow = `name: CI\non: [push, pull_request]\njobs:\n  verify:\n    runs-on: ubuntu-latest\n    steps:\n      - run: |\n          echo 'unchanged shell content'\n          uses: arbitrary shell text\n      - name: Checkout\n        uses: actions/checkout@${"a".repeat(40)} # v1.0.0\n`;
    write(cwd, ".gitattributes", "*.yml text eol=lf\n");
    write(cwd, file, workflow);
    const base = save(cwd);
    write(
      cwd,
      file,
      workflow
        .replace("a".repeat(40), "b".repeat(40))
        .replace("v1.0.0", "v1.0.1")
        .replaceAll("\n", "\r\n"),
    );
    expect(run([], cwd)).toContain("passed (0 affected");
    git(cwd, "add", file);
    expect(run(["--staged"], cwd)).toContain("passed (0 affected");
    const head = save(cwd);
    expect(
      ci(cwd, "pull_request", {
        sender: { login: "dependabot[bot]" },
        pull_request: {
          user: { login: "dependabot[bot]" },
          base: { sha: base },
          head: { sha: head },
        },
      }),
    ).toContain("passed (0 affected");
    expect(run(["--base", base, "--head", head], cwd)).toContain(
      "passed (0 affected",
    );
    expect(ci(cwd, "push", { before: base, after: head })).toContain(
      "passed (0 affected",
    );
  });

  it("keeps Action exceptions content-based and rejects mixed or ambiguous workflow changes", () => {
    const cwd = fixture();
    const file = ".github/workflows/ci.yml";
    const pin = `actions/checkout@${"a".repeat(40)}`;
    const next = `actions/checkout@${"b".repeat(40)}`;
    const workflow = `name: CI\njobs:\n  verify:\n    permissions: read-all\n    runs-on: ubuntu-latest\n    steps:\n      - uses: ${pin} # v1\n        with:\n          fetch-depth: 0\n      - run: echo original\n`;
    write(cwd, file, workflow);
    const base = save(cwd);
    for (const changed of [
      workflow.replace(pin, next).replace("read-all", "write-all"),
      workflow.replace(pin, next).replace("fetch-depth: 0", "fetch-depth: 1"),
      workflow.replace(pin, next).replace("echo original", "echo modified"),
      workflow.replace(pin, next.replace("actions/", "other/")),
      workflow.replace(pin, next.replace("checkout@", "checkout/subpath@")),
      workflow.replace(pin, "actions/checkout@v2"),
      workflow.replace("# v1", "# v2"),
      workflow.replace("# v1", "# arbitrary changed explanation"),
      workflow.replace("      - uses:", "      - run: |\n          uses:"),
    ]) {
      write(cwd, file, changed);
      expect(() => run([], cwd)).toThrow("tooling:");
    }
    // A bot actor cannot exempt an arbitrary command update in actual CI mode.
    write(cwd, file, workflow.replace("echo original", "echo modified"));
    const head = save(cwd);
    expect(() =>
      ci(cwd, "pull_request", {
        sender: { login: "dependabot[bot]" },
        pull_request: {
          user: { login: "dependabot[bot]" },
          base: { sha: base },
          head: { sha: head },
        },
      }),
    ).toThrow("tooling:");
    // Mode-only changes cannot qualify as revision updates.
    git(cwd, "update-index", "--chmod=+x", file);
    expect(() => run(["--staged"], cwd)).toThrow("tooling:");
    git(cwd, "update-index", "--chmod=-x", file);
    write(cwd, ".github/workflows/new.yml", workflow.replace(pin, next));
    expect(() => run([], cwd)).toThrow("tooling:");
    fs.rmSync(path.join(cwd, ".github/workflows/new.yml"));
    fs.rmSync(path.join(cwd, file));
    expect(() => run([], cwd)).toThrow("tooling:");
  });

  it("accepts pinned reusable jobs and keeps unrelated tooling changes subject to review", () => {
    const cwd = fixture();
    const file = ".github/workflows/reuse.yaml";
    const workflow = `jobs:\n  verify:\n    uses: example/shared/.github/workflows/verify.yml@${"a".repeat(40)}\n`;
    write(cwd, file, workflow);
    save(cwd);
    write(cwd, file, workflow.replace("a".repeat(40), "b".repeat(40)));
    expect(run([], cwd)).toContain("passed (0 affected");
    write(cwd, "scripts/new-task.mjs", "export const value = 1;");
    expect(() => run([], cwd)).toThrow("tooling:");
    assess(cwd, "tooling");
    expect(run([], cwd)).toContain("passed (1 affected");
  });

  it("never recognizes uses text inside YAML scalar bodies as Action updates", () => {
    const cwd = fixture();
    const file = ".github/workflows/ci.yml";
    for (const scalar of ["|", ">-", "|2-"]) {
      const workflow = `jobs:\n  verify:\n    steps:\n      - run: ${scalar}\n          uses: actions/checkout@${"a".repeat(40)}\n`;
      write(cwd, file, workflow);
      save(cwd);
      write(cwd, file, workflow.replace("a".repeat(40), "b".repeat(40)));
      expect(() => run([], cwd)).toThrow("tooling:");
    }
    const quoted = `jobs:\n  verify:\n    steps:\n      - run: "echo\n          uses: actions/checkout@${"a".repeat(40)}\n          end"\n`;
    write(cwd, file, quoted);
    save(cwd);
    write(cwd, file, quoted.replace("a".repeat(40), "b".repeat(40)));
    expect(() => run([], cwd)).toThrow("tooling:");
  });

  it("batches clean-filtered paths with identical worktree and index fingerprints", () => {
    const cwd = fixture();
    write(cwd, ".gitattributes", "*.tsx text eol=lf\n");
    save(cwd);
    for (const file of [
      "src/App.tsx",
      "src/components/带 空格.tsx",
      "src/components/-dash.tsx",
    ])
      write(cwd, file, "first line\r\nsecond line\r\n");
    if (process.platform !== "win32")
      for (const file of [
        'src/components/quote"name.tsx',
        "src/components/new\nline.tsx",
        "src/components/tab\tname.tsx",
        "src/components/control\u0001name.tsx",
      ])
        write(cwd, file, "filtered\r\n");
    assess(cwd, "ui");
    const worktree = JSON.parse(
      fs.readFileSync(path.join(cwd, recordPath), "utf8"),
    ).groups.ui.sourceFingerprint;
    git(cwd, "add", "src");
    assess(cwd, "ui", true);
    const staged = JSON.parse(
      fs.readFileSync(path.join(cwd, recordPath), "utf8"),
    ).groups.ui.sourceFingerprint;
    expect(staged).toBe(worktree);
    git(cwd, "add", recordPath);
    expect(run(["--staged"], cwd)).toContain("passed");
    expect(run([], cwd)).toContain("passed");
  });
  it("requires an affected canonical document and accepts a surviving update", () => {
    const cwd = fixture();
    write(cwd, "src/App.tsx", "changed");
    expect(() => run([], cwd)).toThrow("ui:");
    write(cwd, "docs/DEVELOPMENT.md", "unrelated document");
    expect(() => run([], cwd)).toThrow("ui:");
    write(cwd, "docs/UI_DESIGN_SPEC.md", "updated guide");
    expect(run([], cwd)).toContain("passed (1 affected");
    fs.rmSync(path.join(cwd, "docs/UI_DESIGN_SPEC.md"));
    expect(() => run([], cwd)).toThrow("ui:");
  });

  it("checks partially staged docs and assessments exclusively from the index", () => {
    const cwd = fixture();
    write(cwd, "src/App.tsx", "changed");
    git(cwd, "add", "src/App.tsx");
    write(cwd, "docs/UI_DESIGN_SPEC.md", "unstaged guide");
    expect(() => run(["--staged"], cwd)).toThrow("ui:");
    expect(assess(cwd, "ui", true)).toContain(
      "Stage docs/documentation-impact.json",
    );
    expect(() => run(["--staged"], cwd)).toThrow("ui:");
    git(cwd, "add", recordPath);
    expect(run(["--staged"], cwd)).toContain("passed");
    write(cwd, recordPath, "malformed working copy");
    expect(run(["--staged"], cwd)).toContain("passed");
    git(cwd, "reset", "-q", "HEAD", "--", recordPath);
    git(cwd, "add", "docs/UI_DESIGN_SPEC.md");
    write(cwd, "docs/UI_DESIGN_SPEC.md", "initial\n");
    expect(run(["--staged"], cwd)).toContain("passed");
  });

  it("binds an assessment to the complete final group, including unchanged files", () => {
    const cwd = fixture();
    write(cwd, "src/App.tsx", "changed");
    assess(cwd, "ui");
    expect(run([], cwd)).toContain("passed");
    write(cwd, "src/components/Other.tsx", "later change");
    expect(() => run([], cwd)).toThrow("ui:");
    assess(cwd, "ui");
    expect(run([], cwd)).toContain("passed");
  });

  it("includes Git index modes in staged fingerprints", () => {
    const cwd = fixture();
    write(cwd, "src/App.tsx", "changed source");
    git(cwd, "add", "src/App.tsx");
    git(cwd, "update-index", "--chmod=+x", "src/App.tsx");
    assess(cwd, "ui", true);
    git(cwd, "add", recordPath);
    expect(run(["--staged"], cwd)).toContain("passed");
    git(cwd, "update-index", "--chmod=-x", "src/App.tsx");
    expect(() => run(["--staged"], cwd)).toThrow("ui:");
  });

  it("requires document content changes rather than index mode changes", () => {
    const cwd = fixture();
    write(cwd, "src/store/useStore.ts", "changed source");
    git(cwd, "add", "src/store/useStore.ts");
    git(cwd, "update-index", "--chmod=+x", "docs/ARCHITECTURE.md");
    expect(() => run(["--staged"], cwd)).toThrow("settings:");
    write(cwd, "docs/ARCHITECTURE.md", "updated contract");
    git(cwd, "add", "docs/ARCHITECTURE.md");
    expect(run(["--staged"], cwd)).toContain("passed");
  });

  it("allows repairing or deleting malformed historical assessment files", () => {
    const cwd = fixture();
    write(cwd, recordPath, "malformed historical JSON");
    save(cwd);
    expect(() => run([], cwd)).toThrow();
    write(cwd, "src/App.tsx", "changed source");
    write(cwd, recordPath, JSON.stringify({ schemaVersion: 1, groups: {} }));
    expect(() => run([], cwd)).toThrow("ui:");
    assess(cwd, "ui");
    expect(run([], cwd)).toContain("passed");
    fs.rmSync(path.join(cwd, recordPath));
    expect(() => run([], cwd)).toThrow("ui:");
    write(cwd, "docs/UI_DESIGN_SPEC.md", "updated guide");
    expect(run([], cwd)).toContain("passed");
  });

  it("preserves same-group freshness when repairing another invalid historical entry", () => {
    const cwd = fixture();
    write(cwd, "src/App.tsx", "future source");
    assess(cwd, "ui");
    const repaired = fs.readFileSync(path.join(cwd, recordPath), "utf8");
    const historical = JSON.parse(repaired);
    historical.schemaVersion = 0;
    historical.groups.settings = { invalid: true };
    write(cwd, recordPath, JSON.stringify(historical));
    write(cwd, "src/App.tsx", "initial\n");
    save(cwd);
    expect(() => run([], cwd)).toThrow("schema");
    write(cwd, "src/App.tsx", "future source");
    write(cwd, recordPath, repaired);
    expect(() => run([], cwd)).toThrow("ui:");
    const fresh = JSON.parse(repaired);
    fresh.groups.ui.reason =
      "The repaired record includes a fresh review of this source snapshot.";
    write(cwd, recordPath, JSON.stringify(fresh));
    expect(run([], cwd)).toContain("passed");
  });

  it("does not reuse an unchanged same-group entry when another entry changes", () => {
    const cwd = fixture();
    write(cwd, "src/App.tsx", "next source");
    assess(cwd, "ui");
    const futureRecord = fs.readFileSync(path.join(cwd, recordPath), "utf8");
    write(cwd, "src/App.tsx", "initial\n");
    save(cwd); // Baseline already contains the future matching fingerprint.
    write(cwd, "src/App.tsx", "next source");
    assess(cwd, "settings");
    expect(fs.readFileSync(path.join(cwd, recordPath), "utf8")).not.toBe(
      futureRecord,
    );
    expect(() => run([], cwd)).toThrow("ui:");
    const record = JSON.parse(
      fs.readFileSync(path.join(cwd, recordPath), "utf8"),
    );
    record.groups.ui.reason =
      "A newly reviewed assessment of the same final source snapshot.";
    write(cwd, recordPath, JSON.stringify(record));
    expect(run([], cwd)).toContain("passed");
  });

  it("accounts for rename origins, deletions, untracked sources and fallback files", () => {
    const cwd = fixture();
    fs.renameSync(
      path.join(cwd, "src/App.tsx"),
      path.join(cwd, "src/store/moved.ts"),
    );
    expect(() => run([], cwd)).toThrow("ui:");
    assess(cwd, "ui");
    expect(() => run([], cwd)).toThrow("settings:");
    assess(cwd, "settings");
    expect(run([], cwd)).toContain("passed (2 affected");
    write(cwd, "public/new asset.svg", "<svg />");
    expect(() => run([], cwd)).toThrow("runtime:");
    assess(cwd, "runtime");
    expect(run([], cwd)).toContain("passed");
    fs.rmSync(path.join(cwd, "src/store/useStore.ts"));
    expect(() => run([], cwd)).toThrow("settings:");
  });

  it("excludes docs, tests, and fixtures but includes unknown config", () => {
    const cwd = fixture();
    for (const file of [
      "src/App.test.tsx",
      "e2e/flow.spec.ts",
      "src/test/setup.ts",
      "src/fixtures/sample.json",
      "docs/history.json",
      "NOTES.md",
    ])
      write(cwd, file, "test");
    expect(run([], cwd)).toContain("passed (0 affected");
    write(cwd, "config/unknown.toml", "new = true");
    expect(() => run([], cwd)).toThrow("runtime:");
  });

  it("treats only package version changes as releases", () => {
    const cwd = fixture();
    write(
      cwd,
      "package.json",
      JSON.stringify({ version: "1.0.1", scripts: { test: "vitest" } }),
    );
    write(cwd, "docs/DEVELOPMENT.md", "updated developer guide");
    expect(() => run([], cwd)).toThrow("release:");
    write(cwd, "docs/release.md", "updated release");
    expect(run([], cwd)).toContain("passed");
    write(cwd, "docs/DEVELOPMENT.md", "initial\n");
    write(cwd, "docs/release.md", "initial\n");
    write(
      cwd,
      "package.json",
      JSON.stringify({ version: "1.0.1", scripts: { test: "different" } }),
    );
    expect(() => run([], cwd)).toThrow("tooling:");
    write(cwd, "docs/DEVELOPMENT.md", "document new script");
    expect(run([], cwd)).toContain("passed");
  });

  it("uses the complete exact multi-commit range independently of current HEAD", () => {
    const cwd = fixture();
    const base = git(cwd, "rev-parse", "HEAD");
    write(cwd, "src/App.tsx", "change in first commit");
    save(cwd);
    write(cwd, "docs/UI_DESIGN_SPEC.md", "guide in second commit");
    const head = save(cwd);
    git(cwd, "checkout", "-q", base);
    expect(run(["--base", base, "--head", head], cwd)).toContain("passed");
    write(cwd, "src/App.tsx", "unrelated worktree");
    write(cwd, recordPath, "invalid worktree record");
    expect(run(["--base", base, "--head", head], cwd)).toContain("passed");
    expect(() => run(["--base", "missing-ref", "--head", head], cwd)).toThrow();
  });

  it("keeps final tooling and release fingerprints independent of the comparison baseline", () => {
    const cwd = fixture();
    const beforeVersion = git(cwd, "rev-parse", "HEAD");
    write(
      cwd,
      "package.json",
      JSON.stringify({ version: "1.0.1", scripts: { test: "vitest" } }),
    );
    const afterVersion = save(cwd);
    write(cwd, "scripts/task.mjs", "export const changed = true;");
    assess(cwd, "tooling");
    assess(cwd, "release");
    const head = save(cwd);
    expect(run(["--base", afterVersion, "--head", head], cwd)).toContain(
      "passed (1 affected",
    );
    expect(run(["--base", beforeVersion, "--head", head], cwd)).toContain(
      "passed (2 affected",
    );
  });

  it("checks PR merge-base to real head and exact force-push endpoints", () => {
    const cwd = fixture();
    const common = git(cwd, "rev-parse", "HEAD");
    write(cwd, "src/App.tsx", "feature");
    const feature = save(cwd);
    git(cwd, "checkout", "-q", common);
    write(cwd, "docs/UI_DESIGN_SPEC.md", "base branch doc update");
    const base = save(cwd);
    expect(() =>
      ci(cwd, "pull_request", {
        pull_request: { base: { sha: base }, head: { sha: feature } },
      }),
    ).toThrow("ui:");
    // A direct push comparison includes both divergent endpoints, never merge-base.
    expect(ci(cwd, "push", { before: base, after: feature })).toContain(
      "passed",
    );
    expect(
      ci(cwd, "push", { before: "0".repeat(40), after: feature }),
    ).toContain("passed (4 affected");
  });

  it("fails closed on missing CI evidence, invalid flags, records and Git", () => {
    const cwd = fixture();
    for (const args of [
      ["--unknown"],
      ["--base", "HEAD"],
      ["--head", "HEAD"],
      ["--worktree", "--staged"],
      ["--assess", "ui"],
      ["--assess", "ui", "--reason", "short"],
      ["--assess", "unknown", "--reason", explanation],
    ])
      expect(() => run(args, cwd)).toThrow();
    expect(() => run(["--ci"], cwd, {})).toThrow("GITHUB_EVENT_PATH");
    expect(() =>
      ci(cwd, "push", { before: "missing", after: "missing" }),
    ).toThrow("evidence");
    expect(() => ci(cwd, "workflow_dispatch", {})).toThrow("event name");
    write(
      cwd,
      recordPath,
      JSON.stringify({
        schemaVersion: 1,
        groups: {
          ui: {
            sourceFingerprint: "a".repeat(64),
            reason: explanation,
            blanket: true,
          },
        },
      }),
    );
    expect(() => run([], cwd)).toThrow("Invalid assessment");
    write(cwd, recordPath, JSON.stringify({ schemaVersion: 2, groups: {} }));
    expect(() => run([], cwd)).toThrow("schema");
    const notGit = fs.mkdtempSync(path.join(os.tmpdir(), "impact not git "));
    temporaryDirectories.push(notGit);
    expect(() => run([], notGit)).toThrow();
  });
});
