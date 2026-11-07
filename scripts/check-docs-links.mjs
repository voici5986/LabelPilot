/**
 * Dependency-free documentation check for Git-visible Markdown in the working tree.
 * Supports inline/images/reference links, fenced/indented/inline code and HTML comments,
 * ATX/Setext headings and explicit HTML id/name anchors. This is a focused subset,
 * not a full CommonMark/GitHub renderer (e.g. MDX and HTML-generated links).
 * Internal files and Markdown fragments are strict. Optional external checks only warn.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** @param {string} value */
const normalizeReference = (value) =>
  value.trim().replace(/\s+/g, " ").toLowerCase();
/** @param {string} value */
const unescape = (value) =>
  value.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~])/g, "$1");
/** @param {string} value */
const decode = (value) => decodeURIComponent(unescape(value));

/** @param {string} whitespace */
function indentWidth(whitespace) {
  let columns = 0;
  for (const character of whitespace)
    columns += character === "\t" ? 4 - (columns % 4) : 1;
  return columns;
}

/** Match complete backtick runs, never a suffix/prefix of a longer run.
 * Equal-length spans may cross lines, but not a paragraph's blank-line boundary.
 * @param {string} text @param {number} start
 */
function codeSpan(text, start) {
  const delimiter = /^`+/.exec(text.slice(start))?.[0];
  if (!delimiter) return null;
  const runs = /`+/g;
  runs.lastIndex = start + delimiter.length;
  for (let next = runs.exec(text); next; next = runs.exec(text)) {
    if (/\n[ \t]*\n/.test(text.slice(start, next.index))) break;
    if (next[0].length === delimiter.length)
      return {
        end: runs.lastIndex,
        value: text.slice(start + delimiter.length, next.index),
      };
  }
  return null;
}

/** Copy an escaped or code-span token without interpreting its contents.
 * @param {string} text @param {number} i @param {boolean} blankCode
 */
function inlineToken(text, i, blankCode) {
  if (text[i] === "\\") {
    const end = Math.min(i + 2, text.length);
    return { value: text.slice(i, end), end };
  }
  if (text[i] !== "`") return null;
  const span = codeSpan(text, i);
  const end = span?.end ?? i + (/^`+/.exec(text.slice(i))?.[0].length ?? 1);
  const token = text.slice(i, end);
  return {
    value: span && blankCode ? token.replace(/[^\n]/g, " ") : token,
    end,
  };
}

/** Remove non-prose while preserving line boundaries for heading parsing.
 * @param {string} content
 */
function prose(content) {
  const text = content.replace(/\r\n?/g, "\n");
  let fence = "";
  let length = 0;
  let paragraph = false;
  let indented = false;
  /** Content indentation of currently open list items, outermost first.
   * @type {number[]}
   */
  const listIndents = [];
  let result = "";
  for (let i = 0; i < text.length;) {
    if (i === 0 || text[i - 1] === "\n") {
      const newline = text.indexOf("\n", i);
      const end = newline < 0 ? text.length : newline;
      const line = text.slice(i, end);
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (fence) {
        if (
          marker &&
          marker[1][0] === fence &&
          marker[1].length >= length &&
          /^ {0,3}(?:`+|~+)\s*$/.test(line)
        )
          fence = "";
        i = end;
        if (i < text.length) {
          result += "\n";
          i++;
        }
        continue;
      }
      if (marker) {
        fence = marker[1][0];
        length = marker[1].length;
        paragraph = false;
        i = end;
        if (i < text.length) {
          result += "\n";
          i++;
        }
        continue;
      }
      const blank = /^[ \t]*$/.test(line);
      const indentation = indentWidth(/^[ \t]*/.exec(line)?.[0] ?? "");
      if (!blank) {
        while (
          listIndents.length &&
          indentation < listIndents[listIndents.length - 1]
        )
          listIndents.pop();
      }
      let contentIndent = listIndents.at(-1) ?? 0;
      const item = /^([ \t]*)(?:[-+*]|\d{1,9}[.)])([ \t]+)(?=\S)/.exec(line);
      if (item && indentation - contentIndent < 4) {
        contentIndent = indentWidth(item[0]);
        listIndents.push(contentIndent);
      }
      // Indented code cannot interrupt an ordinary paragraph. Once started, its
      // indented continuation lines (including after blanks) remain code. List
      // item content indentation belongs to the container, not to the code block.
      if (
        blank ||
        (indentation - contentIndent >= 4 && (!paragraph || indented))
      ) {
        if (!blank) indented = true;
        paragraph = false;
        i = end;
        if (i < text.length) {
          result += "\n";
          i++;
        }
        continue;
      }
      indented = false;
      paragraph = !/^ {0,3}(?:#{1,6}(?:[ \t]|$)|(?:=+|-+)[ \t]*$|<!--)/.test(
        line,
      );
    }
    // Consume actual comments as one token, so fake fences inside them stay inert.
    if (text.startsWith("<!--", i)) {
      const close = text.indexOf("-->", i + 4);
      const end = close < 0 ? text.length : close + 3;
      result += text.slice(i, end).replace(/[^\n]/g, " ");
      i = end;
      continue;
    }
    // Preserve escaped characters and code spans before comment interpretation.
    const token = inlineToken(text, i, false);
    if (token) {
      result += token.value;
      i = token.end;
      continue;
    }
    result += text[i++];
  }
  return result;
}
/** @param {string} content */
function hideCode(content) {
  let result = "";
  for (let i = 0; i < content.length;) {
    const token = inlineToken(content, i, true);
    if (token) {
      result += token.value;
      i = token.end;
      continue;
    }
    result += content[i++];
  }
  return result;
}
/** Parse the destination plus optional title inside a link/definition.
 * @param {string} text @param {number} start @param {boolean} inline
 */
function destination(text, start, inline) {
  let i = start;
  while (/\s/.test(text[i] ?? "") && i < text.length) i++;
  let target = "";
  if (text[i] === "<") {
    const end = text.indexOf(">", i + 1);
    if (end < 0 || text.slice(i, end).includes("\n")) return null;
    target = text.slice(i + 1, end);
    i = end + 1;
  } else {
    const begin = i;
    let depth = 0;
    for (; i < text.length; i++) {
      if (text[i] === "\\") {
        i++;
        continue;
      }
      if (text[i] === "(") depth++;
      else if (text[i] === ")") {
        if (!depth) break;
        depth--;
      } else if (/\s/.test(text[i])) break;
    }
    if (depth) return null;
    target = text.slice(begin, i);
  }
  while (/\s/.test(text[i] ?? "") && i < text.length) i++;
  if (/["']/.test(text[i] ?? "") || text[i] === "(") {
    const quote = text[i] === "(" ? ")" : text[i];
    i++;
    for (; i < text.length && text[i] !== quote; i++) if (text[i] === "\\") i++;
    if (i === text.length) return null;
    i++;
    while (/\s/.test(text[i] ?? "") && i < text.length) i++;
  }
  if (inline ? text[i] !== ")" : i !== text.length) return null;
  return { target: unescape(target), end: inline ? i + 1 : i };
}
/** @typedef {{target: string, start: number, end: number, label: string}} Link */
/** @param {string} content */
function referenceDefinitions(content) {
  /** @type {Map<string, string>} */
  const references = new Map();
  const text = hideCode(content).replace(
    /^ {0,3}\[([^\]\n]+)\]:[ \t]*(.*)$/gm,
    (line, label, rest) => {
      const parsed = destination(rest, 0, false);
      if (parsed && !references.has(normalizeReference(label)))
        references.set(normalizeReference(label), parsed.target);
      return " ".repeat(line.length);
    },
  );
  return { references, text };
}
/** @param {string} text @param {Map<string, string>} references @param {string} [labelText] */
function linksFromText(text, references, labelText = text) {
  /** @type {Link[]} */
  const result = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") {
      i++;
      continue;
    }
    if (text[i] !== "[") continue;
    let depth = 1;
    let end = i + 1;
    for (; end < text.length && depth; end++) {
      if (text[end] === "\\") end++;
      else if (text[end] === "[") depth++;
      else if (text[end] === "]") depth--;
    }
    if (depth) continue;
    const label = labelText.slice(i + 1, end - 1);
    if (text[end] === "(") {
      const parsed = destination(text, end + 1, true);
      if (parsed) result.push({ ...parsed, start: i, label });
    } else {
      let ref = label;
      let finish = end;
      if (text[end] === "[") {
        const close = text.indexOf("]", end + 1);
        if (close < 0) continue;
        ref = text.slice(end + 1, close) || label;
        finish = close + 1;
      }
      const target = references.get(normalizeReference(ref));
      if (target !== undefined)
        result.push({ target, start: i, end: finish, label });
      // The reference identifier is not a separate shortcut link.
      i = finish - 1;
    }
  }
  return result;
}
/** @param {string} heading @param {Map<string, string>} references */
function headingText(heading, references) {
  let text = "";
  let cursor = 0;
  for (const link of linksFromText(heading, references)) {
    if (link.start < cursor) continue;
    text +=
      heading.slice(cursor, link.start) + headingText(link.label, references);
    cursor = link.end;
  }
  return unescape(text + heading.slice(cursor))
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/(`+)([\s\S]*?)\1/g, "$2")
    .replace(/(\*\*|__|~~)(.*?)\1/g, "$2")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/(?<![\p{L}\p{N}])_([^_]+)_(?![\p{L}\p{N}])/gu, "$1");
}
/** @param {string} text @param {Map<string, string>} references */
function anchorsFromText(text, references) {
  const result = new Set();
  const counts = new Map();
  const lines = text.split("\n");
  const withoutCode = hideCode(text).split("\n");
  for (let i = 0; i < lines.length; i++) {
    const atxPattern = /^ {0,3}#{1,6}(?:[ \t]+(.*?)|\s*)$/;
    const atx = atxPattern.test(withoutCode[i])
      ? atxPattern.exec(lines[i])
      : null;
    const setext =
      i + 1 < lines.length &&
      /^ {0,3}(?:=+|-+)[ \t]*$/.test(withoutCode[i + 1]) &&
      withoutCode[i].trim();
    if (!atx && !setext) continue;
    const heading = atx
      ? (atx[1] ?? "").replace(/[ \t]+#+[ \t]*$/, "")
      : lines[i];
    const base = headingText(heading, references)
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}_\-\s]/gu, "")
      .replace(/\s/g, "-");
    let slug = base;
    let suffix = counts.get(base) ?? 0;
    while (result.has(slug)) slug = `${base}-${++suffix}`;
    counts.set(base, suffix);
    result.add(slug);
    if (setext && !atx) i++;
  }
  for (const tag of hideCode(text).matchAll(
    /<[a-z][^>]*\s(?:id|name)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>/gi,
  ))
    result.add(tag[1] ?? tag[2] ?? tag[3]);
  return result;
}

/** Check repository working-tree links, returning evidence without logging.
 * @param {string} root
 */
export function checkDocumentation(root) {
  let listing;
  try {
    listing = execFileSync(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch (error) {
    throw new Error("Cannot enumerate Git-visible documentation", {
      cause: error,
    });
  }
  const visible = new Set(listing.split("\0").filter(Boolean));
  /** @type {Map<string, string>} */
  const contents = new Map();
  for (const file of visible) {
    const absolute = path.join(root, file);
    // Deleted tracked files are not current documentation or portable destinations.
    try {
      fs.statSync(absolute);
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        visible.delete(file);
        continue;
      }
      throw new Error(`Cannot inspect Git-visible file ${file}`, {
        cause: error,
      });
    }
    if (/\.md$/i.test(file))
      contents.set(file, fs.readFileSync(absolute, "utf8"));
  }
  /** @type {{from: string, target: string, reason: string}[]} */
  const broken = [];
  /** @type {Map<string, string>} */
  const external = new Map();
  const pages = new Map(
    [...contents].map(([file, content]) => {
      const proseText = prose(content);
      const { references, text } = referenceDefinitions(proseText);
      return [
        file,
        {
          text,
          references,
          labelText: proseText,
          anchors: anchorsFromText(proseText, references),
        },
      ];
    }),
  );
  const fragmentCache = new Map(
    [...pages].map(([file, page]) => [file, page.anchors]),
  );
  let internalCount = 0;
  for (const [from, page] of pages)
    for (const { target } of linksFromText(
      page.text,
      page.references,
      page.labelText,
    )) {
      if (/^https?:\/\//i.test(target)) {
        external.set(target, from);
        continue;
      }
      if (/^[a-z][a-z\d+.-]*:/i.test(target) || target.startsWith("//"))
        continue;
      internalCount++;
      try {
        const hash = target.indexOf("#");
        const rawPath = (hash < 0 ? target : target.slice(0, hash)).split(
          "?",
        )[0];
        const local = decode(rawPath);
        if (local.includes("\\") || path.isAbsolute(local))
          throw new Error("non-portable path");
        const absolute = local
          ? path.resolve(root, path.dirname(from), local)
          : path.resolve(root, from);
        const relative = path
          .relative(root, absolute)
          .split(path.sep)
          .join("/");
        if (relative === ".." || relative.startsWith("../"))
          throw new Error("target outside repository");
        const stat = fs.statSync(absolute);
        if (stat.isDirectory()) {
          const prefix = relative ? `${relative}/` : "";
          if (![...visible].some((file) => file.startsWith(prefix)))
            throw new Error("directory has no Git-visible files");
        } else if (!visible.has(relative))
          throw new Error("target is not Git-visible");
        if (hash >= 0 && target.slice(hash + 1) && /\.md$/i.test(relative)) {
          const fragment = decode(target.slice(hash + 1));
          if (!fragmentCache.get(relative)?.has(fragment))
            throw new Error(`missing Markdown anchor #${fragment}`);
        }
      } catch (error) {
        broken.push({
          from,
          target,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }
  return { files: [...contents.keys()], internalCount, broken, external };
}
/** @param {string} url @param {typeof fetch} [request] */
export async function checkExternalUrl(url, request = fetch) {
  try {
    let response = await request(url, {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 405 || response.status === 501)
      response = await request(url, {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(10_000),
      });
    return response.status >= 400
      ? `HTTP ${response.status}（外部检查不阻塞退出码）`
      : null;
  } catch (error) {
    return `请求失败（${error instanceof Error ? error.name : String(error)}，已忽略）`;
  }
}
/** @param {string} root @param {boolean} external */
async function main(root, external) {
  const result = checkDocumentation(root);
  console.log(
    `检查了 ${result.files.length} 个 Markdown 文件：${result.internalCount} 个内部链接。`,
  );
  for (const item of result.broken)
    console.error(`  - ${item.from} -> ${item.target}: ${item.reason}`);
  if (external) {
    const entries = [...result.external];
    for (let i = 0; i < entries.length; i += 4)
      await Promise.all(
        entries.slice(i, i + 4).map(async ([url, from]) => {
          const warning = await checkExternalUrl(url);
          if (warning) console.warn(`  警告：${from} -> ${url}：${warning}`);
        }),
      );
  }
  console.log(
    result.broken.length ? "内部链接检查失败。" : "内部链接检查通过。",
  );
  return result.broken.length ? 1 : 0;
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    process.exitCode = await main(
      path.resolve(fileURLToPath(new URL("..", import.meta.url))),
      process.argv.includes("--external"),
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
