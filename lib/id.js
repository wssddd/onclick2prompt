// Time-sortable IDs: p_YYYYMMDDTHHMMSS_xxxx
export function newId(prefix = "p") {
  const d = new Date();
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  const ts =
    d.getUTCFullYear().toString() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    "T" +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds());
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}_${ts}_${rand}`;
}

export function thumbIdFor(promptId) {
  return "t_" + promptId.slice(2);
}

export function slugify(s, max = 60) {
  return (
    (s || "untitled")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, max) || "untitled"
  );
}
