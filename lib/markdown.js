// Markdown serializer with YAML front-matter for a Prompt record.

function yamlEscape(s) {
  if (s == null) return "";
  const str = String(s);
  if (/[:#&*!|>'"%@`\n]/.test(str) || /^\s|\s$/.test(str)) {
    return '"' + str.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
  }
  return str;
}

function yamlList(arr) {
  if (!arr || arr.length === 0) return "[]";
  return "[" + arr.map((v) => yamlEscape(v)).join(", ") + "]";
}

export function toMarkdown(prompt, { thumbPath } = {}) {
  const fm = [
    "---",
    `id: ${yamlEscape(prompt.id)}`,
    `title: ${yamlEscape(prompt.title || "Untitled")}`,
    `source: ${yamlEscape(prompt.sourceUrl || "")}`,
    `sourceTitle: ${yamlEscape(prompt.sourceTitle || "")}`,
    `created: ${new Date(prompt.createdAt).toISOString()}`,
    `updated: ${new Date(prompt.updatedAt || prompt.createdAt).toISOString()}`,
    `tags: ${yamlList(prompt.tags || [])}`,
    `sentTo: ${yamlList((prompt.sentTo || []).map((s) => s.platform))}`,
    `thumb: ${yamlEscape(thumbPath || (prompt.thumbId ? `./thumbs/${prompt.id}.png` : ""))}`,
    `wordCount: ${Number(prompt.wordCount || 0)}`,
    "---",
    "",
  ].join("\n");
  return fm + (prompt.body || "") + "\n";
}

export function countWords(s) {
  if (!s) return 0;
  return (s.trim().match(/\S+/g) || []).length;
}

export function firstLine(s, max = 120) {
  if (!s) return "";
  const line = s.split(/\r?\n/).find((l) => l.trim().length > 0) || "";
  return line.length > max ? line.slice(0, max - 1) + "…" : line;
}

export function deriveTitle(body, fallback = "Untitled prompt") {
  const line = firstLine(body, 80).trim();
  if (!line) return fallback;
  return line.replace(/^#+\s*/, "").replace(/["`*_>]+/g, "").trim() || fallback;
}
