// Build one demo: node build.js leads/<slug>.json  -> dist/<slug>/index.html
const fs = require("fs"), path = require("path");
const FONTS = {
  food:   ["Lalezar", "Lalezar"],
  dental: ["Readex Pro", "Readex+Pro:wght@500"],
  salon:  ["Aref Ruqaa", "Aref+Ruqaa:wght@700"],
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
for (const f of process.argv.slice(2)) {
  const c = JSON.parse(fs.readFileSync(f, "utf8"));
  const [font, q] = c.font ? [c.font, c.fontQuery] : FONTS[c.trade];
  const col = c.colors;
  let html = fs.readFileSync(path.join(__dirname, "template/index.html"), "utf8")
    .replaceAll("{{TITLE}}", esc(`${c.name} · نموذج من PXL`))
    .replaceAll("{{NAME_TEXT}}", esc(c.name))
    .replaceAll("{{BG}}", col.bg).replaceAll("{{INK}}", col.ink)
    .replaceAll("{{ACCENT}}", col.accent).replaceAll("{{ACCENT2}}", col.accent2 || col.accent)
    .replaceAll("{{DISPLAY_FONT}}", font).replaceAll("{{DISPLAY_FONT_Q}}", q)
    .replaceAll("{{RIBBON_A}}", c.dialect==="gulf"?"نموذج تجريبي سوّته":"نموذج تجريبي عملته")
    .replaceAll("{{RIBBON_B}}", "مخصوص لـ")
    .replaceAll("{{RIBBON_C}}", c.dialect==="gulf"?"مو الموقع الرسمي":"مش الموقع الرسمي")
    .replaceAll("{{FOOTER_A}}", "نموذج لـ")
    .replaceAll("{{FOOTER_B}}", c.dialect==="gulf"?"· الأسعار والصور للتوضيح · من":"· الأسعار والصور للتوضيح · من")
    .replaceAll("{{OG_TITLE}}", esc(c.dialect==="gulf"?`${c.name} · نموذج مسوّى لكم خصيصًا`:`${c.name} · نموذج معمول مخصوص ليكم`))
    .replaceAll("{{OG_DESC}}", esc(c.tagline))
    .replace("{{CONFIG_JSON}}", JSON.stringify(c).replace(/</g, "\\u003c"));
  const out = path.join(__dirname, "dist", c.slug);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "index.html"), html);
  fs.copyFileSync(path.join(__dirname,"template/demo.min.css"), path.join(out,"demo.css")); fs.copyFileSync(path.join(__dirname,"template/demo.min.js"), path.join(out,"demo.js"));
  fs.writeFileSync(path.join(out, "robots.txt"), "User-agent: *\nDisallow: /\n");
  fs.writeFileSync(path.join(out, "vercel.json"), JSON.stringify({ headers: [{ source: "/(.*)", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }] }, null, 2));
  console.log("built", out);
}
