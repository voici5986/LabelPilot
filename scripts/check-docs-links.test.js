import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { checkDocumentation, checkExternalUrl } from "./check-docs-links.mjs";
import {
  createTempGitRepo,
  git,
  removeTempDirectories,
  write,
} from "./test-git-fixture.mjs";

/** @type {string[]} */
const directories = [];
function fixture() {
  const root = createTempGitRepo("labelpilot links ");
  directories.push(root);
  return root;
}
afterEach(() => {
  removeTempDirectories(directories);
});

describe("Git-visible documentation links", () => {
  it("checks Unicode, numbered, duplicate and colliding ATX/Setext anchors", () => {
    const root = fixture();
    write(
      root,
      "guide.md",
      "# 中文：标题！\r\n## 1. Setup & Use\r\n## Repeat\r\n## Repeat\r\n## Repeat-1\r\n  Setext 标题  \r\n  ===\r\n",
    );
    write(
      root,
      "README.md",
      "[中](guide.md#中文标题) [数](guide.md#1-setup--use) [重复](guide.md#repeat-1) [碰撞](guide.md#repeat-1-1) [Setext](guide.md#setext-标题)",
    );
    expect(checkDocumentation(root).broken).toEqual([]);
  });
  it("fails missing files, renamed headings and same-file missing anchors", () => {
    const root = fixture();
    write(
      root,
      "README.md",
      "# Present\n[ok](#present) [bad](#old) [missing](gone.md) [renamed](target.md#old)",
    );
    write(root, "target.md", "# New");
    const result = checkDocumentation(root);
    expect(result.internalCount).toBe(4);
    expect(result.broken.map((item) => item.target)).toEqual([
      "#old",
      "gone.md",
      "target.md#old",
    ]);
  });
  it("decodes percent paths/fragments, accepts angle paths/titles and balanced parentheses", () => {
    const root = fixture();
    write(root, "中文 file (copy).md", "# 中文 标题\n");
    write(
      root,
      "README.md",
      '[one](中文%20file%20(copy).md#%E4%B8%AD%E6%96%87-%E6%A0%87%E9%A2%98) [two](<中文 file (copy).md#中文-标题> "title")',
    );
    expect(checkDocumentation(root).internalCount).toBe(2);
    expect(checkDocumentation(root).broken).toEqual([]);
  });
  it("resolves full, collapsed, shortcut and image references case-insensitively", () => {
    const root = fixture();
    write(root, "target.md", "# Target");
    write(
      root,
      "README.md",
      '[full][label] [label][] [LABEL] ![label]\n\n[label]: <target.md#target> "title"\n[undefined]',
    );
    const result = checkDocumentation(root);
    expect(result.internalCount).toBe(4);
    expect(result.broken).toEqual([]);
  });
  it("finds both links in nested badges with parentheses in the badge URL", () => {
    const root = fixture();
    write(
      root,
      "README.md",
      "[![Deploy](https://vercel.com/button?label=(Deploy))](https://vercel.com/new)",
    );
    expect([...checkDocumentation(root).external.keys()]).toEqual([
      "https://vercel.com/new",
      "https://vercel.com/button?label=(Deploy)",
    ]);
  });
  it("ignores fenced and inline code and comments as links or headings", () => {
    const root = fixture();
    write(
      root,
      "README.md",
      "# Actual\n```md\n[bad](gone.md)\n# Ghost\n```\n~~~\n[bad](gone.md)\n~~~\n`[bad](gone.md)` <!-- [bad](gone.md)\n# Hidden\n-->\n[ok](#actual) [ghost](#ghost) [hidden](#hidden)",
    );
    const result = checkDocumentation(root);
    expect(result.internalCount).toBe(3);
    expect(result.broken.map((item) => item.target)).toEqual([
      "#ghost",
      "#hidden",
    ]);
  });
  it("uses visible heading text and explicit HTML anchors, but ignores source fragments", () => {
    const root = fixture();
    write(root, "source.js", "// source");
    write(
      root,
      "README.md",
      '# [Visible](https://example.invalid/url) `Code` **Bold** foo_bar\n<a id="custom"></a>\n<a name="legacy"></a>\n[ok](#visible-code-bold-foo_bar) [id](#custom) [name](#legacy) [source](source.js#L999)',
    );
    expect(checkDocumentation(root).broken).toEqual([]);
  });
  it("preserves real links after literal comment openers in code samples", () => {
    const root = fixture();
    write(
      root,
      "inline.md",
      "Use `<!--` to start a comment.\n[broken](missing-inline.md)",
    );
    write(root, "fenced.md", "```html\n<!--\n```\n[broken](missing-fenced.md)");
    write(
      root,
      "comment.md",
      "<!--\n```md\n[hidden](hidden.md)\n-->\n[broken](missing-comment.md)",
    );
    expect(
      checkDocumentation(root)
        .broken.map((item) => item.target)
        .sort(),
    ).toEqual(["missing-comment.md", "missing-fenced.md", "missing-inline.md"]);
  });
  it("uses document reference definitions for visible heading text", () => {
    const root = fixture();
    write(
      root,
      "README.md",
      "# [Visible][ref]\n## [Collapsed][]\n## [Shortcut]\n\n[ref]: https://example.invalid\n[Collapsed]: https://example.invalid\n[Shortcut]: https://example.invalid\n\n[full](#visible) [collapsed](#collapsed) [shortcut](#shortcut) [wrong](#visibleref)",
    );
    expect(checkDocumentation(root).broken.map((item) => item.target)).toEqual([
      "#visibleref",
    ]);
  });
  it("ignores indented code blocks but checks paragraph continuations and links after code", () => {
    const root = fixture();
    write(
      root,
      "README.md",
      "    [code](gone-a.md)\n    continued [code](gone-b.md)\n\n\t[tab code](gone-tab.md)\n\n[after](missing-after.md)\n    [paragraph continuation](missing-continuation.md)",
    );
    expect(checkDocumentation(root).broken.map((item) => item.target)).toEqual([
      "missing-after.md",
      "missing-continuation.md",
    ]);
  });
  it("checks loose ordered/nested list content while ignoring code relative to the item", () => {
    const root = fixture();
    write(
      root,
      "README.md",
      "- Item\n\n    [real](missing-list.md)\n\n      [code](gone-code.md)\n\n  - Nested\n\n      [real](missing-nested.md)\n\n        [code](gone-nested-code.md)\n\n1. Ordered\n\n    [real](missing-ordered.md)\n\n[body](missing-body.md)",
    );
    expect(checkDocumentation(root).broken.map((item) => item.target)).toEqual([
      "missing-list.md",
      "missing-nested.md",
      "missing-ordered.md",
      "missing-body.md",
    ]);
  });
  it("does not hide real links between unmatched backtick runs of different lengths", () => {
    const root = fixture();
    write(
      root,
      "README.md",
      "A lone ` marker.\n[real](missing.md)\nA different `` run.",
    );
    expect(checkDocumentation(root).broken.map((item) => item.target)).toEqual([
      "missing.md",
    ]);
  });
  it("still ignores legal multiline code spans with exactly matching delimiters", () => {
    const root = fixture();
    write(
      root,
      "README.md",
      "Code `` with a literal ` and\n[code](gone.md)\nclosing `` here.\n[real](missing.md)",
    );
    expect(checkDocumentation(root).broken.map((item) => item.target)).toEqual([
      "missing.md",
    ]);
  });
  it("excludes ignored archives as sources and rejects them as required targets", () => {
    const root = fixture();
    write(root, ".gitignore", "archive/\n");
    write(root, "archive/old.md", "[broken](gone.md)");
    write(root, "README.md", "[archive](archive/old.md) [dir](archive/)");
    const result = checkDocumentation(root);
    expect(result.files).toEqual(["README.md"]);
    expect(result.broken).toHaveLength(2);
  });
  it("includes untracked docs and tracked files matched by later ignore patterns", () => {
    const root = fixture();
    write(root, "tracked.md", "[missing](gone.md)");
    git(root, "add", "tracked.md");
    write(root, ".gitignore", "tracked.md\n");
    write(root, "new.md", "[missing](also-gone.md)");
    expect(checkDocumentation(root).files.sort()).toEqual([
      "new.md",
      "tracked.md",
    ]);
    expect(checkDocumentation(root).broken).toHaveLength(2);
    fs.unlinkSync(path.join(root, "tracked.md"));
    expect(checkDocumentation(root).files).toEqual(["new.md"]);
  });
  it("accepts directories with visible contents and rejects escapes/malformed encodings", () => {
    const root = fixture();
    write(root, "docs/file.txt", "text");
    write(
      root,
      "README.md",
      "[dir](docs/) [root](./) [escape](../outside) [encoding](%XX.md)",
    );
    expect(checkDocumentation(root).broken.map((item) => item.target)).toEqual([
      "../outside",
      "%XX.md",
    ]);
  });
  it("fails clearly without Git evidence and does not execute CLI on import", () => {
    const root = fixture();
    fs.rmSync(path.join(root, ".git"), { recursive: true });
    expect(() => checkDocumentation(root)).toThrow(
      "Cannot enumerate Git-visible",
    );
    const script = fileURLToPath(
      new URL("check-docs-links.mjs", import.meta.url),
    );
    const imported = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `await import(${JSON.stringify(pathToFileURL(script).href)})`,
      ],
      { cwd: root, encoding: "utf8" },
    );
    expect(imported.status).toBe(0);
    expect(imported.stdout).toBe("");
    expect(imported.stderr).toBe("");
  });
  it("returns optional external warnings for 404, 429 and network failures", async () => {
    for (const status of [404, 410, 429]) {
      expect(
        await checkExternalUrl(
          "https://example.invalid",
          async () => new Response(null, { status }),
        ),
      ).toContain(`HTTP ${status}`);
    }
    expect(
      await checkExternalUrl("https://example.invalid", async () => {
        throw new Error("offline");
      }),
    ).toContain("请求失败");
  });
  it("CLI exits 1 for broken internal anchors and 0 after repairing them", () => {
    const root = fixture();
    const script = path.join(root, "scripts/check-docs-links.mjs");
    write(
      root,
      "scripts/check-docs-links.mjs",
      fs.readFileSync(new URL("check-docs-links.mjs", import.meta.url), "utf8"),
    );
    write(root, "README.md", "# Present\n[broken](#gone)");
    const broken = spawnSync(process.execPath, [script], {
      cwd: root,
      encoding: "utf8",
    });
    expect(broken.status).toBe(1);
    expect(broken.stderr).toContain("missing Markdown anchor #gone");
    write(root, "README.md", "# Present\n[valid](#present)");
    expect(spawnSync(process.execPath, [script], { cwd: root }).status).toBe(0);
  });
});
