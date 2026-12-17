# PXL demo kit

One-page demo sites for small businesses (restaurants/cafes, dental clinics, salons), Arabic RTL, Egyptian or Gulf copy.
Each demo: menu/services, WhatsApp order/booking flow that shows the owner the exact WhatsApp message they'd get, and a CTA to PXL.

- `template/` – page shell (`index.html`), shared `demo.min.css` / `demo.min.js` (deployed as `/demo.css`, `/demo.js`).
- `leads/<slug>.json` – one config per owner (sources in /mnt/project-files/sales/demo-sprint.md).
- `samples/` – fictional cafe / dental / salon used for the kit at pxl-demo-kit.vercel.app.
- `node build.js leads/<slug>.json` → `dist/<slug>/`.

Deploy: Vercel project `pxl-<slug>-demo`, target production. The shared files are already on Vercel, so a new demo only sends its `index.html`
and references the rest by SHA (demo.css 4a1836b8…, demo.js 4bda0b91…, robots.txt 63657cbb…, vercel.json 826b478c…). If you change demo.js/css, inline it once on the next deploy.
Every page carries an "example made for X, not the official site" ribbon and noindex.
