// Framewell horizontal prototype: renders placeholder photos, the selection /
// bulk-action bar, the Edit Details panel, dialogs and confirmation toasts so
// the pages can be demonstrated as user flows. Sales edits are saved locally;
// there is no backend or shared data store.

const COLLECTIONS = [
  "Calgary Lantern Festival", "Chen-Martinez Wedding", "Chen-Martinez Wedding Highlights",
  "The Land of Fire and Ice-2026", "Favourites", "Lake View", "Downtown Architecture",
];
const CATEGORIES = ["Architecture", "Nature", "Events", "Night Festival"];

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

/* ---------- Toast ---------- */
function toast(html) {
  let t = $(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.innerHTML = html;
  t.classList.add("show");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove("show"), 4000);
}

/* ---------- Photo grid ---------- */
function renderGrid(grid) {
  const prefix = grid.dataset.prefix;
  const shown = Number(grid.dataset.shown || 12);
  const media = grid.dataset.media || "digital";   // digital | film | mixed
  const hue = Number(grid.dataset.hue || 200);

  for (let i = 1; i <= shown; i++) {
    const isFilm = media === "film" || (media === "mixed" && i % 3 === 0);
    const name = `${prefix}_${String(i).padStart(3, "0")}`;
    const el = document.createElement("div");
    el.className = "photo";
    el.dataset.name = name;
    el.dataset.media = isFilm ? "film" : "digital";
    el.dataset.hue = (hue + i * 17) % 360;
    el.innerHTML = `
      <div class="thumb" style="--h:${el.dataset.hue}">
        <span class="check">✓</span>
        <span class="badge ${isFilm ? "film" : ""}">${isFilm ? "FILM" : "DIGITAL"}</span>
        ${grid.closest("form[data-upload]") ? `<button class="remove-photo" type="button" data-remove-photo aria-label="Remove ${name}">×</button>` : ""}
      </div>
      <div class="name" title="${name}">${name}</div>`;
    grid.appendChild(el);
  }
}

/* ---------- Selection + bulk actions ---------- */
function setupSelection(grid) {
  const total = Number(grid.dataset.total || grid.children.length);
  const collection = grid.dataset.collection || "";
  const bar = $(".bulk-bar");
  const deselectAllBtn = $("[data-deselect-all]");
  const selectAllBtn = $("[data-select-all]");
  let allSelected = false;

  const selectedEls = () => $$(".photo.selected", grid);
  const count = () => (allSelected ? total : selectedEls().length);

  function update() {
    const n = count();
    bar.classList.toggle("show", n > 0);
    deselectAllBtn?.classList.toggle("hidden", n === 0);
    $(".count", bar).textContent = `${n} selected`;
    $$("[data-count-label]", bar).forEach(b => { b.textContent = `${b.dataset.countLabel} ${n}`; });
  }

  function clear() {
    allSelected = false;
    selectedEls().forEach(p => p.classList.remove("selected"));
    update();
  }

  function removeSelected() {   // archived / deleted / restored photos leave this view
    const els = selectedEls();
    const removed = els.map(p => ({ el: p, index: [...grid.children].indexOf(p) }));
    els.forEach(p => p.remove());
    clear();
    return removed;
  }
  
  function undoRemove(removed) {
    removed.sort((a, b) => a.index - b.index)
           .forEach(({ el, index }) => grid.insertBefore(el, grid.children[index] || null));
    update();
  }

  grid.addEventListener("click", e => {
    const photo = e.target.closest(".photo");
    if (!photo) return;
    allSelected = false;
    photo.classList.toggle("selected");
    update();
  });
  selectAllBtn?.addEventListener("click", () => {
    allSelected = true;
    $$(".photo", grid).forEach(p => p.classList.add("selected"));
    update();
  });
  deselectAllBtn?.addEventListener("click", clear);

  const plural = n => `${n} photo${n === 1 ? "" : "s"}`;

  bar.addEventListener("click", e => {
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (!action) return;
    const n = count();
    const els = selectedEls();

    if (action === "edit") openEditPanel({ n, els, collection, onSave: msg => { clear(); toast(msg); } });
    if (action === "collection") openCollectionDialog({ n, collection, onDone: msg => { clear(); toast(msg); } });
    if (action === "archive") {
      const removed = removeSelected();
      toast(`${plural(n)} archived. <a href="archived.html">View Archived Photos</a> · <button class="link-btn" data-undo>Undo</button>`, 8000);
      $("[data-undo]", $(".toast"))?.addEventListener("click", () => {
        undoRemove(removed);
        toast(`Archive undone. ${plural(n)} are back in your library.`);
      });
    }
    if (action === "restore") {
      removeSelected();
      toast(`${plural(n)} restored to your library. <a href="collections.html">View Collections</a>`);
    }
    if (action === "delete") {
      openDeleteDialog({
        n,
        onDelete: () => { removeSelected(); toast(`${plural(n)} permanently deleted.`); },
        onArchive: () => { removeSelected(); toast(`${plural(n)} archived instead. <a href="archived.html">View Archived Photos</a>`); },
      });
    }
  });

  update();
}

/* ---------- Edit Details panel (drawer) ---------- */
function openEditPanel({ n, els, collection, onSave }) {
  let drawer = $(".drawer");
  if (!drawer) {
    drawer = document.createElement("aside");
    drawer.className = "drawer";
    drawer.setAttribute("aria-label", "Photo details");
    document.body.appendChild(drawer);
  }
  const single = n === 1 && els.length === 1;
  const photo = single ? els[0] : null;
  const collectionOptions = COLLECTIONS.map(c =>
    `<option ${single && c === collection ? "selected" : ""}>${c}</option>`).join("");

  drawer.innerHTML = `
    <header>
      <div>
        <h2>Photo Details</h2>
        <span class="scope">${single ? "Editing 1 photo" : `Editing ${n} photos`}</span>
      </div>
      <button class="icon-btn" data-close aria-label="Close">✕</button>
    </header>
    <div class="body">
      <div class="preview ${single ? "" : "stack"}" style="--h:${photo ? photo.dataset.hue : 30}"></div>
      ${single ? `
        <div class="field">
          <label for="ed-name">Photo Name</label>
          <input id="ed-name" type="text" value="${photo.dataset.name}">
        </div>` : `
        <div class="alert alert-ok">Only the fields you change will be applied. Fields marked “Unchanged” keep each photo’s current value.</div>`}
      <div class="field">
        <label for="ed-coll">Collection</label>
        <div style="display:flex; gap:8px; align-items:center;">
          <select id="ed-coll" style="flex:1;">
          ${single ? "" : `<option selected>Unchanged</option>`}
          ${collectionOptions}
          <option value="__new">+ New collection…</option>
        </select>
          <button class="btn" type="button" data-panel-collection>Add to Collection</button>
        </div>
        <div class="hint">Changing this moves the photo${single ? "" : "s"}. To keep ${single ? "it" : "them"} here too, use “Add to Collection”.</div>
      </div>
      <div class="field">
        <span class="label">Category</span>
        <div class="options">
          ${CATEGORIES.map(c => {
            const checked = single ? ["Events", "Night Festival"].includes(c) : c === "Night Festival";
            let mixed = !single && c === "Events";
            mixed = false;
            return `<label><input type="checkbox" ${checked ? "checked" : ""}> ${c}${mixed ? ` <span class="mixed">(some)</span>` : ""}</label>`;
          }).join("")}
        </div>
      </div>
      <div class="field">
        <label for="ed-date">Photo Capture Date</label>
        ${single
          ? `<input id="ed-date" type="date" value="2026-08-14">`
          : `<input id="ed-date" type="text" placeholder="Unchanged" onfocus="this.type='date'">`}
        <div class="hint">Format: YYYY-MM-DD, or pick from the calendar.</div>
      </div>
      <div class="field">
        <span class="label">Media Type</span>
        <div class="options">
          ${single ? "" : `<label><input type="radio" name="ed-media" checked> Unchanged</label>`}
          <label><input type="radio" name="ed-media" ${single && photo.dataset.media === "digital" ? "checked" : ""}> Digital</label>
          <label><input type="radio" name="ed-media" ${single && photo.dataset.media === "film" ? "checked" : ""}> Film</label>
        </div>
      </div>
    </div>
    <footer>
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn-primary" data-save>Save changes${single ? "" : ` to ${n} photos`}</button>
    </footer>`;

  requestAnimationFrame(() => drawer.classList.add("open"));
  const close = () => drawer.classList.remove("open");
  $$("[data-close]", drawer).forEach(b => b.addEventListener("click", close));
  $("[data-panel-collection]", drawer)?.addEventListener("click", () => {
    close();
    openCollectionDialog({
      n,
      collection,
      onDone: msg => toast(msg),
    });
  });
  $("#ed-coll", drawer).addEventListener("change", e => {
    if (e.target.value === "__new") {
      const name = prompt("New collection name");
      if (name) { e.target.insertAdjacentHTML("afterbegin", `<option selected>${name}</option>`); }
      else e.target.selectedIndex = 0;
    }
  });
  $("[data-save]", drawer).addEventListener("click", () => {
    close();
    const coll = $("#ed-coll", drawer).value;
    if (single) {
      const newName = $("#ed-name", drawer).value.trim() || photo.dataset.name;
      photo.dataset.name = newName;
      $(".name", photo).textContent = newName;
      const moved = coll !== collection ? ` and moved to ${coll}` : "";
      onSave(`“${newName}” saved${moved}.`);
    } else {
      const moved = coll !== "Unchanged" && coll !== collection ? ` and moved to ${coll}` : "";
      onSave(`Changes saved to ${n} photos${moved}.`);
    }
  });
}

/* ---------- Dialogs ---------- */
function makeDialog(html) {
  const d = document.createElement("dialog");
  d.innerHTML = html;
  document.body.appendChild(d);
  d.addEventListener("close", () => d.remove());
  $$("[data-cancel]", d).forEach(b => b.addEventListener("click", () => d.close()));
  d.showModal();
  return d;
}

function openDeleteDialog({ n, onDelete, onArchive }) {
  const d = makeDialog(`
    <div class="d-body">
      <div class="warn-icon">!</div>
      <h2>Permanently delete ${n} photo${n === 1 ? "" : "s"}?</h2>
      <p>Deletion cannot be undone. If you might need ${n === 1 ? "it" : "them"} later, archive instead. Archived photos are hidden from your library but can be restored.</p>
    </div>
    <div class="d-actions">
      <button class="btn" data-cancel>Cancel</button>
      <button class="btn" data-archive>Archive Instead</button>
      <button class="btn btn-danger" data-delete>Delete ${n}</button>
    </div>`);
  $("[data-delete]", d).addEventListener("click", () => { d.close(); onDelete(); });
  $("[data-archive]", d).addEventListener("click", () => { d.close(); onArchive(); });
}

function openCollectionDialog({ n, collection, onDone }) {
  const d = makeDialog(`
    <div class="d-body">
      <h2>Add ${n} photo${n === 1 ? "" : "s"} to a collection</h2>
      <div class="field">
        <label for="ac-coll">Collection</label>
        <select id="ac-coll">
          ${COLLECTIONS.filter(c => c !== collection).map(c => `<option>${c}</option>`).join("")}
          <option value="__new">+ New collection…</option>
        </select>
      </div>
      <div class="field hidden" id="ac-new-wrap">
        <label for="ac-new">New collection name</label>
        <input id="ac-new" type="text" placeholder="e.g. Chen-Martinez Wedding Highlights">
      </div>
      <div class="field">
        <span class="label">How?</span>
        <div class="options" style="flex-direction:column;align-items:flex-start">
          <label><input type="radio" name="ac-mode" value="copy" checked> Copy: keep them in ${collection || "their current collection"} too</label>
          <label><input type="radio" name="ac-mode" value="move"> Move: take them out of ${collection || "their current collection"}</label>
        </div>
      </div>
    </div>
    <div class="d-actions">
      <button class="btn" data-cancel>Cancel</button>
      <button class="btn btn-primary" data-ok>Add ${n} photo${n === 1 ? "" : "s"}</button>
    </div>`);
  const sel = $("#ac-coll", d);
  sel.addEventListener("change", () => $("#ac-new-wrap", d).classList.toggle("hidden", sel.value !== "__new"));
  $("[data-ok]", d).addEventListener("click", () => {
    const target = sel.value === "__new" ? ($("#ac-new", d).value.trim() || "New collection") : sel.value;
    const mode = $("input[name=ac-mode]:checked", d).value;
    d.close();
    onDone(`${n} photo${n === 1 ? "" : "s"} ${mode === "copy" ? "copied" : "moved"} to ${target}.`);
  });
}

/* ---------- Upload page ---------- */
function setupUpload(form) {
  let total = Number(form.dataset.total);
  const initialTotal = total;
  const coll = $("#up-coll", form);
  const newWrap = $("#up-new-wrap", form);
  const target = $("#up-target", form);
  const photoGrid = $(".mini-grid.grid", form);
  const selectedCount = $("#upload-selected-count", form);
  const readyCount = $("#upload-ready-count", form);
  const moreTile = $("#upload-more", form);
  const uploadButton = $("button[type=submit]", form);

  function updatePhotoCount() {
    const visible = $$(".photo", photoGrid).length;
    selectedCount.textContent = `Selected Photos (${total})`;
    readyCount.textContent = `${total} / ${total} ready · click a photo to preview, ✕ to remove`;
    moreTile.textContent = `+${Math.max(total - visible, 0)} more`;
    moreTile.classList.toggle("hidden", total <= visible);
    uploadButton.textContent = `Upload ${total} photos`;
  }

  photoGrid.addEventListener("click", e => {
    const removeButton = e.target.closest("[data-remove-photo]");
    if (!removeButton) return;
    e.preventDefault();
    e.stopPropagation();
    removeButton.closest(".photo").remove();
    total -= 1;
    updatePhotoCount();
  });
  updatePhotoCount();

  function showTarget() {
    const name = coll.value === "__new" ? $("#up-new", form).value.trim() : coll.value;
    newWrap.classList.toggle("hidden", coll.value !== "__new");
    target.textContent = name ? `Uploading to: ${name}` : "";
  }
  coll.addEventListener("change", showTarget);
  $("#up-new", form).addEventListener("input", showTarget);

  // Add category dialog: placeholder text, duplicate warning, new category arrives checked
  $("[data-add-category]", form).addEventListener("click", () => {
    const d = makeDialog(`
      <div class="d-body">
        <h2>Add a new category</h2>
        <p>The new category is added to your category list and applied to these ${total} photos.</p>
        <div class="field">
          <label for="cat-name">Category name</label>
          <input id="cat-name" type="text" placeholder="e.g. Night Festival">
          <div class="hint hidden" id="cat-warn" style="color:var(--danger)"></div>
        </div>
      </div>
      <div class="d-actions">
        <button class="btn" data-cancel>Cancel</button>
        <button class="btn btn-primary" data-create>Create</button>
      </div>`);
    const input = $("#cat-name", d), warn = $("#cat-warn", d);
    const existing = () => $$("#up-cats label", form).map(l => l.textContent.trim());
    input.addEventListener("input", () => {
      const v = input.value.trim().toLowerCase();
      const match = existing().find(c => v && (c.toLowerCase() === v || c.toLowerCase().startsWith(v) || v.startsWith(c.toLowerCase())));
      warn.textContent = match ? `Similar category already exists: “${match}”.` : "";
      warn.classList.toggle("hidden", !match);
    });
    $("[data-create]", d).addEventListener("click", () => {
      const name = input.value.trim();
      if (!name) { input.focus(); return; }
      $("#up-cats", form).insertAdjacentHTML("beforeend", `<label><input type="checkbox" checked> ${name}</label>`);
      d.close();
      toast(`Category “${name}” created and applied to ${total} photos.`);
    });
  });

  // Cancel confirmation (Part I)
  $("[data-cancel-upload]", form).addEventListener("click", () => {
    const d = makeDialog(`
      <div class="d-body">
        <h2>Cancel this upload?</h2>
        <p>None of your work will be saved. The ${total} selected photos and the details you entered will be discarded.</p>
      </div>
      <div class="d-actions">
        <button class="btn" data-cancel>No, keep working</button>
        <button class="btn btn-danger" data-yes>Yes, cancel upload</button>
      </div>`);
    $("[data-yes]", d).addEventListener("click", () => { location.href = "photos.html"; });
  });

  // Validation: name every empty field and block the upload until filled
  form.addEventListener("submit", e => {
    e.preventDefault();
    const checks = [
      ["Collection", $("#f-coll", form), coll.value && (coll.value !== "__new" || $("#up-new", form).value.trim())],
      ["Category", $("#f-cat", form), $$("#up-cats input:checked", form).length > 0],
      ["Photo Capture Date", $("#f-date", form), $("#up-date", form).value],
      ["Media Type", $("#f-media", form), $("input[name=up-media]:checked", form)],
    ];
    checks.forEach(([, field, ok]) => field.classList.toggle("invalid", !ok));
    const missing = checks.filter(([, , ok]) => !ok).map(([label]) => label);
    const box = $("#up-errors", form);
    if (missing.length) {
      box.innerHTML = `Please fill in: <strong>${missing.join(", ")}</strong>. Nothing has been uploaded yet.`;
      box.classList.remove("hidden");
      box.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    location.href = `collection.html?uploaded=${total}`;
  });
}

/* ---------- Init ---------- */
$$(".grid[data-prefix]").forEach(grid => {
  renderGrid(grid);
  if (grid.dataset.selectable !== "false") setupSelection(grid);
});
const uploadForm = $("form[data-upload]");
if (uploadForm) setupUpload(uploadForm);

const uploaded = new URLSearchParams(location.search).get("uploaded");
if (uploaded) toast(`${uploaded} of ${uploaded} photos uploaded to Calgary Lantern Festival.`);

/* ---------- Sales (Madison, Task 4) ---------- */
const PRINTS = [
  { name: "Antarctica 2009", coll: "Polar Series", media: "Print", price: 150, hue: 195 },
  { name: "Glacier Blue", coll: "Polar Series", media: "Print", price: 180, hue: 210 },
  { name: "Lake View 0001", coll: "Lake View", media: "Print", price: 150, hue: 120, sold: true },
  { name: "Lake View 0002", coll: "Lake View", media: "Print", price: 255, hue: 140, sold: true },
  { name: "Lake View 0003", coll: "Lake View", media: "Print", price: 287, hue: 100, sold: true },
  { name: "Lake View 0004", coll: "Lake View", media: "Print", price: 80, hue: 160 },
  { name: "Prairie Dusk", coll: "Autumn Prairie", media: "Print", price: 220, hue: 30 },
  { name: "Bow River Morning", coll: "Calgary", media: "Print", price: 120, hue: 180, sold: true },
  { name: "Stampede Lights", coll: "Calgary", media: "Digital licence", price: 60, hue: 340 },
  { name: "Old Town Doors", coll: "Downtown Architecture", media: "Print", price: 95, hue: 260 },
  { name: "Foothills Snow", coll: "Autumn Prairie", media: "Print", price: 140, hue: 220 },
  { name: "Night Market", coll: "Calgary", media: "Digital licence", price: 75, hue: 300 },
];

const SALES = [
  { photo: "Bow River Morning", buyer: "Priya Shah", payment: "Debit", date: "2026-10-04", amount: 120 },
  { photo: "Lake View 0003", buyer: "Tom Becker", payment: "Credit card", date: "2026-09-18", amount: 287 },
  { photo: "Lake View 0002", buyer: "Ana Lopez", payment: "E-transfer", date: "2026-09-02", amount: 255 },
  { photo: "Lake View 0001", buyer: "Sam Lee", payment: "Cash", date: "2026-08-21", amount: 150 },
];

const SALES_STORAGE_KEY = "framewell-sales-v1";
const money = n => `CAD $${Number(n).toFixed(2)}`;
const hueOf = name => (PRINTS.find(p => p.name === name) || { hue: 0 }).hue;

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
    rows.unshift({ photo: params.get("photo"), buyer: params.get("buyer"), payment: params.get("payment"),
                   date: params.get("date"), amount: Number(params.get("amount")) });
    newIndex = 0;
    const saved = persistSales(rows);
    const sold = params.get("media") === "Print" ? " The print is now marked Sold." : "";
    toast(saved
      ? `Sale recorded: “${escapeHTML(params.get("photo"))}”, ${money(params.get("amount"))} (${escapeHTML((params.get("payment") || "").toLowerCase())}) from ${escapeHTML(params.get("buyer") || "")}.${sold}`
      : "Sale recorded for this session, but it couldn't be saved in this browser.");
    if (saved) history.replaceState(null, "", location.pathname);
  }

  const tbody = $("#sales-body", page);
  const search = $("#sales-search", page), pay = $("#sales-pay", page);
  const from = $("#sales-from", page), to = $("#sales-to", page);

  function updateStats() {
    $("#stat-count", page).textContent = rows.length;
    $("#stat-total", page).textContent = money(rows.reduce((sum, sale) => sum + Number(sale.amount), 0));
  }

  function openSaleEditor(index) {
    const sale = rows[index];
    if (!sale) return;

    let dialog = $("#sale-editor");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "sale-editor";
      dialog.className = "sale-editor";
      document.body.appendChild(dialog);
    }
    dialog.innerHTML = `
      <form>
        <div class="d-body">
          <h2>Edit Sale</h2>
          <p>Update the sale details, then save your changes.</p>
          <div class="field">
            <label for="edit-sale-photo">Photo</label>
            <input id="edit-sale-photo" name="photo" type="text" required maxlength="120" value="${escapeHTML(sale.photo)}">
          </div>
          <div class="field">
            <label for="edit-sale-buyer">Buyer</label>
            <input id="edit-sale-buyer" name="buyer" type="text" required maxlength="120" value="${escapeHTML(sale.buyer)}">
          </div>
          <div class="field">
            <label for="edit-sale-payment">Payment method</label>
            <select id="edit-sale-payment" name="payment" required>
              ${["Cash", "Debit", "Credit card", "E-transfer"].map(method =>
                `<option value="${method}" ${sale.payment === method ? "selected" : ""}>${method}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label for="edit-sale-date">Date</label>
            <input id="edit-sale-date" name="date" type="date" required value="${escapeHTML(sale.date)}">
          </div>
          <div class="field">
            <label for="edit-sale-amount">Sale amount (CAD)</label>
            <input id="edit-sale-amount" name="amount" type="number" min="0.01" step="0.01" required value="${Number(sale.amount).toFixed(2)}">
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
          <p>The sale for “${escapeHTML(sale.photo)}” will be permanently deleted. This cannot be undone.</p>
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
    form.addEventListener("submit", event => {
      event.preventDefault();
      normalizeAmountInput(amountInput);
      if (!form.reportValidity()) return;

      const formData = new FormData(form);
      const updatedSale = {
        photo: formData.get("photo").trim(),
        buyer: formData.get("buyer").trim(),
        payment: formData.get("payment"),
        date: formData.get("date"),
        amount: Number(formData.get("amount")),
      };
      if (!updatedSale.photo || !updatedSale.buyer || !Number.isFinite(updatedSale.amount) || updatedSale.amount <= 0) {
        toast("Enter a photo, buyer, payment method, date, and a sale amount greater than zero.");
        return;
      }

      const updatedRows = rows.map((row, rowIndex) => rowIndex === index ? updatedSale : row);
      if (!persistSales(updatedRows)) return;
      rows = updatedRows;
      updateStats();
      render();
      dialog.close();
      toast("Sale updated and saved.");
    });

    dialog.showModal();
    $("#edit-sale-photo", dialog).focus();
  }

  function render() {
    const q = search.value.trim().toLowerCase();
    const shown = rows.filter(r =>
      (!q || r.photo.toLowerCase().includes(q) || r.buyer.toLowerCase().includes(q)) &&
      (!pay.value || r.payment === pay.value) &&
      (!from.value || r.date >= from.value) && (!to.value || r.date <= to.value));
    tbody.innerHTML = shown.map(r => {
      const photo = PRINTS.find(print => print.name === r.photo);
      return `
      <tr data-sale-index="${rows.indexOf(r)}" class="${rows.indexOf(r) === newIndex ? "new" : ""}">
        <td><div class="photo-cell"><span class="mini-thumb" style="--h:${hueOf(r.photo)}"></span><button class="link-btn sale-edit-trigger" type="button" aria-label="Edit sale for ${escapeHTML(r.photo)}">${escapeHTML(r.photo)}</button></div></td>
        <td>${escapeHTML(photo?.coll || "—")}</td><td>${escapeHTML(photo?.media || "—")}</td>
        <td>${escapeHTML(r.buyer)}</td><td>${escapeHTML(r.payment)}</td><td>${escapeHTML(r.date)}</td>
        <td class="amount">${money(r.amount)}</td>
      </tr>`;
    }).join("") ||
      `<tr><td colspan="7" class="subtitle">No sales match your search. <button class="link-btn" data-clear>Clear filters</button></td></tr>`;
    $("[data-clear]", tbody)?.addEventListener("click", () => { search.value = pay.value = from.value = to.value = ""; render(); });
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
  const picker = $("#picker", page), next = $("#to-step-2", page);
  const q = $("#pick-search", page), coll = $("#pick-coll", page), media = $("#pick-media", page);
  let chosen = null;

  coll.insertAdjacentHTML("beforeend", [...new Set(PRINTS.map(p => p.coll))].map(c => `<option>${c}</option>`).join(""));

  function render() {
    const s = q.value.trim().toLowerCase();
    const list = PRINTS.filter(p =>
      (!s || p.name.toLowerCase().includes(s)) && (!coll.value || p.coll === coll.value) && (!media.value || p.media === media.value));
    picker.innerHTML = list.map(p => `
      <div class="photo ${p.sold ? "sold" : ""} ${chosen === p ? "selected" : ""}" data-name="${p.name}"
           title="${p.sold ? "Already sold" : "Select this photo"}">
        <div class="thumb" style="--h:${p.hue}">
          <span class="check">✓</span>
          <span class="badge">${p.sold ? "SOLD" : p.media === "Print" ? "PRINT" : "DIGITAL"}</span>
        </div>
        <div class="name">${p.name}</div>
        <div class="meta">${p.coll} · ${money(p.price)}</div>
      </div>`).join("") || `<p class="subtitle">No photos match “${q.value}”.</p>`;
  }
  picker.addEventListener("click", e => {
    const el = e.target.closest(".photo");
    if (!el) return;
    const p = PRINTS.find(x => x.name === el.dataset.name);
    if (p.sold) { toast(`“${p.name}” is already sold.`); return; }
    chosen = p;
    next.disabled = false;
    $("#chosen-label", page).textContent = `Selected: ${p.name}`;
    render();
  });
  [q, coll, media].forEach(el => el.addEventListener("input", render));
  render();

  next.addEventListener("click", () => {
    if (!chosen) return;
    $("#sum-thumb", page).style.setProperty("--h", chosen.hue);
    $("#sum-name", page).textContent = chosen.name;
    $("#sum-coll", page).textContent = chosen.coll;
    $("#sum-media", page).textContent = chosen.media;
    $("#sum-price", page).textContent = money(chosen.price);
    $("#amount-hint", page).textContent = `Listed price: ${money(chosen.price)}`;
    $("#sold-note", page).classList.toggle("hidden", chosen.media !== "Print");
    step1.classList.add("hidden");
    step2.classList.remove("hidden");
    $$(".stepper .step", page).forEach((s, i) => s.className = `step ${i === 0 ? "done" : "current"}`);
    window.scrollTo(0, 0);
  });
  $("#back-step-1", page).addEventListener("click", () => {
    step2.classList.add("hidden");
    step1.classList.remove("hidden");
    $$(".stepper .step", page).forEach((s, i) => s.className = `step ${i === 0 ? "current" : ""}`);
  });

  $("#sale-date", page).value = new Date().toISOString().slice(0, 10);

  const amountInput = $("#sale-amount", page);
  amountInput.addEventListener("blur", () => normalizeAmountInput(amountInput));

  $("#sale-form", page).addEventListener("submit", e => {
    e.preventDefault();
    normalizeAmountInput(amountInput);
    const f = id => $(id, page);
    const checks = [
      ["Buyer name", "#fs-buyer", f("#sale-buyer").value.trim()],
      ["Payment method", "#fs-pay", f("#sale-pay").value],
      ["Transaction date", "#fs-date", f("#sale-date").value],
      ["Sale amount", "#fs-amount", Number(f("#sale-amount").value) > 0],
    ];
    checks.forEach(([, id, ok]) => f(id).classList.toggle("invalid", !ok));
    const missing = checks.filter(c => !c[2]).map(c => c[0]);
    const box = f("#sale-errors");
    if (missing.length) {
      box.innerHTML = `Please fill in: <strong>${missing.join(", ")}</strong>. The sale has not been recorded yet.`;
      box.classList.remove("hidden");
      return;
    }
    const qs = new URLSearchParams({
      photo: chosen.name, media: chosen.media, buyer: f("#sale-buyer").value.trim(), payment: f("#sale-pay").value,
      date: f("#sale-date").value, amount: f("#sale-amount").value,
    });
    location.href = `sales.html?${qs}`;
  });
}

const salesPage = $("[data-sales-page]");
if (salesPage) setupSalesPage(salesPage);
const addSalePage = $("[data-add-sale]");
if (addSalePage) setupAddSale(addSalePage);
