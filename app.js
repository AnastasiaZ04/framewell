// Framewell prototype: a small hard-coded photo library that every page reads
// and changes (filter, sort, select, edit details, add to collection, archive,
// restore, delete, upload). Changes are kept in this browser's localStorage so
// they carry across pages. Add ?reset to any page URL to restore the demo data.
// There is no backend or shared data store.

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const plural = (n, word = "photo") => `${n} ${word}${n === 1 ? "" : "s"}`;
const pad = (n, len = 2) => String(n).padStart(len, "0");
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);
const hueFor = text => [...String(text)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const collectionURL = (name, archived = false) =>
  `${archived ? "archived-collection" : "collection"}.html?c=${encodeURIComponent(name)}`;

/* ---------- Toast ---------- */
function toast(html, ms = 4000) {
  let t = $(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.innerHTML = html;
  t.classList.add("show");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove("show"), ms);
  return t;
}

/* ---------- Dates ---------- */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const parseISO = iso => { const [y, m, d] = iso.split("-").map(Number); return { y, m, d }; };
const fmtDate = iso => { const { y, m, d } = parseISO(iso); return `${MONTHS[m - 1]} ${d}, ${y}`; };
function addDays(iso, days) {
  const { y, m, d } = parseISO(iso);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}
function fmtRange(dates) {
  if (!dates.length) return "";
  const sorted = [...dates].sort();
  const a = sorted[0], b = sorted[sorted.length - 1];
  if (a === b) return fmtDate(a);
  const A = parseISO(a), B = parseISO(b);
  if (A.y === B.y && A.m === B.m) return `${MONTHS[A.m - 1]} ${A.d}–${B.d}, ${A.y}`;
  if (A.y === B.y) return `${MONTHS[A.m - 1]} ${A.d} – ${MONTHS[B.m - 1]} ${B.d}, ${A.y}`;
  return `${fmtDate(a)} – ${fmtDate(b)}`;
}

/* ---------- Library data ---------- */
const LIBRARY_KEY = "framewell-library-v1";
const UNSORTED = "Not in a collection";

const SEED_COLLECTIONS = [
  { name: "Calgary Lantern Festival", prefix: "Calgary_Lantern_Festival", hue: 20, count: 18, media: "digital",
    cats: ["Events", "Night Festival"], altCats: ["Events"], start: "2026-08-14", days: 0, updated: "2026-08-15",
    filmFirst: 2 },   // the first two photos are film prints that sell out, so the sold-out look shows at the top of Add Sale
  { name: "Chen-Martinez Wedding", prefix: "Chen_Martinez", hue: 330, count: 24, media: "digital",
    cats: ["Events"], start: "2026-09-05", days: 0, updated: "2026-09-07" },
  { name: "The Land of Fire and Ice-2026", prefix: "Iceland", hue: 190, count: 30, media: "mixed",
    cats: ["Nature"], altCats: ["Nature", "Architecture"], start: "2026-10-03", days: 8, updated: "2026-10-14" },
  { name: "Lake View", prefix: "Lake_View", hue: 110, count: 14, media: "digital",
    cats: ["Nature"], start: "2026-06-02", days: 20, updated: "2026-06-25" },
  { name: "Downtown Architecture", prefix: "Downtown", hue: 260, count: 16, media: "mixed",
    cats: ["Architecture"], altCats: ["Architecture", "Night Festival"], start: "2026-05-04", days: 24, updated: "2026-05-30" },
  { name: "Autumn Prairie Series-2026", prefix: "Autumn_Prairie", hue: 40, count: 20, media: "film",
    cats: ["Nature"], start: "2026-09-20", days: 10, updated: "2026-10-12", archivedAt: "2026-10-12" },
  { name: "Mountain Light-2025", prefix: "Mountain_Light", hue: 210, count: 12, media: "digital",
    cats: ["Nature"], start: "2025-08-10", days: 5, updated: "2026-01-06", archivedAt: "2026-01-06" },
  { name: "Spring Portraits-2025", prefix: "Spring_Portraits", hue: 300, count: 15, media: "mixed",
    cats: ["Portraits"], start: "2025-04-12", days: 30, updated: "2025-07-29", archivedAt: "2025-07-29" },
];

// Sample photos (images/<folder>/<n>.jpg, credits in images/CREDITS.md). Collections with more
// photos than images reuse them in turn.
const SAMPLE_IMAGES = {
  Calgary_Lantern_Festival: ["lantern", 8], Chen_Martinez: ["wedding", 7], Iceland: ["iceland", 8],
  Lake_View: ["lake", 7], Downtown: ["downtown", 8], Autumn_Prairie: ["prairie", 10],
  Mountain_Light: ["mountain", 8], Spring_Portraits: ["portrait", 3], IMG: ["misc", 4],
};
// The photos not in a collection each get their own image, so none of them look like duplicates.
const UNSORTED_IMAGES = ["misc/1", "misc/2", "misc/3", "misc/4", "mountain/2", "lake/5"];
function sampleSrc(id) {
  const m = /^(.+)_(\d+)$/.exec(id);
  const set = m && SAMPLE_IMAGES[m[1]];
  if (!set) return null;
  const i = Number(m[2]) - 1;
  if (m[1] === "IMG") return `images/${UNSORTED_IMAGES[(i - 411) % UNSORTED_IMAGES.length]}.jpg`;
  // Each repeat starts 3 images later, so repeats don't line up as identical rows or sit side by side.
  const k = i % set[1], pass = Math.floor(i / set[1]);
  return `images/${set[0]}/${(k + pass * 3) % set[1] + 1}.jpg`;
}

function seedLibrary() {
  const photos = [];
  const collections = [];
  const addPhoto = (prefix, i, fields) => photos.push({
    id: `${prefix}_${pad(i, 3)}`, name: `${prefix}_${pad(i, 3)}`, src: sampleSrc(`${prefix}_${pad(i, 3)}`), archivedAt: null, ...fields,
  });

  SEED_COLLECTIONS.forEach(c => {
    collections.push({ name: c.name, hue: c.hue, updated: c.updated });
    for (let i = 1; i <= c.count; i++) {
      const sellOut = i <= (c.filmFirst || 0);
      const film = c.media === "film" || (c.media === "mixed" && i % 3 === 0) || sellOut;
      addPhoto(c.prefix, i, {
        ...(sellOut ? { prints: i } : {}),      // 1 print of the first photo, 2 of the second
        colls: [c.name],
        cats: [...(c.altCats && i % 4 === 0 ? c.altCats : c.cats)],
        date: addDays(c.start, c.days ? (i - 1) % (c.days + 1) : 0),
        media: film ? "film" : "digital",
        hue: (c.hue + i * 17) % 360,
        added: Date.parse(c.updated) + i * 60000,
        archivedAt: c.archivedAt || null,
      });
    }
  });

  // Favourites holds copies of photos that also live in other collections.
  collections.push({ name: "Favourites", hue: 50, updated: "2026-10-20" });
  photos.forEach(p => {
    const n = Number(p.id.slice(-3));
    if (!p.archivedAt && n % 6 === 0 && /Calgary|Iceland|Lake_View/.test(p.id)) p.colls.push("Favourites");
  });

  // A few recent photos. Every photo has to be in a collection (uploads require one), so they get their own.
  // Photos with colls: [] are still supported by the rest of the code ("Not in a collection"), just not used in the sample data.
  collections.push({ name: "November Walks", hue: 150, updated: "2026-11-03" });
  for (let i = 1; i <= 6; i++) {
    addPhoto("IMG", 411 + i, {
      colls: ["November Walks"], cats: ["Nature"], date: addDays("2026-11-01", i % 3), media: "digital",
      hue: (150 + i * 37) % 360, added: Date.parse("2026-11-03") + i * 60000,
    });
  }

  return {
    version: 1,
    categories: ["Architecture", "Nature", "Events", "Night Festival", "Portraits"],
    collections,
    photos,
  };
}

function loadLibrary() {
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && data.version === 1 && Array.isArray(data.photos) && Array.isArray(data.collections)) return data;
    }
  } catch (error) {
    console.error("Unable to load the saved library.", error);
  }
  return seedLibrary();
}

function saveLibrary({ quiet = false } = {}) {
  try {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(lib));
    return true;
  } catch (error) {
    console.error("Unable to save the library.", error);
    if (!quiet) toast("Changes couldn't be saved in this browser, so they will be lost when you leave the page.");
    return false;
  }
}

if (new URLSearchParams(location.search).has("reset")) {
  try { localStorage.removeItem(LIBRARY_KEY); localStorage.removeItem("framewell-sales-v1"); localStorage.removeItem("framewell-sales-v2"); } catch { /* storage blocked */ }
  history.replaceState(null, "", location.pathname);
}
const lib = loadLibrary();
// Libraries saved before the sample images existed: give the sample photos their image (keeps all other changes).
lib.photos.forEach(p => { if (!p.src || p.src.startsWith("images/")) p.src = sampleSrc(p.id) || p.src; });

const activePhotos = () => lib.photos.filter(p => !p.archivedAt);
const inGroup = (p, name) => (name === UNSORTED ? p.colls.length === 0 : p.colls.includes(name));
// A collection only shows up in lists and dropdowns while it has at least one active photo.
// Collections whose photos are all archived are hidden (they come back when a photo is restored),
// and collections with no photos at all are removed (see pruneCollections).
const collectionNames = () => lib.collections.filter(c => lib.photos.some(p => !p.archivedAt && p.colls.includes(c.name))).map(c => c.name);
const hasPhotos = (name, excludeIds = new Set()) => lib.photos.some(p => !excludeIds.has(p.id) && p.colls.includes(name));
function pruneCollections() {
  const gone = lib.collections.filter(c => !hasPhotos(c.name)).map(c => c.name);
  lib.collections = lib.collections.filter(c => !gone.includes(c.name));
  return gone;
}
function ensureCollection(name) {
  let c = lib.collections.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (!c) { c = { name, hue: hueFor(name), updated: new Date().toISOString() }; lib.collections.push(c); }
  return c.name;
}
function touchCollections(names) {
  const now = new Date().toISOString();   // full timestamp so the most recently touched collection sorts first
  names.forEach(n => { const c = lib.collections.find(x => x.name === n); if (c) c.updated = now; });
}
function mediaLabel(photos) {
  const kinds = new Set(photos.map(p => p.media));
  return kinds.size === 2 ? "Digital and film" : kinds.has("film") ? "Film" : "Digital";
}

/* ---------- Thumbnails ---------- */
function thumbAttrs(p, extraClass = "") {
  const img = p.src ? `;background-image:url('${p.src}')` : "";
  return `class="thumb ${p.src ? "has-img" : ""} ${extraClass}" style="--h:${p.hue}${img}"`;
}

const ENLARGE_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>`;

const MINIMIZE_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>`;

// Shows one photo large, with its name. Used by My Photos and the Upload page, so both look the same.
// The minimize button (the opposite of the enlarge icon), Esc, or clicking outside closes it.
// Minimize, not ✕, so it can't be mistaken for removing the photo.
function openPhotoZoom(p) {
  const d = makeDialog(`
    ${p.src ? `<img src="${p.src}" alt="${escapeHTML(p.name)}">`
      : `<div class="zoom-none" style="--h:${p.hue}">${escapeHTML(p.noPreview || "No preview for this photo")}</div>`}
    <div class="zoom-caption">${escapeHTML(p.name)}${p.date ? ` · Taken ${fmtDate(p.date)}` : ""}</div>
    <button type="button" class="zoom-min" data-cancel aria-label="Minimize enlarged photo" title="Minimize (Esc)">${MINIMIZE_ICON}</button>`, "zoom");
  $(".zoom-min", d).focus();
}

function photoTile(p, selected) {
  const film = p.media === "film";
  return `
    <div class="photo ${selected ? "selected" : ""}" data-id="${escapeHTML(p.id)}" role="button" tabindex="0"
         aria-pressed="${selected}" aria-label="${escapeHTML(p.name)}">
      <div ${thumbAttrs(p)}>
        <span class="check">✓</span>
        <span class="badge ${film ? "film" : ""}">${film ? "FILM" : "DIGITAL"}</span>
        <button type="button" class="zoom-btn" data-zoom aria-label="Enlarge ${escapeHTML(p.name)}" title="Enlarge">${ENLARGE_ICON}</button>
      </div>
      <div class="name" title="${escapeHTML(p.name)}">${escapeHTML(p.name)}</div>
    </div>`;
}

/* ---------- Dialogs ---------- */
function makeDialog(html, className = "") {
  const d = document.createElement("dialog");
  if (className) d.className = className;
  d.innerHTML = html;
  document.body.appendChild(d);
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", e => { if (e.target === d) d.close(); });   // click on the backdrop
  $$("[data-cancel]", d).forEach(b => b.addEventListener("click", () => d.close()));
  d.showModal();
  return d;
}

// Ask before a menu or Back link throws away unsaved work on this page.
// hasWork() says whether there is anything to lose; describe() explains what would be lost.
function guardLeaving(hasWork, describe) {
  document.addEventListener("click", e => {
    const link = e.target.closest("a[href]");
    if (!link || link.closest("dialog, .toast") || link.getAttribute("href").startsWith("#") || !hasWork()) return;
    e.preventDefault();
    const d = makeDialog(`
      <div class="d-body">
        <div class="warn-icon">!</div>
        <h2>Leave without saving?</h2>
        <p>${describe()}</p>
      </div>
      <div class="d-actions">
        <button class="btn" data-cancel>Stay on this page</button>
        <button class="btn btn-danger" data-leave>Leave and discard</button>
      </div>`);
    $("[data-leave]", d).addEventListener("click", () => { location.href = link.href; });
  });
}

// Dates can't be in the future (photos haven't been taken yet, sales haven't happened yet).
const FUTURE_DATE_MSG = "This date is in the future. Pick today or an earlier date.";
const isFuture = iso => Boolean(iso) && iso > todayISO();

// Short summary above a form; each field already says what's wrong right underneath it.
const fieldsSummary = (n, notDone) => `${n === 1 ? "1 field needs" : `${n} fields need`} attention (marked in red below). ${notDone}`;

function openDeleteDialog({ n, onDelete, onArchive, collections = [] }) {
  const names = collections.map(c => `“${escapeHTML(c)}”`).join(", ");
  const collWarning = collections.length
    ? `<p><strong>${collections.length === 1 ? `The collection ${names} will also be deleted` : `These collections will also be deleted: ${names}`}</strong>, because ${collections.length === 1 ? "it" : "they"} will have no photos left, not even archived ones.</p>`
    : "";
  const d = makeDialog(`
    <div class="d-body">
      <div class="warn-icon">!</div>
      <h2>Permanently delete ${plural(n)}?</h2>
      <p>Deletion cannot be undone.${onArchive ? ` If you might need ${n === 1 ? "it" : "them"} later, archive instead. Archived photos are hidden from your library but can be restored.` : ""}</p>
      ${collWarning}
    </div>
    <div class="d-actions">
      <button class="btn" data-cancel>Cancel</button>
      ${onArchive ? `<button class="btn" data-archive>Archive Instead</button>` : ""}
      <button class="btn btn-danger" data-delete>Delete ${n}</button>
    </div>`);
  $("[data-delete]", d).addEventListener("click", () => { d.close(); onDelete(); });
  $("[data-archive]", d)?.addEventListener("click", () => { d.close(); onArchive(); });
}

// Collections that would be left with no photos at all (active or archived) if these photos
// were moved out of them. Those collections get deleted, so the user is warned first.
function emptiedByMove(photos, context, target) {
  const ids = new Set(photos.map(p => p.id));
  const leaving = new Set(photos.flatMap(p => (context ? p.colls.filter(c => c === context) : p.colls)));
  return [...leaving].filter(name => name !== target && !lib.photos.some(q => !ids.has(q.id) && q.colls.includes(name)));
}
function moveWarningHTML(names) {
  if (!names.length) return "";
  const list = names.map(c => `“${escapeHTML(c)}”`).join(", ");
  return `<strong>${names.length === 1 ? `The collection ${list} will be deleted` : `These collections will be deleted: ${list}`}</strong> because ${names.length === 1 ? "it" : "they"} will have no photos left, not even archived ones.`;
}

// Copy or move photos into another collection. Changes the library, then calls onDone(message).
function openCollectionDialog({ photos, context, onDone }) {
  const n = photos.length;
  const options = collectionNames().filter(name => name !== context && !photos.every(p => p.colls.includes(name)));
  const hasCurrent = Boolean(context) || photos.some(p => p.colls.length);
  const from = context || (n === 1 && photos[0].colls.length === 1 ? photos[0].colls[0] : "their current collections");
  const d = makeDialog(`
    <form method="dialog" novalidate>
      <div class="d-body">
        <h2>Add ${plural(n)} to a collection</h2>
        <div class="field">
          <label for="ac-coll">Collection</label>
          <select id="ac-coll">
            ${options.map(c => `<option>${escapeHTML(c)}</option>`).join("")}
            <option value="__new" ${options.length ? "" : "selected"}>+ New collection…</option>
          </select>
        </div>
        <div class="field ${options.length ? "hidden" : ""}" id="ac-new-wrap">
          <label for="ac-new">New collection name</label>
          <input id="ac-new" type="text" placeholder="e.g. Chen-Martinez Wedding Highlights" maxlength="80">
          <div class="error-text">Enter a name for the new collection.</div>
        </div>
        <div class="field ${hasCurrent ? "" : "hidden"}">
          <span class="label">How?</span>
          <div class="options" style="flex-direction:column;align-items:flex-start">
            <label><input type="radio" name="ac-mode" value="copy" checked> Copy: keep ${n === 1 ? "it" : "them"} in ${escapeHTML(from)} too</label>
            <label><input type="radio" name="ac-mode" value="move"> Move: take ${n === 1 ? "it" : "them"} out of ${escapeHTML(from)}</label>
          </div>
        </div>
        <div class="alert alert-warn hidden" id="ac-warning" role="alert"></div>
      </div>
      <div class="d-actions">
        <button class="btn" type="button" data-cancel>Cancel</button>
        <button class="btn btn-primary" type="submit" data-ok>Add ${plural(n)}</button>
      </div>
    </form>`);
  const sel = $("#ac-coll", d), newWrap = $("#ac-new-wrap", d), newInput = $("#ac-new", d);
  const warning = $("#ac-warning", d);
  function updateWarning() {
    const move = $("input[name=ac-mode]:checked", d).value === "move";
    const target = sel.value === "__new" ? newInput.value.trim() : sel.value;
    const html = move ? moveWarningHTML(emptiedByMove(photos, context, target)) : "";
    warning.innerHTML = html;
    warning.classList.toggle("hidden", !html);
  }
  sel.addEventListener("change", () => {
    newWrap.classList.toggle("hidden", sel.value !== "__new");
    if (sel.value === "__new") newInput.focus();
    updateWarning();
  });
  $$("input[name=ac-mode]", d).forEach(r => r.addEventListener("change", updateWarning));
  newInput.addEventListener("input", () => { newWrap.classList.remove("invalid"); updateWarning(); });
  $("form", d).addEventListener("submit", e => {
    e.preventDefault();
    const typed = newInput.value.trim();
    if (sel.value === "__new" && !typed) { newWrap.classList.add("invalid"); newInput.focus(); return; }
    const target = sel.value === "__new" ? ensureCollection(typed) : sel.value;
    const mode = $("input[name=ac-mode]:checked", d).value;
    const touched = new Set([target]);
    photos.forEach(p => {
      if (mode === "move") {
        p.colls.forEach(c => { if (!context || c === context) touched.add(c); });
        p.colls = context ? p.colls.filter(c => c !== context) : [];
      }
      if (!p.colls.includes(target)) p.colls.push(target);
    });
    touchCollections(touched);
    const gone = pruneCollections();
    d.close();
    const alsoGone = gone.length ? ` ${gone.length === 1 ? `“${escapeHTML(gone[0])}” was deleted because it is now empty.` : `${gone.length} empty collections were deleted.`}` : "";
    onDone(`${plural(n)} ${mode === "copy" ? "copied" : "moved"} to ${escapeHTML(target)}.${alsoGone} <a href="${collectionURL(target)}">View collection</a>`);
  });
}

/* ---------- Edit Details panel (drawer) ---------- */
// Follows the current selection while open: selecting more photos updates it,
// and edits you have already made are kept. Only changed fields are applied.
const EditPanel = (() => {
  let drawer = null, ctx = null, dirty = null;

  function ensure() {
    if (drawer) return;
    drawer = document.createElement("aside");
    drawer.className = "drawer";
    drawer.setAttribute("aria-label", "Photo details");
    document.body.appendChild(drawer);
    drawer.addEventListener("input", onInput);
    drawer.addEventListener("change", onInput);
    drawer.addEventListener("click", onClick);
    document.addEventListener("keydown", e => { if (e.key === "Escape" && ctx && !$("dialog[open]")) close(); });
  }

  function open(context) {
    ensure();
    ctx = context;
    dirty = { cats: {} };
    render();
    requestAnimationFrame(() => drawer.classList.add("open"));
    document.body.classList.add("drawer-open");
  }

  function close() {
    if (!drawer) return;
    drawer.classList.remove("open");
    document.body.classList.remove("drawer-open");
    ctx = null;
  }

  function refresh() {
    if (!ctx) return;
    if (!ctx.selected().length) { close(); return; }
    render();
  }

  function render() {
    const sel = ctx.selected();
    const n = sel.length, single = n === 1, p = sel[0];
    if (dirty.nameFor && dirty.nameFor !== p.id) { delete dirty.name; delete dirty.nameFor; }

    const common = fn => { const vals = new Set(sel.map(fn)); return vals.size === 1 ? [...vals][0] : null; };
    const sharedDate = common(x => x.date), sharedMedia = common(x => x.media);
    const memberships = collectionNames().concat(UNSORTED)
      .map(name => ({ name, count: sel.filter(x => inGroup(x, name)).length }))
      .filter(m => m.count);
    const current = single && p.colls.length === 1 ? p.colls[0] : null;
    const move = dirty.move ?? "";
    const dateValue = dirty.date ?? sharedDate ?? "";

    let dateHint = "Format: YYYY-MM-DD, or pick from the calendar.";
    if (!single && dirty.date) dateHint = `All ${n} photos will be set to ${fmtDate(dirty.date)}. <button type="button" class="link-btn" data-reset-date>Keep unchanged</button>`;
    else if (!single && sharedDate) dateHint = `All ${n} photos were taken on ${fmtDate(sharedDate)}. Pick a new date to change them all.`;
    else if (!single) dateHint = `Unchanged: these photos have different capture dates. Pick a date from the calendar to give them all the same one.`;

    const preview = single
      ? `<button type="button" ${thumbAttrs(p, "preview zoomable")} data-drawer-zoom aria-label="Enlarge ${escapeHTML(p.name)}" title="Click to enlarge">
           <span class="zoom-btn" aria-hidden="true">${ENLARGE_ICON}</span></button>`
      : `<div ${thumbAttrs(p, "preview stack")}></div>`;

    drawer.innerHTML = `
      <header>
        <div>
          <h2>Photo Details</h2>
          <span class="scope">${single ? "Editing 1 photo" : `Editing ${n} photos`}</span>
        </div>
        <button class="icon-btn" data-close aria-label="Close">✕</button>
      </header>
      <div class="body">
        ${preview}
        ${single ? `
          <div class="field" id="ed-name-field">
            <label for="ed-name">Photo Name</label>
            <input id="ed-name" type="text" maxlength="120" value="${escapeHTML(dirty.name ?? p.name)}">
            <div class="error-text">The photo needs a name.</div>
          </div>` : `
          <div class="alert alert-ok">Only the fields you change will be applied. Fields marked “Unchanged” keep each photo’s current value. Selecting more photos updates this panel.</div>`}
        <div class="field" id="ed-coll-field">
          <label for="ed-coll">Collection</label>
          <div class="hint in-colls">${single ? "Currently in" : "Selected photos are in"}:
            ${memberships.map(m => `<span class="chip">${escapeHTML(m.name)}${!single && m.count < n ? ` (${m.count} of ${n})` : ""}</span>`).join("")}
          </div>
          <div class="row">
            <select id="ed-coll">
              <option value="" ${move === "" ? "selected" : ""}>${current ? `${escapeHTML(current)} (current)` : "Unchanged"}</option>
              ${collectionNames().filter(c => c !== current).map(c =>
                `<option ${move === c ? "selected" : ""}>${escapeHTML(c)}</option>`).join("")}
              <option value="__new" ${move === "__new" ? "selected" : ""}>+ New collection…</option>
            </select>
            <button class="btn" type="button" data-panel-collection>Add to Collection</button>
          </div>
          <div class="${move === "__new" ? "" : "hidden"}" id="ed-coll-new-wrap" style="margin-top:8px">
            <input id="ed-coll-new" type="text" maxlength="80" placeholder="New collection name" value="${escapeHTML(dirty.newColl || "")}">
          </div>
          <div class="hint">Changing this moves the photo${single ? "" : "s"} out of ${escapeHTML(ctx.context || (current ? current : "their current collections"))}. To keep ${single ? "it" : "them"} there too, use “Add to Collection”.</div>
          ${(html => `<div class="alert alert-warn ${html ? "" : "hidden"}" id="ed-move-warning" role="alert" style="margin-top:8px">${html}</div>`)(editMoveWarning(sel))}
          <div class="error-text">Enter a name for the new collection.</div>
        </div>
        <div class="field">
          <span class="label">Category</span>
          <div class="options">
            ${lib.categories.map(c => {
              const count = sel.filter(x => x.cats.includes(c)).length;
              const state = c in dirty.cats ? dirty.cats[c] : count === n ? true : count === 0 ? false : "some";
              return `<label><input type="checkbox" data-cat="${escapeHTML(c)}" ${state === true ? "checked" : ""} ${state === "some" ? "data-some" : ""}> ${escapeHTML(c)}${state === "some" ? ` <span class="mixed">(${count} of ${n})</span>` : ""}</label>`;
            }).join("")}
          </div>
        </div>
        <div class="field" id="ed-date-field">
          <label for="ed-date">Photo Capture Date</label>
          <input id="ed-date" type="date" max="${todayISO()}" value="${dateValue}">
          <div class="hint" id="ed-date-hint">${dateHint}</div>
          <div class="error-text">${FUTURE_DATE_MSG}</div>
        </div>
        <div class="field">
          <span class="label">Media Type</span>
          <div class="options">
            ${single ? "" : `<label><input type="radio" name="ed-media" value="" ${!dirty.media ? "checked" : ""}> Unchanged <span class="mixed">${sharedMedia ? `(all ${sharedMedia})` : "(mixed)"}</span></label>`}
            ${["digital", "film"].map(m => {
              const checked = (dirty.media ?? (single ? p.media : "")) === m;
              return `<label><input type="radio" name="ed-media" value="${m}" ${checked ? "checked" : ""}> ${capitalize(m)}</label>`;
            }).join("")}
          </div>
        </div>
        ${priceField(sel)}
        ${printsField(sel)}
      </div>
      <footer>
        <button class="btn" data-close>Cancel</button>
        <button class="btn btn-primary" data-save>Save changes${single ? "" : ` to ${n} photos`}</button>
      </footer>`;
    $$("input[data-some]", drawer).forEach(box => { box.indeterminate = true; });
  }

  function onInput(e) {
    const t = e.target;
    if (t.id === "ed-name") { dirty.name = t.value; dirty.nameFor = ctx.selected()[0].id; $("#ed-name-field", drawer).classList.remove("invalid"); }
    if (t.id === "ed-coll") {
      dirty.move = t.value;
      $("#ed-coll-new-wrap", drawer).classList.toggle("hidden", t.value !== "__new");
      if (t.value === "__new" && e.type === "change") $("#ed-coll-new", drawer).focus();
    }
    if (t.id === "ed-coll-new") { dirty.newColl = t.value; $("#ed-coll-field", drawer).classList.remove("invalid"); }
    if (t.id === "ed-coll" || t.id === "ed-coll-new") {
      const html = editMoveWarning(ctx.selected());
      const box = $("#ed-move-warning", drawer);
      box.innerHTML = html;
      box.classList.toggle("hidden", !html);
    }
    if (t.dataset.cat) { dirty.cats[t.dataset.cat] = t.checked; t.parentElement.querySelector(".mixed")?.remove(); }
    if (t.id === "ed-date" && e.type === "change") {
      if (isFuture(t.value)) { delete dirty.date; $("#ed-date-field", drawer).classList.add("invalid"); return; }
      if (t.value) dirty.date = t.value; else delete dirty.date;
      render();
    }
    if (t.name === "ed-media") { if (t.value) dirty.media = t.value; else delete dirty.media; render(); }
    if (t.id === "ed-price") {
      $("#ed-price-field", drawer).classList.remove("invalid");
      if (t.value === "") delete dirty.price; else dirty.price = Number(t.value);
    }
    if (t.id === "ed-prints") {
      $("#ed-prints-field", drawer).classList.remove("invalid");
      if (t.value === "") { delete dirty.prints; return; }
      dirty.prints = Number(t.value);
      const sold = Number(t.min);
      if (Number.isInteger(dirty.prints) && dirty.prints >= sold) {
        const left = dirty.prints - sold;
        $("#ed-prints-hint", drawer).innerHTML = `${sold} sold · ${left === 0 ? "<strong>Sold out</strong>" : `${left} left to sell`}`;
      }
    }
  }

  function onClick(e) {
    if (e.target.closest("[data-close]")) close();
    if (e.target.closest("[data-drawer-zoom]")) openPhotoZoom(ctx.selected()[0]);
    if (e.target.closest("[data-reset-date]")) { delete dirty.date; render(); }
    if (e.target.closest("[data-save]")) save();
    if (e.target.closest("[data-panel-collection]")) {
      const c = ctx;
      openCollectionDialog({
        photos: c.selected(), context: c.context,
        onDone: msg => { c.onChange(); toast(msg); refresh(); },
      });
    }
  }

  // The photo as it will be sold once the panel is saved (media type changes whether it is a print).
  const pendingListing = p => listingFor({ ...p, media: dirty.media ?? p.media, byMedia: dirty.media ? true : p.byMedia });

  // Listed price: for one photo it shows the current price; for several it is blank (unchanged) and sets them all.
  function priceField(sel) {
    const single = sel.length === 1;
    const value = dirty.price ?? (single ? listingFor(sel[0]).price ?? "" : "");
    return `
      <div class="field" id="ed-price-field">
        <label for="ed-price">Listed price (CAD)</label>
        <input id="ed-price" type="number" min="0.01" max="99999" step="0.01" value="${value}" placeholder="${single ? "Not set" : "Unchanged"}" style="max-width:140px">
        <div class="hint">${single ? "Used as the default amount when you record a sale of this photo." : "Leave blank to keep each photo's price, or enter one price to give to them all."}</div>
        <div class="error-text">Enter a price greater than 0.</div>
      </div>`;
  }

  // "Prints available" field: only for a single photo that is sold as a print.
  function printsField(sel) {
    if (sel.length !== 1) return "";
    const p = sel[0], listing = pendingListing(p);
    if (listing.stock === null) return "";
    const sold = soldCounts(savedSales()).get(p.id) || 0;
    const made = dirty.prints ?? listing.stock;
    const left = Math.max(0, made - sold);
    return `
      <div class="field" id="ed-prints-field">
        <label for="ed-prints">Number of prints made</label>
        <input id="ed-prints" type="number" min="${sold}" max="999" step="1" value="${made}" style="max-width:120px">
        <div class="hint" id="ed-prints-hint">${sold} sold · ${left === 0 ? "<strong>Sold out</strong>" : `${left} left to sell`}</div>
        <div class="error-text">Enter a whole number of at least ${sold}, because ${sold} ${sold === 1 ? "print has" : "prints have"} already been sold.</div>
      </div>`;
  }

  // Warning shown when the chosen "move to" collection would leave the old one empty.
  function editMoveWarning(sel) {
    const target = dirty.move === "__new" ? (dirty.newColl || "").trim() : dirty.move;
    return target ? moveWarningHTML(emptiedByMove(sel, ctx.context, target)) : "";
  }

  function save() {
    const sel = ctx.selected();
    const n = sel.length, single = n === 1;
    const newName = single && dirty.name !== undefined ? dirty.name.trim() : null;
    if (newName === "") { $("#ed-name-field", drawer).classList.add("invalid"); $("#ed-name", drawer).focus(); return; }
    const typedColl = (dirty.newColl || "").trim();
    if (dirty.move === "__new" && !typedColl) { $("#ed-coll-field", drawer).classList.add("invalid"); $("#ed-coll-new", drawer).focus(); return; }
    if (dirty.price !== undefined && !(dirty.price > 0 && dirty.price <= 99999)) {
      const field = $("#ed-price-field", drawer);
      field.classList.add("invalid"); $("#ed-price", drawer).focus(); field.scrollIntoView({ block: "nearest" }); return;
    }
    const printsInput = $("#ed-prints", drawer);
    if (printsInput && dirty.prints !== undefined) {
      const v = dirty.prints;
      if (!Number.isInteger(v) || v < Number(printsInput.min) || v > 999) {
        const field = $("#ed-prints-field", drawer);
        field.classList.add("invalid"); printsInput.focus(); field.scrollIntoView({ block: "nearest" }); return;
      }
    }
    const dateField = $("#ed-date-field", drawer);
    if (isFuture($("#ed-date", drawer).value)) { dateField.classList.add("invalid"); $("#ed-date", drawer).focus(); dateField.scrollIntoView({ block: "nearest" }); return; }
    const target = dirty.move === "__new" ? ensureCollection(typedColl) : dirty.move || null;

    // Nothing actually changed: say so instead of claiming the photos were saved.
    const snapshot = () => JSON.stringify(sel.map(p => [p.name, p.colls, [...p.cats].sort(), p.date, p.media, p.prints, p.price]));
    const before = snapshot();

    const touched = new Set();
    sel.forEach(p => {
      if (newName) p.name = newName;
      if (target) {
        p.colls.forEach(c => { if (!ctx.context || c === ctx.context) touched.add(c); });
        p.colls = ctx.context ? p.colls.filter(c => c !== ctx.context) : [];
        if (!p.colls.includes(target)) p.colls.push(target);
        touched.add(target);
      }
      Object.entries(dirty.cats).forEach(([cat, on]) => {
        p.cats = p.cats.filter(c => c !== cat);
        if (on) p.cats.push(cat);
      });
      if (dirty.date) p.date = dirty.date;
      if (dirty.media) { p.media = dirty.media; p.byMedia = true; }   // sold as print/licence by its media from now on
      if (single && printsInput && dirty.prints !== undefined) p.prints = dirty.prints;
      // Only store a price that differs from what it already is, so an untouched value isn't saved as an override.
      if (dirty.price !== undefined && Math.round(dirty.price * 100) / 100 !== listingFor(p).price) p.price = Math.round(dirty.price * 100) / 100;
      p.colls.forEach(c => touched.add(c));
    });
    if (snapshot() === before) {
      pruneCollections();       // drops a "+ New collection" that ended up with no photos
      close();
      toast(`No changes to save. ${single ? "This photo's" : "These photos'"} details are the same as before.`);
      return;
    }
    touchCollections(touched);
    const gone = pruneCollections();

    const moved = target ? ` and moved to ${escapeHTML(target)}` : "";
    const alsoGone = gone.length ? ` ${gone.length === 1 ? `“${escapeHTML(gone[0])}” was deleted because it is now empty.` : `${gone.length} empty collections were deleted.`}` : "";
    const msg = (single ? `“${escapeHTML(sel[0].name)}” saved${moved}.` : `Changes saved to ${n} photos${moved}.`) + alsoGone;
    const onSave = ctx.onSave;
    close();
    onSave(msg);
  }

  return { open, close, refresh };
})();

/* ---------- Photo views: All Photos, a collection, an archived collection ---------- */
function filtersMarkup() {
  return `
    <summary>Filters</summary>
    <div class="filter-group">
      <h3>Media Type</h3>
      <label><input type="checkbox" data-f-media value="digital" checked> Digital</label>
      <label><input type="checkbox" data-f-media value="film" checked> Film</label>
    </div>
    <div class="filter-group">
      <h3>Category</h3>
      ${lib.categories.map(c => `<label><input type="checkbox" data-f-cat value="${escapeHTML(c)}"> ${escapeHTML(c)}</label>`).join("")}
    </div>
    <div class="filter-group">
      <h3>Capture Date</h3>
      <label class="date-label" for="f-from">From</label>
      <input id="f-from" type="date" data-f-from>
      <label class="date-label" for="f-to">To</label>
      <input id="f-to" type="date" data-f-to>
      <div class="hint error-text-inline hidden" data-f-date-warn>“From” is after “To”, so no photos can match.</div>
    </div>
    <button type="button" class="link-btn" data-clear-filters>Clear filters</button>`;
}

const SORTERS = {
  added: (a, b) => b.added - a.added,
  date: (a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, undefined, { numeric: true }),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
  archived: (a, b) => (b.archivedAt || "").localeCompare(a.archivedAt || "") || a.name.localeCompare(b.name, undefined, { numeric: true }),
};

function setupPhotoView(root) {
  const grid = $(".grid[data-view]", root);
  const kind = grid.dataset.view;            // all | collection | archived
  const params = new URLSearchParams(location.search);
  const bar = $(".bulk-bar");
  const countEl = $("[data-view-count]", root);
  const sortSel = $("[data-sort]", root);
  const filtersEl = $("[data-filters]", root);
  const selectAllBtn = $("[data-select-all]", root);
  const deselectAllBtn = $("[data-deselect-all]", root);
  const selected = new Set();
  let visible = [];

  // Tells first-time users that photos can be selected, and what they can do with them.
  const selectHint = document.createElement("span");
  selectHint.className = "subtitle select-hint";
  selectHint.textContent = (kind === "archived"
    ? "Click photos to select them, then restore or delete."
    : "Click photos to select them, then archive, edit or delete.") + " Double-click a photo to see it larger.";
  // Its own line under the toolbar, so it never pushes the buttons or Sort by around.
  countEl?.closest(".toolbar")?.after(selectHint);

  let groupName = null;
  if (kind === "collection") groupName = params.get("c") || collectionNames()[0];
  if (kind === "archived") groupName = params.get("c") || archivedGroups()[0]?.name || "";
  const context = groupName && groupName !== UNSORTED ? groupName : null;

  if (kind === "collection" && !lib.collections.some(c => c.name === groupName)) {
    $("[data-view-title]", root).textContent = "Collection not found";
    $("[data-view-meta]", root).innerHTML = `It may have been renamed or removed. <a class="link-btn" href="collections.html">Back to Collections</a>`;
    root.querySelector(".library")?.classList.add("hidden");
    $$("[data-select-all], [data-deselect-all], [data-sort]", root).forEach(el => el.closest(".group")?.classList.add("hidden"));
    return;
  }
  if (groupName) {
    $("[data-view-title]", root).textContent = groupName;
    document.title = `${groupName}${kind === "archived" ? " (Archived)" : ""} – Framewell`;
  }

  const base = () => {
    if (kind === "all") return activePhotos();
    if (kind === "collection") return activePhotos().filter(p => p.colls.includes(groupName));
    return lib.photos.filter(p => p.archivedAt && inGroup(p, groupName));
  };

  // Filters
  const filters = { media: new Set(["digital", "film"]), cats: new Set(), from: "", to: "" };
  filtersEl.innerHTML = filtersMarkup();
  // On phones the filters would fill the whole first screen, so start them collapsed.
  if (window.matchMedia("(max-width: 760px)").matches) filtersEl.open = false;
  const isFiltering = () => filters.media.size < 2 || filters.cats.size > 0 || filters.from || filters.to;
  const activeFilterCount = () => (filters.media.size < 2 ? 1 : 0) + filters.cats.size + (filters.from ? 1 : 0) + (filters.to ? 1 : 0);
  filtersEl.addEventListener("change", e => {
    const t = e.target;
    if (t.matches("[data-f-media]")) t.checked ? filters.media.add(t.value) : filters.media.delete(t.value);
    if (t.matches("[data-f-cat]")) t.checked ? filters.cats.add(t.value) : filters.cats.delete(t.value);
    if (t.matches("[data-f-from]")) filters.from = t.value;
    if (t.matches("[data-f-to]")) filters.to = t.value;
    render();
  });
  function clearFilters() {
    filters.media = new Set(["digital", "film"]); filters.cats.clear(); filters.from = filters.to = "";
    $$("[data-f-media]", filtersEl).forEach(b => { b.checked = true; });
    $$("[data-f-cat]", filtersEl).forEach(b => { b.checked = false; });
    $("[data-f-from]", filtersEl).value = $("[data-f-to]", filtersEl).value = "";
    render();
  }
  $("[data-clear-filters]", filtersEl).addEventListener("click", clearFilters);
  sortSel.addEventListener("change", render);

  function render() {
    const all = base();
    const shown = all.filter(p =>
      filters.media.has(p.media) &&
      (!filters.cats.size || p.cats.some(c => filters.cats.has(c))) &&
      (!filters.from || p.date >= filters.from) &&
      (!filters.to || p.date <= filters.to));
    visible = shown.sort(SORTERS[sortSel.value] || SORTERS.added);
    const ids = new Set(visible.map(p => p.id));
    [...selected].forEach(id => { if (!ids.has(id)) selected.delete(id); });

    grid.innerHTML = visible.map(p => photoTile(p, selected.has(p.id))).join("") || `
      <div class="empty">
        ${all.length
          ? `No photos match your filters. <button type="button" class="link-btn" data-clear>Clear filters</button>`
          : kind === "archived"
            ? `Nothing left here. Every photo has been restored or deleted. <a class="link-btn" href="archived.html">Back to Archived Photos</a>`
            : kind === "collection"
              ? `This collection is empty. Every photo has been archived, moved or deleted. <a class="link-btn" href="collections.html">Back to Collections</a>`
              : `No photos yet. <a class="link-btn" href="upload.html">Upload photos</a>`}
      </div>`;
    $("[data-clear]", grid)?.addEventListener("click", clearFilters);

    countEl && (countEl.textContent = isFiltering() ? `${visible.length} of ${plural(all.length)}` : plural(all.length));
    const n = activeFilterCount();
    $("summary", filtersEl).textContent = n ? `Filters (${n} active)` : "Filters";
    $("[data-f-date-warn]", filtersEl).classList.toggle("hidden", !(filters.from && filters.to && filters.from > filters.to));
    const meta = $("[data-view-meta]", root);
    if (meta && groupName) {
      const range = fmtRange(all.map(p => p.date));
      meta.textContent = kind === "archived"
        ? [plural(all.length), all.length ? `Archived ${fmtDate(all.map(p => p.archivedAt).sort().pop())}` : ""].filter(Boolean).join(" · ")
        : [plural(all.length), all.length ? mediaLabel(all) : "", range].filter(Boolean).join(" · ");
    }
    update();
  }

  const selectedPhotos = () => lib.photos.filter(p => selected.has(p.id));

  function update() {
    const n = selected.size;
    bar.classList.toggle("show", n > 0);
    deselectAllBtn?.classList.toggle("hidden", n === 0);
    // Hide the hint without removing its line, so the photos don't jump when the first one is selected.
    selectHint.classList.toggle("hidden", !visible.length);
    selectHint.style.visibility = n > 0 ? "hidden" : "";
    $(".count", bar).textContent = `${n} selected`;
    $$("[data-count-label]", bar).forEach(b => { b.textContent = `${b.dataset.countLabel} ${n}`; });
    EditPanel.refresh();
  }

  function commit() { saveLibrary(); render(); }
  function clear() {
    selected.clear();
    $$(".photo.selected", grid).forEach(el => { el.classList.remove("selected"); el.setAttribute("aria-pressed", "false"); });
    update();
  }

  function toggle(el) {
    const id = el.dataset.id;
    selected.has(id) ? selected.delete(id) : selected.add(id);
    el.classList.toggle("selected", selected.has(id));
    el.setAttribute("aria-pressed", String(selected.has(id)));
    update();
  }
  grid.addEventListener("click", e => {
    const el = e.target.closest(".photo");
    if (!el) return;
    // The enlarge button opens the photo big instead of selecting it.
    if (e.target.closest("[data-zoom]")) { openPhotoZoom(lib.photos.find(p => p.id === el.dataset.id)); return; }
    if (e.detail > 1) return;            // second click of a double-click: handled below
    toggle(el);
  });
  // Double-click enlarges. Its first click already toggled the selection, so undo that: selection stays as it was.
  grid.addEventListener("dblclick", e => {
    const el = e.target.closest(".photo");
    if (!el || e.target.closest("[data-zoom]")) return;
    toggle(el);
    openPhotoZoom(lib.photos.find(p => p.id === el.dataset.id));
  });
  grid.addEventListener("keydown", e => {
    if (e.target.closest("[data-zoom]")) return;     // Enter on the enlarge button = its own click
    const el = e.target.closest(".photo");
    if (el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(el); }
  });
  selectAllBtn?.addEventListener("click", () => {
    visible.forEach(p => selected.add(p.id));
    $$(".photo", grid).forEach(el => { el.classList.add("selected"); el.setAttribute("aria-pressed", "true"); });
    update();
  });
  deselectAllBtn?.addEventListener("click", clear);

  function setArchived(photos, value) {
    const before = photos.map(p => [p, p.archivedAt]);
    photos.forEach(p => { p.archivedAt = value; });
    touchCollections(new Set(photos.flatMap(p => p.colls)));
    selected.clear();
    commit();
    return () => { before.forEach(([p, old]) => { p.archivedAt = old; }); commit(); };
  }

  function archive(photos) {
    const n = photos.length;
    const undo = setArchived(photos, todayISO());
    const t = toast(`${plural(n)} archived. <a href="archived.html">View Archived Photos</a> · <button class="link-btn" data-undo>Undo</button>`, 8000);
    $("[data-undo]", t).addEventListener("click", () => {
      undo();
      toast(`Archive undone. ${n === 1 ? "The photo is" : `${plural(n)} are`} back in your library.`);
    }, { once: true });
  }

  bar.addEventListener("click", e => {
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (!action) return;
    const photos = selectedPhotos();
    const n = photos.length;
    if (!n) return;

    if (action === "edit") {
      EditPanel.open({
        selected: selectedPhotos, context,
        onChange: commit,
        onSave: msg => { selected.clear(); commit(); toast(msg); },
      });
    }
    if (action === "collection") {
      openCollectionDialog({ photos, context, onDone: msg => { selected.clear(); commit(); toast(msg); } });
    }
    if (action === "archive") archive(photos);
    if (action === "restore") {
      const undo = setArchived(photos, null);
      const link = context ? `<a href="${collectionURL(context)}">View ${escapeHTML(context)}</a>` : `<a href="photos.html">View All Photos</a>`;
      const t = toast(`${plural(n)} restored to your library. ${link} · <button class="link-btn" data-undo>Undo</button>`, 8000);
      $("[data-undo]", t).addEventListener("click", () => { undo(); toast("Restore undone."); }, { once: true });
    }
    if (action === "delete") {
      // Collections that would be left with no photos at all (active or archived) get deleted too.
      const ids = new Set(photos.map(p => p.id));
      const emptied = [...new Set(photos.flatMap(p => p.colls))].filter(name => !hasPhotos(name, ids));
      openDeleteDialog({
        n,
        collections: emptied,
        onDelete: () => {
          lib.photos = lib.photos.filter(p => !ids.has(p.id));
          const gone = pruneCollections();
          touchCollections(new Set(photos.flatMap(p => p.colls)));   // collections that lost photos count as updated
          selected.clear();
          commit();
          const alsoGone = gone.length ? ` ${gone.length === 1 ? `The collection “${escapeHTML(gone[0])}” was also deleted.` : `${gone.length} empty collections were also deleted.`}` : "";
          toast(`${plural(n)} permanently deleted.${alsoGone}`);
        },
        onArchive: kind === "archived" ? null : () => archive(photos),
      });
    }
  });

  render();
}

/* ---------- Collection cards: Collections and Archived Photos ---------- */
function activeGroups() {
  const active = activePhotos();
  return lib.collections.map(c => {
    const photos = active.filter(p => p.colls.includes(c.name));
    return { ...c, photos, hidden: !photos.length };   // fully archived collections live under Archived
  }).filter(g => !g.hidden);
}

function archivedGroups() {
  const archived = lib.photos.filter(p => p.archivedAt);
  const groups = lib.collections.map(c => c.name).concat(UNSORTED).map(name => {
    const photos = archived.filter(p => inGroup(p, name));
    const c = lib.collections.find(x => x.name === name);
    return { name, hue: c ? c.hue : 0, photos, archivedAt: photos.map(p => p.archivedAt).sort().pop() };
  });
  return groups.filter(g => g.photos.length).sort((a, b) => b.archivedAt.localeCompare(a.archivedAt));
}

function setupCollectionsList(section) {
  const archived = section.dataset.list === "archived";
  const root = section.closest("main");
  const sortSel = $("[data-sort]", root);
  const countEl = $("[data-view-count]", root);

  function render() {
    const groups = archived ? archivedGroups() : activeGroups();
    const sort = sortSel.value;
    const latest = g => g.photos.map(p => p.date).sort().pop() || "";
    groups.sort(sort === "name" ? (a, b) => a.name.localeCompare(b.name)
      : sort === "shoot" ? (a, b) => latest(b).localeCompare(latest(a))
      : archived ? (a, b) => b.archivedAt.localeCompare(a.archivedAt)
      : (a, b) => b.updated.localeCompare(a.updated));

    section.innerHTML = groups.map(g => {
      const cover = g.photos.find(p => p.src) || { hue: g.hue };
      const meta = archived
        ? `${plural(g.photos.length)} · Archived ${fmtDate(g.archivedAt)}`
        : [plural(g.photos.length), fmtRange(g.photos.map(p => p.date))].filter(Boolean).join(" · ");
      return `
        <a class="collection" href="${collectionURL(g.name, archived)}">
          <div ${thumbAttrs(cover)}></div>
          <div class="title">${escapeHTML(g.name)}</div>
          <div class="meta">${meta}</div>
        </a>`;
    }).join("") || `<div class="empty">${archived
      ? `No archived photos. To hide photos you don't need right now without deleting them, select them in <a class="link-btn" href="photos.html">All Photos</a> and press Archive. They will show up here.`
      : `No collections yet. To make one, <a class="link-btn" href="upload.html">upload photos</a> and choose “+ New collection”, or select photos in <a class="link-btn" href="photos.html">All Photos</a> and press Edit Details.`}</div>`;
    if (countEl) countEl.textContent = plural(groups.length, "collection");
  }
  sortSel.addEventListener("change", render);
  render();
}

/* ---------- Upload page ---------- */
const UPLOAD_TYPES = ["jpg", "jpeg", "png", "tif", "tiff", "cr3", "nef", "arw"];
const DECODABLE = ["jpg", "jpeg", "png", "tif", "tiff"];
const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
const fmtSize = b => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

function setupUpload(form) {
  const files = [];              // { id, file, name, ext, size, url, thumb, hue, ready, details }
  const emptyDetails = () => ({ coll: "", newColl: "", cats: [], date: "", media: "", price: "" });
  let shared = emptyDetails();
  let applyAll = true;
  let activeId = null;
  let nextId = 1;

  const el = id => $(`#${id}`, form);
  const dropzone = el("dropzone"), fileInput = el("up-files"), grid = el("upload-grid");
  const fileErrors = el("file-errors"), formErrors = el("up-errors");
  const coll = el("up-coll"), newWrap = el("up-new-wrap"), newInput = el("up-new"), target = el("up-target");
  const catsBox = el("up-cats"), dateInput = el("up-date"), priceInput = el("up-price"), applyBox = el("up-apply-all");
  const submit = el("up-submit");

  const active = () => files.find(f => f.id === activeId) || null;
  const current = () => (applyAll ? shared : active()?.details || shared);
  const cloneDetails = d => ({ ...d, cats: [...d.cats] });

  coll.innerHTML = `<option value="">Choose a collection…</option>
    ${collectionNames().map(c => `<option>${escapeHTML(c)}</option>`).join("")}
    <option value="__new">+ New collection…</option>`;

  function renderCats(checked) {
    catsBox.innerHTML = lib.categories.map(c =>
      `<label><input type="checkbox" value="${escapeHTML(c)}" ${checked.includes(c) ? "checked" : ""}> ${escapeHTML(c)}</label>`).join("");
  }

  function writeFields(d) {
    coll.value = d.coll;
    newInput.value = d.newColl;
    renderCats(d.cats);
    dateInput.value = d.date;
    priceInput.value = d.price ?? "";
    $$("input[name=up-media]", form).forEach(r => { r.checked = r.value === d.media; });
    showTarget();
  }
  function readFields() {
    return {
      coll: coll.value,
      newColl: newInput.value,
      cats: $$("input:checked", catsBox).map(b => b.value),
      date: dateInput.value,
      media: $("input[name=up-media]:checked", form)?.value || "",
      price: priceInput.value,
    };
  }
  function showTarget() {
    const name = coll.value === "__new" ? newInput.value.trim() : coll.value;
    newWrap.classList.toggle("hidden", coll.value !== "__new");
    target.textContent = name ? `Uploading to: ${name}` : "";
  }

  function missingFields(d) {
    const missing = [];
    if (!d.coll || (d.coll === "__new" && !d.newColl.trim())) missing.push(["Collection", "f-coll"]);
    if (!d.cats.length) missing.push(["Category", "f-cat"]);
    if (!d.date) missing.push(["Photo Capture Date", "f-date"]);
    else if (isFuture(d.date)) missing.push(["a Photo Capture Date that isn't in the future", "f-date"]);
    if (!d.media) missing.push(["Media Type", "f-media"]);
    if (d.price !== "" && d.price != null && !(Number(d.price) > 0 && Number(d.price) <= 99999)) missing.push(["a Listed price above 0 (or leave it blank)", "f-price"]);
    return missing;
  }
  const dateError = $("#f-date .error-text", form);
  const setDateError = date => { dateError.textContent = isFuture(date) ? FUTURE_DATE_MSG : "Enter the date the photos were taken."; };
  function markInvalid(d) {
    setDateError(d.date);
    const missing = missingFields(d).map(([, id]) => id);
    ["f-coll", "f-cat", "f-date", "f-media", "f-price"].forEach(id => el(id).classList.toggle("invalid", missing.includes(id)));
  }
  function clearInvalid() {
    ["f-coll", "f-cat", "f-date", "f-media", "f-price"].forEach(id => el(id).classList.remove("invalid"));
    formErrors.classList.add("hidden");
  }

  // Detail fields write straight into the current details (shared or the active photo's).
  $("aside", form).addEventListener("input", e => {
    if (e.target === applyBox) return;
    Object.assign(current(), readFields());
    showTarget();
    clearFieldError(e.target);
  });
  $("aside", form).addEventListener("change", e => {
    if (e.target === applyBox) return;
    Object.assign(current(), readFields());
    clearFieldError(e.target);
  });
  // Clear a field's error once it's fixed, but flag a future capture date right away.
  function clearFieldError(target) {
    target.closest(".field.invalid")?.classList.remove("invalid");
    if (target === dateInput && isFuture(dateInput.value)) { setDateError(dateInput.value); el("f-date").classList.add("invalid"); }
  }
  coll.addEventListener("change", () => { if (coll.value === "__new") newInput.focus(); });

  function render() {
    const n = files.length, ready = files.filter(f => f.ready).length;
    el("upload-selected-count").textContent = `Selected Photos (${n})`;
    el("upload-ready-count").textContent = n
      ? `${ready} / ${n} ready · ${applyAll ? "double-click a photo to enlarge it" : "click a photo to edit its details, double-click to enlarge it"}, ✕ to remove`
      : "";
    el("upload-progress").style.width = n ? `${(ready / n) * 100}%` : "0%";
    el("upload-empty").classList.toggle("hidden", n > 0);
    grid.classList.toggle("editing", !applyAll);
    grid.innerHTML = files.map(f => `
      <div class="photo ${!applyAll && f.id === activeId ? "selected" : ""} ${f.ready ? "" : "loading"}" data-id="${f.id}" tabindex="0" role="button"
           aria-label="${applyAll ? "Preview" : "Edit details for"} ${escapeHTML(f.name)}">
        <div ${thumbAttrs({ src: f.thumb, hue: f.hue })}>
          ${f.thumb ? "" : `<span class="badge ext">${escapeHTML(f.ext.toUpperCase())}</span>`}
          <button class="remove-photo" type="button" data-remove-photo aria-label="Remove ${escapeHTML(f.name)}">×</button>
          <button type="button" class="zoom-btn" data-zoom aria-label="Enlarge ${escapeHTML(f.name)}" title="Enlarge">${ENLARGE_ICON}</button>
        </div>
        <div class="name" title="${escapeHTML(f.name)}">${escapeHTML(f.name)}</div>
      </div>`).join("");

    const a = active();
    el("up-scope").classList.toggle("hidden", n === 0);
    el("up-scope").textContent = applyAll
      ? `Applying to ${n === 1 ? "1 photo" : `all ${n} photos`}`
      : a ? `Applying to 1 photo: ${a.name}` : "Select a photo to edit its details";
    // Preview in the details panel: the photo being edited, or a stack when applying to all.
    const shown = applyAll ? files.find(f => f.id === shownId) || files[0] : a;
    el("up-preview-wrap").classList.toggle("hidden", !shown);
    if (shown) {
      // Like Edit Details in My Photos: it only enlarges when the panel is about a single photo.
      const stacked = applyAll && n > 1;
      const badge = shown.thumb ? "" : `<span class="badge ext">${escapeHTML(shown.ext.toUpperCase())}</span>`;
      el("up-preview").outerHTML = stacked
        ? `<div id="up-preview" ${thumbAttrs({ src: shown.thumb, hue: shown.hue }, "preview stack")}>${badge}</div>`
        : `<button type="button" id="up-preview" ${thumbAttrs({ src: shown.thumb, hue: shown.hue }, "preview zoomable")}
             data-id="${shown.id}" aria-label="Enlarge ${escapeHTML(shown.name)}" title="Click to enlarge">${badge}
             <span class="zoom-btn" aria-hidden="true">${ENLARGE_ICON}</span></button>`;
      el("up-preview-name").textContent = applyAll && n > 1 ? `${shown.name} and ${plural(n - 1, "other")}` : shown.name;
    }
    submit.textContent = n ? `Upload ${plural(n)}` : "Upload photos";
    submit.disabled = n === 0 || ready < n;
  }

  /* Adding files */
  async function makeThumb(f) {
    if (DECODABLE.includes(f.ext)) {
      const url = URL.createObjectURL(f.file);
      try {
        const img = await loadImage(url);
        const scale = Math.min(1, 360 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        f.url = url;
        f.thumb = canvas.toDataURL("image/jpeg", 0.75);
      } catch {
        URL.revokeObjectURL(url);
        if (!f.ext.startsWith("tif")) return false;    // a JPG/PNG that won't open is broken; TIFF just can't preview here
      }
    }
    f.ready = true;
    return true;
  }

  let queue = Promise.resolve();
  function addFiles(list) {
    const rejected = [];
    const added = [];
    [...list].forEach(file => {
      const ext = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "";
      if (!UPLOAD_TYPES.includes(ext)) rejected.push(`<strong>${escapeHTML(file.name)}</strong>: ${ext ? `.${escapeHTML(ext)} files aren't supported` : "not a supported file type"}`);
      else if (file.size > MAX_UPLOAD_BYTES) rejected.push(`<strong>${escapeHTML(file.name)}</strong>: ${fmtSize(file.size)} is over the 200 MB limit`);
      else if (files.some(f => f.file.name === file.name && f.size === file.size)) rejected.push(`<strong>${escapeHTML(file.name)}</strong>: already added`);
      else {
        const f = {
          id: `f${nextId++}`, file, ext, size: file.size, url: null, thumb: null, ready: false,
          name: file.name.replace(/\.[^.]+$/, ""), hue: hueFor(file.name),
          details: cloneDetails(applyAll ? shared : active()?.details || shared),
        };
        files.push(f);
        added.push(f);
      }
    });
    showFileErrors(rejected);
    if (!applyAll && !activeId && added.length) { activeId = added[0].id; writeFields(active().details); }
    if (added.length) clearInvalid();
    render();
    added.forEach(f => {
      queue = queue.then(async () => {
        if (!files.includes(f)) return;
        const ok = await makeThumb(f);
        if (!ok) {
          removeFile(f.id, { silent: true });
          showFileErrors([`<strong>${escapeHTML(f.file.name)}</strong>: the file couldn't be read as an image`], true);
        }
        render();
      });
    });
  }

  let errorList = [];
  function showFileErrors(list, append = false) {
    errorList = append ? errorList.concat(list) : list;
    fileErrors.classList.toggle("hidden", !errorList.length);
    if (!errorList.length) return;
    fileErrors.innerHTML = `
      <button type="button" class="icon-btn alert-close" data-dismiss-errors aria-label="Dismiss">✕</button>
      ${errorList.length === 1 ? "This file wasn't added" : `${errorList.length} files weren't added`}:
      <ul>${errorList.map(e => `<li>${e}</li>`).join("")}</ul>
      Supported types: JPG, PNG, TIFF and RAW (CR3, NEF, ARW), up to 200 MB each.`;
  }
  fileErrors.addEventListener("click", e => { if (e.target.closest("[data-dismiss-errors]")) showFileErrors([]); });

  function removeFile(id, { silent = false } = {}) {
    const i = files.findIndex(f => f.id === id);
    if (i < 0) return;
    const [f] = files.splice(i, 1);
    if (f.url) URL.revokeObjectURL(f.url);
    if (activeId === id) {
      activeId = files[Math.min(i, files.length - 1)]?.id || null;
      if (!applyAll) writeFields(active()?.details || shared);
    }
    render();
    if (!silent) toast(`${escapeHTML(f.file.name)} removed from this upload.`);
  }

  el("up-browse").addEventListener("click", e => { e.stopPropagation(); fileInput.click(); });
  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); } });
  fileInput.addEventListener("change", () => { addFiles(fileInput.files); fileInput.value = ""; });
  ["dragenter", "dragover"].forEach(type => dropzone.addEventListener(type, e => { e.preventDefault(); dropzone.classList.add("dragover"); }));
  ["dragleave", "drop"].forEach(type => dropzone.addEventListener(type, e => {
    if (type === "dragleave" && dropzone.contains(e.relatedTarget)) return;
    dropzone.classList.remove("dragover");
  }));
  dropzone.addEventListener("drop", e => { e.preventDefault(); addFiles(e.dataTransfer.files); });
  // Dropping a file anywhere else on the page should not open it in the browser.
  window.addEventListener("dragover", e => e.preventDefault());
  window.addEventListener("drop", e => { if (!dropzone.contains(e.target)) { e.preventDefault(); toast("Drop photos on the upload box to add them."); } });

  /* Enlarged view: same as My Photos (picture, name underneath, minimize button) */
  function openPreview(id) {
    const f = files.find(x => x.id === id);
    if (!f) return;
    openPhotoZoom({ src: f.url, name: f.name, hue: f.hue, noPreview: `No preview for .${f.ext} files` });
  }

  let shownId = null;
  function onTile(tile) {
    if (applyAll) { shownId = tile.dataset.id; render(); return; }
    activeId = tile.dataset.id;
    clearInvalid();
    writeFields(active().details);
    render();
  }
  el("up-preview-wrap").addEventListener("click", e => {
    const btn = e.target.closest("button#up-preview");
    if (btn) openPreview(btn.dataset.id);
  });
  grid.addEventListener("click", e => {
    const removeButton = e.target.closest("[data-remove-photo]");
    if (removeButton) { e.stopPropagation(); removeFile(removeButton.closest(".photo").dataset.id); return; }
    const tile = e.target.closest(".photo");
    // The enlarge button opens the photo big instead of selecting it.
    if (tile && e.target.closest("[data-zoom]")) { openPreview(tile.dataset.id); return; }
    if (tile && e.detail < 2) onTile(tile);          // the second click of a double-click is handled below
  });
  // Double-click enlarges, like in My Photos.
  grid.addEventListener("dblclick", e => {
    const tile = e.target.closest(".photo");
    if (!tile || e.target.closest("[data-remove-photo], [data-zoom]")) return;
    openPreview(tile.dataset.id);
  });
  grid.addEventListener("keydown", e => {
    const tile = e.target.closest(".photo");
    if (!tile || e.target.closest("[data-remove-photo], [data-zoom]")) return;   // Enter on a button = that button's own click
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onTile(tile); }
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeFile(tile.dataset.id); }
  });

  /* Apply to all / one photo at a time */
  const sameDetails = (a, b) => a.coll === b.coll && a.newColl === b.newColl && a.date === b.date &&
    a.media === b.media && a.price === b.price && [...a.cats].sort().join() === [...b.cats].sort().join();
  applyBox.addEventListener("change", () => {
    clearInvalid();
    if (!applyBox.checked) {
      files.forEach(f => { f.details = cloneDetails(shared); });
      applyAll = false;
      activeId = files[0]?.id || null;
      writeFields(active()?.details || shared);
      render();
      return;
    }
    const chosen = cloneDetails(active()?.details || shared);
    const differ = files.some(f => !sameDetails(f.details, chosen));
    const turnOn = () => {
      applyAll = true;
      shared = chosen;
      writeFields(shared);
      render();
    };
    if (!differ) { turnOn(); return; }
    applyBox.checked = false;
    const d = makeDialog(`
      <div class="d-body">
        <h2>Apply the same details to all ${files.length} photos?</h2>
        <p>The details shown for ${escapeHTML(active()?.name || "this photo")} will replace the details you set on the other photos.</p>
      </div>
      <div class="d-actions">
        <button class="btn" data-cancel>Keep separate details</button>
        <button class="btn btn-primary" data-yes>Apply to all</button>
      </div>`);
    $("[data-yes]", d).addEventListener("click", () => { applyBox.checked = true; d.close(); turnOn(); });
  });

  /* Add category */
  el("up-add-category").addEventListener("click", () => {
    const who = applyAll ? `these ${plural(files.length)}` : (active()?.name || "this photo");
    const d = makeDialog(`
      <form method="dialog" novalidate>
        <div class="d-body">
          <h2>Add a new category</h2>
          <p>The new category is added to your category list and applied to ${escapeHTML(who)}.</p>
          <div class="field">
            <label for="cat-name">Category name</label>
            <input id="cat-name" type="text" placeholder="e.g. Night Festival" maxlength="40">
            <div class="hint hidden" id="cat-warn" style="color:var(--danger)"></div>
          </div>
        </div>
        <div class="d-actions">
          <button class="btn" type="button" data-cancel>Cancel</button>
          <button class="btn btn-primary" type="submit">Create</button>
        </div>
      </form>`);
    const input = $("#cat-name", d), warn = $("#cat-warn", d);
    const exact = v => lib.categories.find(c => c.toLowerCase() === v.toLowerCase());
    input.addEventListener("input", () => {
      const v = input.value.trim().toLowerCase();
      const match = lib.categories.find(c => v && (c.toLowerCase() === v || c.toLowerCase().startsWith(v) || v.startsWith(c.toLowerCase())));
      warn.textContent = !match ? "" : exact(v) ? `“${match}” already exists. Creating it will just tick it.` : `Similar category already exists: “${match}”.`;
      warn.classList.toggle("hidden", !match);
    });
    $("form", d).addEventListener("submit", e => {
      e.preventDefault();
      const typed = input.value.trim();
      if (!typed) { input.focus(); return; }
      const name = exact(typed) || typed;
      if (!exact(typed)) { lib.categories.push(name); saveLibrary(); }
      const details = current();
      if (!details.cats.includes(name)) details.cats.push(name);
      renderCats(details.cats);
      el("f-cat").classList.remove("invalid");
      d.close();
      toast(`Category “${escapeHTML(name)}” applied to ${escapeHTML(who)}.`);
    });
  });

  /* Cancel */
  el("up-cancel").addEventListener("click", () => {
    if (!files.length) { location.href = "photos.html"; return; }
    const d = makeDialog(`
      <div class="d-body">
        <h2>Cancel this upload?</h2>
        <p>None of your work will be saved. The ${plural(files.length)} you selected and the details you entered will be discarded.</p>
      </div>
      <div class="d-actions">
        <button class="btn" data-cancel>No, keep working</button>
        <button class="btn btn-danger" data-yes>Yes, cancel upload</button>
      </div>`);
    $("[data-yes]", d).addEventListener("click", () => { location.href = "photos.html"; });
  });

  /* Upload */
  form.addEventListener("submit", e => {
    e.preventDefault();
    const fail = html => {
      formErrors.innerHTML = html;
      formErrors.classList.remove("hidden");
      formErrors.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    if (!files.length) { fail("Add at least one photo before uploading."); return; }
    if (files.some(f => !f.ready)) { fail("Some photos are still being prepared. Try again in a moment."); return; }

    if (applyAll) {
      const missing = missingFields(shared);
      markInvalid(shared);
      if (missing.length) { fail(fieldsSummary(missing.length, "Nothing has been uploaded yet.")); return; }
    } else {
      const incomplete = files.filter(f => missingFields(f.details).length);
      if (incomplete.length) {
        activeId = incomplete[0].id;
        writeFields(active().details);
        render();
        markInvalid(active().details);
        const names = incomplete.slice(0, 5).map(f => escapeHTML(f.name)).join(", ") + (incomplete.length > 5 ? `, and ${incomplete.length - 5} more` : "");
        fail(`${incomplete.length === 1 ? "1 photo is" : `${incomplete.length} photos are`} missing details: <strong>${names}</strong>. Showing ${escapeHTML(incomplete[0].name)}: fill in <strong>${missingFields(incomplete[0].details).map(m => m[0]).join(", ")}</strong>. Nothing has been uploaded yet.`);
        return;
      }
    }

    const stamp = Date.now();
    const targets = new Set();
    const newPhotos = files.map((f, i) => {
      const d = applyAll ? shared : f.details;
      const collName = ensureCollection(d.coll === "__new" ? d.newColl.trim() : d.coll);
      targets.add(collName);
      return {
        id: `up_${stamp}_${i}`, name: f.name, colls: [collName], cats: [...d.cats], date: d.date,
        media: d.media, byMedia: true, prints: 1, price: d.price === "" || d.price == null ? null : Math.round(Number(d.price) * 100) / 100, hue: f.hue, src: f.thumb, added: stamp + i, archivedAt: null,
      };
    });
    lib.photos.push(...newPhotos);
    touchCollections(targets);
    let note = "";
    if (!saveLibrary({ quiet: true })) {
      newPhotos.forEach(p => { p.src = null; });       // browser storage is full: keep the photos without thumbnails
      note = "thumbs";
      if (!saveLibrary({ quiet: true })) {
        const ids = new Set(newPhotos.map(p => p.id));
        lib.photos = lib.photos.filter(p => !ids.has(p.id));
        fail("Your browser's storage is full, so these photos can't be saved. Remove some photos and try again.");
        return;
      }
    }
    const n = newPhotos.length;
    const qs = new URLSearchParams({ uploaded: n });
    if (note) qs.set("note", note);
    if (targets.size === 1) { qs.set("c", [...targets][0]); location.href = `collection.html?${qs}`; }
    else { qs.set("to", targets.size); location.href = `photos.html?${qs}`; }
  });

  writeFields(shared);
  render();
  dateInput.max = todayISO();

  // Menu and Back links would throw the selected photos away, so ask first (like Cancel does).
  guardLeaving(() => files.length > 0, () =>
    `You have ${plural(files.length)} ready to upload. If you leave now, ${files.length === 1 ? "it" : "they"} and the details you entered won't be uploaded.`);
}

/* ---------- Keep pages in sync with the saved library ---------- */
// The browser's Back/Forward buttons can show a page straight from memory without
// re-running this script, so its counts would be stale. Reload it instead.
// Also reload list pages when the library changes in another tab.
window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
window.addEventListener("storage", e => {
  if (e.key === LIBRARY_KEY && !$("form[data-upload]") && !$("dialog[open]") && !$(".drawer.open")) location.reload();
});

/* ---------- Init ---------- */
$$("main[data-photo-view]").forEach(setupPhotoView);
$$("[data-list]").forEach(setupCollectionsList);
const uploadForm = $("form[data-upload]");
if (uploadForm) setupUpload(uploadForm);
const photoStat = $("[data-stat=photos]");
if (photoStat) photoStat.textContent = activePhotos().length.toLocaleString();

(() => {
  const params = new URLSearchParams(location.search);
  const uploaded = params.get("uploaded");
  if (!uploaded) return;
  const where = params.get("c") ? escapeHTML(params.get("c")) : `${params.get("to")} collections`;
  const note = params.get("note") === "thumbs" ? " Browser storage is full, so thumbnails weren't kept." : "";
  toast(`${plural(Number(uploaded))} uploaded to ${where}.${note}`, 6000);
  params.delete("uploaded"); params.delete("note"); params.delete("to");
  history.replaceState(null, "", `${location.pathname}${params.toString() ? `?${params}` : ""}`);
})();

/* ---------- Sales ---------- */
const SALES_STORAGE_KEY = "framewell-sales-v2";

// Sample sales. Each one refers to a photo that exists in the library above.
// Dates are relative to today (monthsAgo 0 = this month), so the Home page always has
// sales for the current month no matter when the site is opened.
const SALES = [
  { photo: "Iceland_012", buyer: "Priya Shah", payment: "Debit", monthsAgo: 0, day: 2 },
  { photo: "Chen_Martinez_002", buyer: "Tom Becker", payment: "Credit card", monthsAgo: 0, day: 1 },
  { photo: "Calgary_Lantern_Festival_007", buyer: "Sam Lee", payment: "Cash", monthsAgo: 0, day: 1 },
  { photo: "Chen_Martinez_005", buyer: "Ana Lopez", payment: "E-transfer", monthsAgo: 1, day: 20 },
  { photo: "Lake_View_003", buyer: "Dana Okafor", payment: "Debit", monthsAgo: 2, day: 14 },
  { photo: "Downtown_006", buyer: "Marcus Webb", payment: "Credit card", monthsAgo: 3, day: 18 },
  { photo: "Downtown_002", buyer: "Lena Fischer", payment: "E-transfer", monthsAgo: 4, day: 22 },
  { photo: "Spring_Portraits_009", buyer: "Omar Haddad", payment: "Cash", monthsAgo: 5, day: 10 },
  { photo: "Mountain_Light_007", buyer: "Chloe Martin", payment: "Debit", monthsAgo: 6, day: 27 },
  { photo: "Spring_Portraits_003", buyer: "Ben Carter", payment: "Credit card", monthsAgo: 7, day: 14 },
  { photo: "Mountain_Light_004", buyer: "Yuki Tanaka", payment: "E-transfer", monthsAgo: 8, day: 10 },
  // These use up every print of the first two photos in the library, so they show as sold out.
  { photo: "Calgary_Lantern_Festival_001", buyer: "Nora Quinn", payment: "Credit card", monthsAgo: 2, day: 5 },
  { photo: "Calgary_Lantern_Festival_002", buyer: "Hana Kobayashi", payment: "E-transfer", monthsAgo: 1, day: 12 },
  { photo: "Calgary_Lantern_Festival_002", buyer: "Elias Grant", payment: "Debit", monthsAgo: 3, day: 9 },
];

function sampleSaleDate(monthsAgo, day) {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() - monthsAgo, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  let d = Math.min(day, lastDay);
  if (monthsAgo === 0) d = Math.min(d, now.getDate());      // never in the future
  return `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(d)}`;
}

// Everything in the photo library is listed for sale. Price and type come from the photo itself,
// so the sales pages always match My Photos (names, collections, thumbnails).
function listingFor(p) {
  const seed = [...p.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const film = p.media === "film";
  // Only film is sold as a print. Digital photos are sold as digital licences.
  const print = film;
  const autoPrice = print ? 80 + (seed % 23) * 10 : 40 + (seed % 10) * 5;
  return {
    id: p.id, name: p.name, hue: p.hue, src: p.src, date: p.date, archived: Boolean(p.archivedAt),
    colls: p.colls.length ? p.colls : [UNSORTED],
    media: print ? "Print" : "Digital licence",
    // A sample price from the photo's id, unless the photographer set one in Photo Details.
    autoPrice,
    // Uploaded photos saved without a price have price null ("No price set").
    price: p.price === null ? null : Number.isFinite(p.price) && p.price > 0 ? p.price : autoPrice,
    // How many copies of a print were made. Digital licences have no limit (null).
    stock: print ? printsMade(p) : null,
  };
}
// Number of prints made of a photo: set by the photographer in Photo Details (new uploads start at 1),
// or a fixed sample value (1–5) for the sample photos.
function printsMade(p) {
  if (Number.isInteger(p.prints) && p.prints >= 0) return p.prints;
  return 1 + [...p.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 5;
}
const PRINTS = lib.photos.map(listingFor);
// A sale points at its photo by id, so it keeps working if the sale is edited or the photo is renamed.
// Older saved sales only have the photo's name, so fall back to matching by name.
const saleListing = sale => PRINTS.find(p => p.id === sale.photoId) || PRINTS.find(p => p.name === sale.photo);
// How many sales each photo has (photo id -> count).
function soldCounts(sales) {
  const counts = new Map();
  sales.forEach(sale => { const id = saleListing(sale)?.id; if (id) counts.set(id, (counts.get(id) || 0) + 1); });
  return counts;
}
// Prints left to sell, or Infinity for digital licences.
const printsLeft = (listing, counts) => listing.stock === null ? Infinity : Math.max(0, listing.stock - (counts.get(listing.id) || 0));
const leftLabel = (left, stock) => left === 0 ? "Sold out" : `${left} of ${stock} print${stock === 1 ? "" : "s"} left`;
SALES.forEach(sale => {
  const print = PRINTS.find(p => p.name === sale.photo);
  sale.photoId = print ? print.id : undefined;
  sale.media = print ? print.media : undefined;       // remembered so it still shows if the photo is deleted
  sale.amount = print ? print.autoPrice : 0;       // sample sales stay fixed even if a photo's price is edited
  const date = sampleSaleDate(sale.monthsAgo, sale.day);
  sale.date = print && print.date > date ? print.date : date;   // a sale can't predate its photo
  delete sale.monthsAgo; delete sale.day;
});
SALES.sort((a, b) => b.date.localeCompare(a.date));

const priceText = p => p.price == null ? "No price set" : money(p.price);
const money = n => `CAD $${Number(n).toFixed(2)}`;
// Photo names like "Calgary_Lantern_Festival_001" may only wrap after an underscore, never mid-word.
const wrapName = name => escapeHTML(name).replace(/_/g, "_<wbr>");
// What's wrong with a sale date, or "" if it's fine.
function saleDateProblem(date, listing) {
  if (!date) return "Enter the date of the sale.";
  if (isFuture(date)) return FUTURE_DATE_MSG;
  if (listing && listing.date && date < listing.date) return `A photo can't be sold before it was taken. This one was taken on ${fmtDate(listing.date)}.`;
  return "";
}
const collLabel = p => p.colls.join(", ");
const collShort = p => p.colls[0] + (p.colls.length > 1 ? ` +${p.colls.length - 1}` : "");
const savedSales = () => {
  try { const rows = JSON.parse(localStorage.getItem(SALES_STORAGE_KEY)); if (Array.isArray(rows)) return rows; } catch { /* use the samples */ }
  return SALES;
};

function normalizeAmountInput(input) {
  let value = input.value.trim();
  const amount = Number(value);
  if (!value || !Number.isFinite(amount) || amount < 0) return;

  if (/e/i.test(value)) {
    const [coefficient, exponentText] = value.toLowerCase().split("e");
    const [whole, fraction = ""] = coefficient.split(".");
    const digits = `${whole}${fraction}`;
    const decimalPosition = whole.length + Number(exponentText);
    value = decimalPosition <= 0
      ? `0.${"0".repeat(-decimalPosition)}${digits}`
      : decimalPosition >= digits.length
        ? `${digits}${"0".repeat(decimalPosition - digits.length)}`
        : `${digits.slice(0, decimalPosition)}.${digits.slice(decimalPosition)}`;
  }

  const match = value.match(/^(\d*)(?:\.(\d*))?$/);
  if (!match) return;
  const whole = match[1] || "0";
  const fraction = (match[2] || "").padEnd(2, "0").slice(0, 2);
  input.value = `${whole}.${fraction}`;
}

function setupSalesPage(page) {
  const params = new URLSearchParams(location.search);
  let rows = SALES.map(sale => ({ ...sale }));
  try {
    const savedSales = localStorage.getItem(SALES_STORAGE_KEY);
    if (savedSales !== null) {
      const parsedSales = JSON.parse(savedSales);
      if (!Array.isArray(parsedSales) || !parsedSales.every(sale =>
        sale && typeof sale.photo === "string" && typeof sale.buyer === "string" &&
        typeof sale.payment === "string" && typeof sale.date === "string" &&
        Number.isFinite(Number(sale.amount)))) {
        throw new Error("Saved sales data has an invalid format.");
      }
      rows = parsedSales;
    }
  } catch (error) {
    console.error("Unable to load saved sales.", error);
    toast("Saved sales couldn't be loaded. The sample sales are shown instead.");
  }

  function persistSales(sales) {
    try {
      localStorage.setItem(SALES_STORAGE_KEY, JSON.stringify(sales));
      return true;
    } catch (error) {
      console.error("Unable to save sales.", error);
      toast("Changes couldn't be saved in this browser. Check your browser storage settings and try again.");
      return false;
    }
  }

  let newIndex = -1;
  if (params.get("photo")) {
    rows.unshift({ photoId: params.get("photoId") || undefined, photo: params.get("photo"), media: params.get("media") || undefined, buyer: params.get("buyer"), payment: params.get("payment"),
                   date: params.get("date"), amount: Number(params.get("amount")) });
    newIndex = 0;
    const saved = persistSales(rows);
    const listing = saleListing(rows[0]);
    let sold = "";
    if (listing && listing.stock !== null) {
      const left = printsLeft(listing, soldCounts(rows));
      sold = left === 0 ? " That was the last print, so it is now marked Sold out." : ` ${leftLabel(left, listing.stock)}.`;
    }
    toast(saved
      ? `Sale recorded: “${escapeHTML(params.get("photo"))}”, ${money(params.get("amount"))} (${escapeHTML((params.get("payment") || "").toLowerCase())}) from ${escapeHTML(params.get("buyer") || "")}.${sold}`
      : "Sale recorded for this session, but it couldn't be saved in this browser.");
    if (saved) history.replaceState(null, "", location.pathname);
  }

  const tbody = $("#sales-body", page);
  const search = $("#sales-search", page), pay = $("#sales-pay", page);
  const from = $("#sales-from", page), to = $("#sales-to", page);

  // Totals follow the search and filters, and the labels say so, so the numbers always match the table.
  function updateStats(shown = rows) {
    const filtered = shown !== rows && shown.length !== rows.length;
    $("#stat-count", page).textContent = shown.length;
    $("#stat-total", page).textContent = money(shown.reduce((sum, sale) => sum + Number(sale.amount), 0));
    $("#stat-count-label", page).textContent = filtered ? "Sales shown" : "Number of sales";
    $("#stat-total-label", page).textContent = filtered ? "Total of sales shown" : "Total sales";
    $("#stat-note", page).innerHTML = filtered
      ? `Showing ${shown.length} of ${rows.length} sales (${money(rows.reduce((s, r) => s + Number(r.amount), 0))} in total). <button class="link-btn" type="button" data-clear-stats>Show all</button>`
      : "";
    $("#stat-note", page).classList.toggle("hidden", !filtered);
  }

  function openSaleEditor(index) {
    const sale = rows[index];
    if (!sale) return;
    const current = saleListing(sale);

    let dialog = $("#sale-editor");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "sale-editor";
      dialog.className = "sale-editor";
      document.body.appendChild(dialog);
    }
    dialog.innerHTML = `
      <form novalidate>
        <div class="d-body">
          <h2>Edit Sale</h2>
          <p>Update the sale details, then save your changes.</p>
          <div id="edit-sale-errors" class="alert alert-error hidden" role="alert"></div>
          <div class="field">
            <label for="edit-sale-photo">Photo</label>
            <input id="edit-sale-photo" type="text" readonly value="${escapeHTML(current ? current.name : sale.photo)}">
            <div class="hint">The photo can't be changed. To sell a different photo, delete this sale and add a new one.</div>
          </div>
          <div class="field" id="es-buyer">
            <label for="edit-sale-buyer">Buyer</label>
            <input id="edit-sale-buyer" name="buyer" type="text" maxlength="120" value="${escapeHTML(sale.buyer)}">
            <div class="error-text">Enter the buyer's name.</div>
          </div>
          <div class="field">
            <label for="edit-sale-payment">Payment method</label>
            <select id="edit-sale-payment" name="payment">
              ${["Cash", "Debit", "Credit card", "E-transfer"].map(method =>
                `<option value="${method}" ${sale.payment === method ? "selected" : ""}>${method}</option>`).join("")}
            </select>
          </div>
          <div class="field" id="es-date">
            <label for="edit-sale-date">Date</label>
            <input id="edit-sale-date" name="date" type="date" max="${todayISO()}" value="${escapeHTML(sale.date)}">
            <div class="error-text"></div>
          </div>
          <div class="field" id="es-amount">
            <label for="edit-sale-amount">Sale amount (CAD)</label>
            <input id="edit-sale-amount" name="amount" type="number" min="0.01" step="0.01" value="${Number(sale.amount).toFixed(2)}">
            ${current && current.price != null ? `<div class="hint">Listed price: ${money(current.price)}</div>` : ""}
            <div class="error-text">Enter an amount greater than CAD $0.</div>
          </div>
        </div>
        <div class="d-actions">
          <button class="btn btn-danger sale-delete" type="button" data-delete-sale>Delete sale</button>
          <button class="btn" type="button" data-cancel>Cancel</button>
          <button class="btn btn-primary" type="submit">Save changes</button>
        </div>
      </form>`;

    const form = $("form", dialog);
    const amountInput = $("#edit-sale-amount", dialog);
    amountInput.addEventListener("blur", () => normalizeAmountInput(amountInput));
    $("[data-cancel]", dialog).addEventListener("click", () => dialog.close());
    $("[data-delete-sale]", dialog).addEventListener("click", () => {
      const confirmation = makeDialog(`
        <div class="d-body">
          <div class="warn-icon">!</div>
          <h2>Delete this sale?</h2>
          <p>The sale for “${escapeHTML(current ? current.name : sale.photo)}” will be permanently deleted. This cannot be undone.</p>
        </div>
        <div class="d-actions">
          <button class="btn" data-cancel>Cancel</button>
          <button class="btn btn-danger" data-confirm-delete>Delete sale</button>
        </div>`);
      $("[data-confirm-delete]", confirmation).addEventListener("click", () => {
        const updatedRows = rows.filter((_, rowIndex) => rowIndex !== index);
        if (!persistSales(updatedRows)) return;
        rows = updatedRows;
        if (newIndex === index) newIndex = -1;
        else if (newIndex > index) newIndex -= 1;
        updateStats();
        render();
        confirmation.close();
        dialog.close();
        toast("Sale deleted.");
      });
    });
    // Fixing a field clears its error straight away.
    form.addEventListener("input", e => {
      e.target.closest(".field.invalid")?.classList.remove("invalid");
      if (!$(".field.invalid", form)) $("#edit-sale-errors", dialog).classList.add("hidden");
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      normalizeAmountInput(amountInput);
      const date = $("#edit-sale-date", dialog).value;
      const dateProblem = saleDateProblem(date, current);
      $("#es-date .error-text", dialog).textContent = dateProblem;
      const checks = [
        ["Buyer", "#es-buyer", $("#edit-sale-buyer", dialog).value.trim()],
        ["Date", "#es-date", !dateProblem],
        ["Sale amount", "#es-amount", Number(amountInput.value) > 0],
      ];
      checks.forEach(([, id, ok]) => $(id, dialog).classList.toggle("invalid", !ok));
      const problems = checks.filter(c => !c[2]).map(c => c[0]);
      if (problems.length) {
        const box = $("#edit-sale-errors", dialog);
        box.textContent = fieldsSummary(problems.length, "Your changes have not been saved yet.");
        box.classList.remove("hidden");
        $(`${checks.find(c => !c[2])[1]} input`, dialog).focus();
        return;
      }

      const formData = new FormData(form);
      const updatedSale = {
        photoId: current ? current.id : sale.photoId,
        photo: current ? current.name : sale.photo,
        media: current ? current.media : sale.media,
        buyer: formData.get("buyer").trim(),
        payment: formData.get("payment"),
        date: formData.get("date"),
        amount: Number(formData.get("amount")),
      };
      const unchanged = updatedSale.buyer === sale.buyer && updatedSale.payment === sale.payment &&
        updatedSale.date === sale.date && updatedSale.amount === Number(sale.amount);
      if (unchanged) { dialog.close(); toast("No changes to save. The sale is the same as before."); return; }

      const updatedRows = rows.map((row, rowIndex) => rowIndex === index ? updatedSale : row);
      if (!persistSales(updatedRows)) return;
      rows = updatedRows;
      updateStats();
      render();
      dialog.close();
      toast(`Sale for “${escapeHTML(updatedSale.photo)}” updated and saved.`);
    });

    dialog.showModal();
    $("#edit-sale-buyer", dialog).focus();
  }

  function clearSalesFilters() { search.value = pay.value = from.value = to.value = ""; render(); }

  function render() {
    const q = search.value.trim().toLowerCase();
    const badRange = Boolean(from.value && to.value && from.value > to.value);
    $("#sales-range-error", page).classList.toggle("hidden", !badRange);
    from.setAttribute("aria-invalid", badRange);
    to.setAttribute("aria-invalid", badRange);
    from.classList.toggle("invalid", badRange);
    to.classList.toggle("invalid", badRange);
    if (badRange) {
      tbody.innerHTML = `<tr><td colspan="7" class="subtitle">Fix the date range above to see matching sales.</td></tr>`;
      updateStats();
      return;
    }
    const shown = rows.filter(r =>
      (!q || (saleListing(r)?.name || r.photo).toLowerCase().includes(q) || r.buyer.toLowerCase().includes(q)) &&
      (!pay.value || r.payment === pay.value) &&
      (!from.value || r.date >= from.value) && (!to.value || r.date <= to.value));
    updateStats(shown);
    tbody.innerHTML = shown.map(r => {
      const photo = saleListing(r);
      const photoName = photo ? photo.name : r.photo;
      return `
      <tr data-sale-index="${rows.indexOf(r)}" class="${rows.indexOf(r) === newIndex ? "new" : ""}">
        <td class="c-photo"><div class="photo-cell"><span ${thumbAttrs(photo || { hue: 0 }, "mini-thumb")}></span><button class="link-btn sale-edit-trigger" type="button" aria-label="Edit sale for ${escapeHTML(photoName)}">${wrapName(photoName)}</button></div></td>
        <td class="c-coll" data-label="Collection">${escapeHTML(photo ? collLabel(photo) : "—")}</td><td class="c-media" data-label="Media">${escapeHTML(photo?.media || r.media || "—")}</td>
        <td class="c-buyer" data-label="Buyer">${escapeHTML(r.buyer)}</td><td class="c-pay" data-label="Payment">${escapeHTML(r.payment)}</td><td class="c-date" data-label="Date" style="white-space:nowrap">${escapeHTML(fmtDate(r.date))}</td>
        <td class="amount">${money(r.amount)}</td>
      </tr>`;
    }).join("") || (rows.length
      ? `<tr><td colspan="7" class="subtitle">No sales match your search. <button class="link-btn" data-clear>Clear filters</button></td></tr>`
      : `<tr><td colspan="7" class="subtitle">No sales recorded yet. When you sell a print or digital licence, <a class="link-btn" href="add-sale.html">add the sale</a> to keep track of it here.</td></tr>`);
    $(".sales-edit-hint", page)?.classList.toggle("hidden", !rows.length);
    $("[data-clear]", tbody)?.addEventListener("click", clearSalesFilters);
    $("[data-clear-stats]", page)?.addEventListener("click", clearSalesFilters);
  }
  tbody.addEventListener("click", event => {
    const row = event.target.closest("tr[data-sale-index]");
    if (row) openSaleEditor(Number(row.dataset.saleIndex));
  });
  [search, pay, from, to].forEach(el => el.addEventListener("input", render));
  updateStats();
  render();
}

function setupAddSale(page) {
  const step1 = $("#step-1", page), step2 = $("#step-2", page);
  const picker = $("#picker", page), nextBtns = $$("[data-next]", page);
  const q = $("#pick-search", page), coll = $("#pick-coll", page), media = $("#pick-media", page);
  let chosen = null;

  // A print is sold out once every copy has a sale recorded (digital licences can be sold any number of times).
  const counts = soldCounts(savedSales());
  const listings = PRINTS.filter(p => !p.archived).map(p => {
    const left = printsLeft(p, counts);
    return { ...p, left, sold: left === 0 };
  });

  coll.insertAdjacentHTML("beforeend", [...new Set(listings.flatMap(p => p.colls))].map(c => `<option>${c}</option>`).join(""));

  function emptyMessage() {
    const kind = media.value === "Print" ? "prints" : media.value ? "digital licences" : "photos";
    const where = coll.value ? ` in “${escapeHTML(coll.value)}”` : "";
    const match = q.value.trim() ? ` matching “${escapeHTML(q.value.trim())}”` : "";
    return `No ${kind}${where}${match} available.`;
  }

  function render() {
    const s = q.value.trim().toLowerCase();
    const list = listings.filter(p =>
      (!s || p.name.toLowerCase().includes(s)) && (!coll.value || p.colls.includes(coll.value)) && (!media.value || p.media === media.value));
    picker.innerHTML = list.map(p => `
      <div class="photo ${p.sold ? "sold" : ""} ${chosen === p ? "selected" : ""}" data-name="${escapeHTML(p.name)}"
           title="${p.sold ? "Sold out: every print has been sold" : "Select this photo"}">
        <div ${thumbAttrs(p)}>
          <span class="check">✓</span>
          <span class="badge">${p.sold ? "SOLD OUT" : p.media === "Print" ? "PRINT" : "LICENCE"}</span>
          <button type="button" class="zoom-btn" data-zoom aria-label="Enlarge ${escapeHTML(p.name)}" title="Enlarge">${ENLARGE_ICON}</button>
        </div>
        <div class="name">${wrapName(p.name)}</div>
        <div class="meta">${escapeHTML(collShort(p))} · ${priceText(p)}</div>
        ${p.stock !== null ? `<div class="meta stock ${p.left === 1 ? "low" : ""}">${leftLabel(p.left, p.stock)}</div>` : ""}
      </div>`).join("") || `<p class="empty">${emptyMessage()} <button class="link-btn" type="button" data-clear-picker>Clear filters</button></p>`;
  }
  picker.addEventListener("click", e => {
    if (e.target.closest("[data-clear-picker]")) { q.value = coll.value = media.value = ""; render(); return; }
    const el = e.target.closest(".photo");
    if (!el) return;
    const p = listings.find(x => x.name === el.dataset.name);
    // The enlarge button opens the photo big instead of selecting it.
    if (e.target.closest("[data-zoom]")) { openPhotoZoom(p); return; }
    if (e.detail > 1) return;                  // second click of a double-click: handled below
    chosenBeforeClick = chosen;
    if (p.sold) { toast(`“${escapeHTML(p.name)}” is sold out. ${p.stock === 1 ? "Its only print has" : `All ${p.stock} prints have`} been sold. To sell more, increase the number of prints in Photo Details.`, 6000); return; }
    chosen = chosen && chosen.name === p.name ? null : p;     // clicking the selected photo again deselects it
    showChosen();
    render();
  });
  // Double-click enlarges. Its first click already changed the selection, so put it back as it was.
  let chosenBeforeClick = null;
  picker.addEventListener("dblclick", e => {
    const el = e.target.closest(".photo");
    if (!el || e.target.closest("[data-zoom]")) return;
    const p = listings.find(x => x.name === el.dataset.name);
    chosen = chosenBeforeClick;
    showChosen();
    render();
    openPhotoZoom(p);
  });
  // Both action rows (above and below the photos) show the same selection and Next state.
  function showChosen() {
    nextBtns.forEach(b => { b.disabled = !chosen; });
    $$("[data-chosen-label]", page).forEach(l => {
      l.textContent = chosen ? `Selected: ${chosen.name}` : "Click the photo you sold to continue.";
    });
  }
  showChosen();
  [q, coll, media].forEach(el => el.addEventListener("input", render));
  render();

  nextBtns.forEach(b => b.addEventListener("click", () => {
    if (!chosen) return;
    const sumThumb = $("#sum-thumb", page);
    sumThumb.style.setProperty("--h", chosen.hue);
    sumThumb.style.backgroundImage = chosen.src ? `url('${chosen.src}')` : "";
    sumThumb.classList.toggle("has-img", Boolean(chosen.src));
    $("#sum-name", page).textContent = chosen.name;
    $("#sum-coll", page).textContent = collLabel(chosen);
    $("#sum-media", page).textContent = chosen.media;
    $("#sum-price", page).textContent = priceText(chosen);
    // Most sales are at the listed price, so start with it (kept if you go back and pick the same photo).
    // A photo with no price starts empty: type what you charged.
    if (amountFor !== chosen.id) { amountInput.value = chosen.price == null ? "" : chosen.price.toFixed(2); amountFor = chosen.id; }
    showAmountHint();
    $("#sum-stock-row", page).classList.toggle("hidden", chosen.stock === null);
    if (chosen.stock !== null) {
      $("#sum-stock", page).textContent = leftLabel(chosen.left, chosen.stock);
      const after = chosen.left - 1;
      $("#sold-note", page).innerHTML = after === 0
        ? "This is the <strong>last print</strong>. It will be marked <strong>Sold out</strong> when you record the sale."
        : `After this sale, <strong>${leftLabel(after, chosen.stock)}</strong>.`;
    }
    $("#sold-note", page).classList.toggle("hidden", chosen.stock === null);
    step1.classList.add("hidden");
    step2.classList.remove("hidden");
    $$(".stepper .step", page).forEach((s, i) => s.className = `step ${i === 0 ? "done" : "current"}`);
    step1Pill.tabIndex = 0;
    window.scrollTo(0, 0);
  }));
  let amountFor = null;
  function backToStep1() {
    step2.classList.add("hidden");
    step1.classList.remove("hidden");
    $$(".stepper .step", page).forEach((s, i) => s.className = `step ${i === 0 ? "current" : ""}`);
    step1Pill.tabIndex = -1;
  }
  $("#back-step-1", page).addEventListener("click", backToStep1);
  // A finished step looks clickable, so make it work like Back.
  const step1Pill = $(".stepper .step", page);
  step1Pill.addEventListener("click", () => { if (step1Pill.classList.contains("done")) backToStep1(); });
  step1Pill.addEventListener("keydown", e => {
    if ((e.key === "Enter" || e.key === " ") && step1Pill.classList.contains("done")) { e.preventDefault(); backToStep1(); }
  });

  // Today's date in the user's own time zone (toISOString would give tomorrow on Calgary evenings).
  $("#sale-date", page).value = todayISO();
  $("#sale-date", page).max = todayISO();

  const amountInput = $("#sale-amount", page);
  amountInput.addEventListener("blur", () => normalizeAmountInput(amountInput));

  function showAmountHint() {
    $("#amount-hint", page).textContent = chosen.price == null ? "No listed price. Enter the amount you charged." : `Listed price: ${money(chosen.price)}`;
  }

  // Fixing a field clears its error straight away; the summary box goes once everything is fixed.
  $("#sale-form", page).addEventListener("input", e => {
    e.target.closest(".field.invalid")?.classList.remove("invalid");
    if (!$("#sale-form .field.invalid", page)) $("#sale-errors", page).classList.add("hidden");
  });

  $("#sale-form", page).addEventListener("submit", e => {
    e.preventDefault();
    normalizeAmountInput(amountInput);
    const f = id => $(id, page);
    const dateProblem = saleDateProblem(f("#sale-date").value, chosen);
    $("#fs-date .error-text", page).textContent = dateProblem;
    const checks = [
      ["Buyer name", "#fs-buyer", f("#sale-buyer").value.trim()],
      ["Payment method", "#fs-pay", f("#sale-pay").value],
      ["Transaction date", "#fs-date", !dateProblem],
      ["Sale amount", "#fs-amount", Number(f("#sale-amount").value) > 0],
    ];
    checks.forEach(([, id, ok]) => f(id).classList.toggle("invalid", !ok));
    const missing = checks.filter(c => !c[2]).map(c => c[0]);
    const box = f("#sale-errors");
    if (missing.length) {
      box.textContent = fieldsSummary(missing.length, "The sale has not been recorded yet.");
      box.classList.remove("hidden");
      $(`${checks.find(c => !c[2])[1]} input, ${checks.find(c => !c[2])[1]} select`, page).focus();
      return;
    }
    submitting = true;
    const qs = new URLSearchParams({
      photoId: chosen.id, photo: chosen.name, media: chosen.media, buyer: f("#sale-buyer").value.trim(), payment: f("#sale-pay").value,
      date: f("#sale-date").value, amount: f("#sale-amount").value,
    });
    location.href = `sales.html?${qs}`;
  });

  // Once a photo is chosen, menu and Back links would lose the sale, so ask first.
  let submitting = false;
  guardLeaving(() => Boolean(chosen) && !submitting, () => !step2.classList.contains("hidden")
    ? `The sale for “${escapeHTML(chosen.name)}” hasn't been recorded yet. If you leave now, the details you entered will be lost.`
    : `You selected “${escapeHTML(chosen.name)}” but haven't recorded the sale yet. If you leave now, the sale won't be recorded.`);
}

const salesPage = $("[data-sales-page]");
if (salesPage) setupSalesPage(salesPage);
const addSalePage = $("[data-add-sale]");
if (addSalePage) setupAddSale(addSalePage);

/* ---------- Home page: numbers come from the real sales and photo data ---------- */
const homeStats = $("[data-home-stats]");
if (homeStats) {
  const sales = savedSales();
  const today = todayISO();
  const month = today.slice(0, 7), year = today.slice(0, 4);
  const thisMonth = sales.filter(sale => sale.date.startsWith(month));
  const counts = soldCounts(sales);
  const fmtMoney = n => `CAD $${n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  $("[data-stat=listings]").textContent = PRINTS.filter(p => !p.archived && printsLeft(p, counts) > 0).length.toLocaleString();
  $("[data-stat=sales-month]").textContent = thisMonth.length;
  $("[data-stat=earnings-month]").textContent = fmtMoney(thisMonth.reduce((sum, sale) => sum + Number(sale.amount), 0));

  // Line chart: total sales for each month so far this year.
  const totals = Array.from({ length: 12 }, (_, i) =>
    sales.filter(sale => sale.date.startsWith(`${year}-${pad(i + 1)}`)).reduce((sum, sale) => sum + Number(sale.amount), 0));
  const shownMonths = Number(today.slice(5, 7));
  const step = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000].find(n => n * 4 >= Math.max(...totals)) || 20000;
  const top = step * 4;
  const x = i => 60 + i * 45, y = v => 210 - (190 * v) / top;
  const pts = totals.slice(0, shownMonths).map((v, i) => [x(i), y(v)]);
  $("[data-chart-title]").textContent = `Sales per month (CAD), ${year}`;
  const chart = $("[data-sales-chart]");
  chart.setAttribute("aria-label", `Line chart of monthly sales in ${year}`);
  chart.innerHTML = `
    <g stroke="#e4e4df">${[1, 2, 3, 4].map(k => `<line x1="40" y1="${y(step * k)}" x2="590" y2="${y(step * k)}"/>`).join("")}
      <line x1="40" y1="210" x2="590" y2="210" stroke="#b9b9b3"/></g>
    <g fill="#6b6b66" font-size="11">${[1, 2, 3, 4].map(k => `<text x="4" y="${y(step * k) + 4}">${(step * k).toLocaleString()}</text>`).join("")}</g>
    <polyline fill="none" stroke="#2f7d4f" stroke-width="3" points="${pts.map(p => p.join(",")).join(" ")}"/>
    <g fill="#2f7d4f">${pts.map(([cx, cy], i) => `<circle cx="${cx}" cy="${cy}" r="4"><title>${MONTHS[i]}: ${fmtMoney(totals[i])}</title></circle>`).join("")}</g>
    <g fill="#6b6b66" font-size="11" text-anchor="middle">${"JFMAMJJASOND".split("").map((m, i) => `<text x="${x(i)}" y="228">${m}</text>`).join("")}</g>`;
}
