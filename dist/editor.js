'use strict';

const byId = id => document.getElementById(id);
const form = byId('settings');
const gallery = byId('gallery');
const viewport = byId('viewport');
const sheets = byId('sheets');
const pageInput = byId('page-number');
const positionInput = byId('position');
const samples = ['Riviera', 'Lemons', 'Fuji', 'Arch', 'Shore', 'Tuscany', 'Poppies', 'Alpine'];
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const announce = text => { byId('status').textContent = text; };
const totalPages = () => Math.ceil(photos.length / capacity);
const pageOf = photo => Math.floor(photos.indexOf(photo) / capacity);
let photos = [];
let selected = null;
let page = 0;
let capacity = 0;
let paperWidth, paperHeight, cols, rows;
let zoom = null;
let busy = false;
let bookMode = false;
let toastTimer;

function notify(message) {
  const toast = byId('toast');
  clearTimeout(toastTimer);
  toast.hidden = false;
  toast.firstElementChild.textContent = message;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 8000);
}
byId('toast').querySelector('button').onclick = () => { byId('toast').hidden = true; };

function showTab(tab) {
  if (bookMode && tab !== 'preview') flipbook.pause();
  if (bookMode && tab === 'settings' && innerWidth <= 700) flipbook.view(false);
  document.body.dataset.tab = tab;
  if (tab === 'settings' && innerWidth <= 700) zoom = null;
  for (const button of document.querySelectorAll('nav button')) {
    const isActive = button.dataset.tab === tab ||
      (tab === 'preview' && button.dataset.tab === 'settings' && innerWidth > 700);
    if (isActive) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  requestAnimationFrame(sizePreview);
}
document.querySelectorAll('nav button').forEach(button => {
  button.onclick = () => showTab(button.dataset.tab);
});
matchMedia('(max-width: 700px)').addEventListener('change', () => showTab(document.body.dataset.tab));

function percent(part, whole) { return (part / whole * 100) + '%'; }

// This flag only selects a screen stylesheet effect. It never changes the
// printable grade, user files, sheet geometry or printer settings.
function updatePaperPreview() {
  const enabled = byId('simulate-paper').checked;
  const paper = form.elements.paperType.value;
  if (enabled) viewport.dataset.simulation = paper;
  else delete viewport.dataset.simulation;
  const medium = paper === 'photo' ? 'Photo paper' : 'HVS (plain)';
  byId('preview-medium').textContent = medium + (enabled ? ' · Approximate preview' : ' · Simulation off');
}

// Load the user's grade and guidance. Media selection stays in the driver.
function updateMediaHelp() {
  printColor.load();
  updatePaperPreview();
  const photo = form.elements.paperType.value === 'photo';
  byId('media-name').textContent = photo ? 'Photo Paper' : 'Plain Paper';
  byId('media-tip').textContent = photo
    ? 'Select Photo Paper and match the finish on the package, such as glossy or matte.'
    : 'For HVS, select Plain Paper.';
}

function readMeasure(id, max) {
  const range = byId(id), number = byId(id + '-number');
  if (+range.max !== max || +number.max !== max) range.max = number.max = max;
  if (number.value !== range.value && (document.activeElement !== number || +number.value > max)) number.value = range.value;
  range.style.setProperty('--fill', percent(+range.value, max));
  range.setAttribute('aria-valuetext', range.value + ' millimeters');
  return +range.value;
}

// Spacing changes don't invalidate the page rule or require a viewport measurement.
function updateSpacing() {
  const margin = readMeasure('margin', 30);
  const innerW = paperWidth - margin * 2, innerH = paperHeight - margin * 2;
  // Even on a small sheet leave at least 5 mm per cell.
  const maxGap = Math.floor(Math.min(20,
    cols > 1 ? (innerW - 5 * cols) / (cols - 1) : Infinity,
    rows > 1 ? (innerH - 5 * rows) / (rows - 1) : Infinity));
  const gap = readMeasure('gap', maxGap);
  const cellWidth = (innerW - (cols-1) * gap) / cols;
  const cellHeight = (innerH - (rows-1) * gap) / rows;
  viewport.style.setProperty('--inset-x', percent(margin, paperWidth));
  viewport.style.setProperty('--inset-y', percent(margin, paperHeight));
  viewport.style.setProperty('--gap-x', percent(gap, innerW));
  viewport.style.setProperty('--gap-y', percent(gap, innerH));
  if (bookMode) {
    flipbook.geometry(cellWidth, cellHeight);
    if (flipbook.reading) sizePreview();
  } else {
    // Fit the card inside its own slot. Adjacent photos retain the full slot.
    const cardWidth = Math.min(cellWidth, cellHeight * 88 / 107);
    const cardHeight = cardWidth * 107 / 88;
    sheets.style.setProperty('--frame-w',percent(cardWidth,cellWidth));
    sheets.style.setProperty('--frame-h',percent(cardHeight,cellHeight));
    byId('filter-card').style.setProperty('--ratio',cellWidth / cellHeight);
    byId('card-size').textContent = `${+cardWidth.toFixed(1)} × ${+cardHeight.toFixed(1)} mm · This photo only`;
  }
}

function applyLayout() {
  const option = byId('paper').selectedOptions[0];
  const landscape = form.elements.orientation.value === 'landscape';
  const layout = form.querySelector('[name=slots]:checked');
  const {width:w, height:h} = option.dataset;
  const [width,height] = landscape ? [+h,+w] : [+w,+h];
  const {cols:c, rows:r} = layout.dataset;
  [cols, rows] = landscape ? [+r,+c] : [+c,+r];
  if (width !== paperWidth || height !== paperHeight) {
    zoom = null;
    paperWidth = width;
    paperHeight = height;
    for (const input of form.querySelectorAll('[name=slots]')) {
      const {cols:x,rows:y} = input.dataset;
      input.parentElement.title = landscape ? `${y} columns × ${x} rows` : `${x} columns × ${y} rows`;
    }
    byId('paper-label').textContent = option.value;
    byId('dimensions').textContent = `${width} × ${height} mm`;
    byId('paper-tip').textContent = `Choose ${option.value} paper in ${landscape ? 'landscape' : 'portrait'} orientation (${width} × ${height} mm).`;
    byId('page-rule').textContent = `@page { size: ${width}mm ${height}mm; margin: 0; }`;
    viewport.style.setProperty('--paper-w', width + 'mm');
    viewport.style.setProperty('--paper-h', height + 'mm');
  }
  const oldFirst = selected ? photos.indexOf(selected)
    : bookMode && flipbook.reading ? flipbook.currentIndex : page * capacity;
  const regroup = capacity !== +layout.value;
  capacity = +layout.value;
  byId('gap').disabled = byId('gap-number').disabled = capacity === 1;
  const fit = form.elements.fit.value;
  byId('filter-card').style.setProperty('--fit', fit);
  byId('fit-note').textContent = fit === 'contain'
    ? (bookMode ? 'Keep the entire video frame visible.' : 'Show the entire photo without cropping.')
    : 'Fill each frame by cropping the edges.';
  form.classList.toggle('landscape', landscape);
  sheets.classList.toggle('guides', byId('guides').checked);
  viewport.style.setProperty('--cols',cols);
  viewport.style.setProperty('--rows',rows);
  viewport.style.setProperty('--fit',fit);
  updateSpacing();

  if (regroup) {
    page = Math.floor(oldFirst / capacity);
    renderSheets();
    if (photos.length) announce('Page ' + (page + 1) + ' of ' + totalPages() + '.');
  } else sizePreview();
}

form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', event => {
  const field = event.target;
  if (field.hasAttribute('data-grade')) return printColor.render();
  if (field.id === 'simulate-paper') return updatePaperPreview();
  if (field.name === 'paperType') {
    updateMediaHelp();
    return;
  }
  if (field.type === 'number') {
    if (!field.validity.valid || !field.value) return;
    byId(field.id.replace('-number','')).value = field.value;
  }
  if (field.type === 'range' || field.type === 'number') updateSpacing();
  else applyLayout();
});
for (const id of ['margin', 'gap']) {
  const number = byId(id + '-number');
  number.addEventListener('change', () => {
    if (number.value !== '') byId(id).value = Math.round(+number.value);
    number.value = byId(id).value;
    updateSpacing();
  });
  number.parentElement.addEventListener('click', () => number.focus());
}
for (const input of document.querySelectorAll('input[type=number]')) {
  input.addEventListener('focus', () => input.select());
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      input.blur();
    }
  });
}
function resetSettings() {
  form.reset();
  byId('guides').checked = bookMode;
  if (bookMode) form.elements.slots.value = '10';
}
byId('reset').onclick = () => {
  resetSettings();
  printColor.resetWorkspace();
  zoom = null;
  updateMediaHelp();
  applyLayout();
  announce('Print settings reset.');
};

// The photo and flipbook workspaces keep separate libraries and settings.
const printControls = [...form.querySelectorAll('input:not([data-grade]),select')];
const preferences = new Map();
let otherLibrary = { photos: [], selected: null, first: 0 };
const modes = { photos: byId('photo-mode'), book: byId('book-mode') };
function switchMode(mode) {
  const previous = document.body.dataset.mode;
  if (mode === previous || busy || document.querySelector('dialog[open]')) return;
  preferences.set(previous, {
    zoom, values: printControls.map(el => el.matches('[type=radio],[type=checkbox]') ? el.checked : el.value)
  });
  const library = otherLibrary;
  otherLibrary = {photos, selected, first: page * capacity};
  selectPhoto(null);
  if (bookMode) flipbook.view(false);
  photos = library.photos;
  bookMode = mode === 'book';
  document.body.dataset.mode = mode;
  if (document.body.classList.contains('expanded')) byId('expand').click();
  for (const [name, button] of Object.entries(modes)) button.setAttribute('aria-pressed',String(mode === name));
  const noun = bookMode ? 'Frames' : 'Photos';
  byId('library-title').textContent = byId('tab-title').textContent = noun;
  byId('grid-label').textContent = noun + ' per page';
  byId('clear-title').textContent = bookMode ? 'Clear the flipbook?' : 'Clear all photos?';
  gallery.setAttribute('aria-label', bookMode ? 'Frame order' : 'Photo order');
  byId('toast').hidden = true;

  resetSettings();
  byId('gap').max = byId('gap-number').max = 20;
  const saved = preferences.get(mode);
  if (saved) {
    printControls.forEach((el,i) => {
      if (typeof saved.values[i] === 'boolean') el.checked = saved.values[i];
      else el.value = saved.values[i];
    });
  }
  capacity = +form.elements.slots.value;
  page = Math.floor(library.first / capacity);
  showTab('preview');
  updateMediaHelp();
  applyLayout();
  zoom = saved?.zoom ?? null;
  renderLibrary();
  selectPhoto(library.selected, true);
  document.querySelector('.settings').scrollTop = 0;
  announce(`${modes[mode].textContent} workspace. ${photos.length} ${noun.toLowerCase()}.`);
}
for (const [mode,button] of Object.entries(modes)) button.onclick = () => switchMode(mode);

function sizePreview() {
  if (!viewport.clientWidth || !paperWidth) return;
  const css = getComputedStyle(viewport);
  const w = viewport.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
  const h = viewport.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
  if (bookMode) flipbook.size(w, h);
  const mm = 96 / 25.4;
  const auto = Math.min(w / paperWidth, h / paperHeight) / mm;
  const scale = zoom ?? Math.max(.01, auto);
  sheets.style.setProperty('--preview-w', paperWidth * mm * scale + 'px');
  sheets.style.setProperty('--preview-h', paperHeight * mm * scale + 'px');
  byId('zoom-value').textContent = Math.round(scale * 100) + '%';
  byId('zoom-out').disabled = !photos.length || scale <= .1;
  byId('zoom-in').disabled = !photos.length || scale >= 2;
  byId('zoom-value').disabled = !photos.length;
}
new ResizeObserver(sizePreview).observe(viewport);
function changeZoom(step) {
  zoom = step ? clamp((parseInt(byId('zoom-value').textContent) + step) / 100, .1, 2) : null;
  sizePreview();
  viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
  viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2;
}
byId('zoom-out').onclick = () => changeZoom(-10);
byId('zoom-in').onclick = () => changeZoom(10);
byId('zoom-value').onclick = () => changeZoom(0);
byId('expand').onclick = () => {
  const expanded = document.body.classList.toggle('expanded');
  byId('expand').setAttribute('aria-pressed', String(expanded));
  byId('expand').title = expanded ? 'Exit expanded preview' : 'Expand preview';
  byId('expand').setAttribute('aria-label', byId('expand').title);
  zoom = null;
  sizePreview();
};

function showPage(index, speak = false) {
  const total = totalPages();
  page = clamp(index, 0, Math.max(0, total - 1));
  sheets.querySelector('.current')?.classList.remove('current');
  sheets.children[page]?.classList.add('current');
  if (selected && pageOf(selected) !== page) selectPhoto(null);
  byId('total').textContent = total;
  byId('print').title = total
    ? 'Print ' + total + (total === 1 ? ' page' : ' pages') + ' at 100% scale. See Help for print settings.'
    : 'Add photos before printing';
  pageInput.value = page + 1;
  pageInput.max = total;
  pageInput.style.width = Math.max(32, 18 + String(total).length * 10) + 'px';
  byId('previous').disabled = !page;
  byId('next').disabled = page >= total - 1;
  byId('empty').hidden = !!photos.length;
  byId('paper-caption').hidden = !photos.length;
  document.querySelector('.pager').hidden = !photos.length;
  sizePreview();
  if (speak) announce(`Page ${page + 1} of ${total}.`);
}
byId('previous').onclick = () => showPage(page - 1, true);
byId('next').onclick = () => showPage(page + 1, true);
pageInput.onchange = () => showPage(pageInput.value ? Math.round(+pageInput.value) - 1 : page, true);
viewport.onkeydown = event => {
  if (event.target !== viewport || !photos.length) return;
  if (bookMode && flipbook.reading) return flipbook.keydown(event);
  const delta = {ArrowRight:1, ArrowLeft:-1}[event.key];
  if (delta) {
    event.preventDefault();
    showPage(page + delta, true);
  }
};

// Reconcile cells in order. Crossing a page boundary moves the overflow
// cell to its neighbor without detaching the other pictures on that page.
function placeCells(start, end) {
  for (let i = start; i < end; i++) {
    const grid = sheets.children[Math.floor(i / capacity)].firstElementChild;
    const at = grid.children[i % capacity] ?? null;
    if (at !== photos[i].cell) grid.insertBefore(photos[i].cell, at);
  }
}

function renderSheets(start = 0) {
  const total = totalPages();
  if (total !== sheets.childElementCount) {
    while (sheets.childElementCount > total) sheets.lastElementChild.remove();
    while (sheets.childElementCount < total) {
      const sheet = document.createElement('div');
      sheet.className = 'sheet';
      sheet.setAttribute('role', 'group');
      const grid = document.createElement('div');
      grid.className = 'sheet-grid';
      sheet.append(grid);
      sheets.append(sheet);
    }
    for (let i = 0; i < total; i++) {
      sheets.children[i].setAttribute('aria-label', `Page ${i+1} of ${total}`);
    }
  }
  placeCells(start, photos.length);
  showPage(page);
}

function syncButtons() {
  for (const button of Object.values(modes)) button.disabled = busy;
  byId('edit-filters').disabled = busy || !photos.length;
  byId('print').disabled = busy || !photos.length;
  byId('clear').disabled = busy || !photos.length;
  byId('samples').disabled = busy;
  for (const button of document.querySelectorAll('[data-add]')) button.disabled = busy;
}
function labelPhotos(start, end) {
  for (let i = start; i < end; i++) {
    const photo = photos[i];
    if (photo.badge.textContent !== String(i+1)) photo.badge.textContent = i + 1;
    photo.button.setAttribute('aria-label', `${bookMode ? 'Frame' : 'Photo'} ${i+1} of ${photos.length}, ${photo.name}`);
    if (bookMode) photo.cell.dataset.position = i + 1;
  }
}

// A fresh library replaces both lists. Adds and removals reuse existing nodes.
function renderLibrary(start = 0) {
  const hasSamples = Boolean(photos[0]?.sample);
  document.body.classList.toggle('samples', hasSamples);
  for (const button of document.querySelectorAll('[data-add]')) {
    button.title = hasSamples ? 'Choose photos to replace the sample set' : 'Choose photos from your device';
  }
  if (gallery.firstElementChild !== photos[0]?.li && start === 0) {
    gallery.replaceChildren();
    sheets.replaceChildren();
  }
  labelPhotos(0, photos.length);
  for (let i = gallery.childElementCount; i < photos.length; i++) gallery.append(photos[i].li);
  byId('count').textContent = byId('mobile-count').textContent = photos.length;
  byId('gallery-empty').hidden = !!photos.length;
  byId('drag-note').hidden = photos.length < 2;
  syncButtons();
  renderSheets(start);
  if (bookMode) flipbook.refresh();
  selectPhoto(selected);
}

function selectPhoto(photo, reveal = false) {
  if (selected) {
    selected.button.setAttribute('aria-pressed', 'false');
    selected.cell.classList.remove('selected');
  }
  selected = photo;
  byId('selection').hidden = !photo;
  byId('active-filter').textContent = photo?.effect?.label ?? '';
  if (!photo) return;
  const i = photos.indexOf(photo);
  photo.button.setAttribute('aria-pressed', 'true');
  photo.cell.classList.add('selected');
  byId('filename').textContent = photo.name;
  byId('filename').title = photo.name;
  positionInput.value = i + 1;
  positionInput.max = photos.length;
  byId('earlier').disabled = i <= 0;
  byId('later').disabled = i === photos.length - 1;
  if (pageOf(photo) !== page) showPage(pageOf(photo));
  if (bookMode && flipbook.reading) flipbook.jump(i);
  if (reveal) photo.li.scrollIntoView({ block:'nearest' });
}
function deselect() {
  selected?.button.focus();
  selectPhoto(null);
}
byId('deselect').onclick = deselect;
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if (document.body.classList.contains('expanded')) byId('expand').click();
  else if (selected) deselect();
});

function move(photo, index, refocus = false) {
  const from = photos.indexOf(photo);
  if (from < 0) return;
  const to = clamp(index, 0, photos.length - 1);
  if (from !== to) {
    photos.splice(from, 1);
    photos.splice(to, 0, photo);
    gallery.insertBefore(photo.li, photos[to+1]?.li ?? null);
    const start = Math.min(from,to), end = Math.max(from,to) + 1;
    labelPhotos(start,end);
    photo.cell.remove();
    placeCells(start,end);
    announce(`${photo.name} moved to position ${to+1}, page ${Math.floor(to/capacity)+1} of ${totalPages()}.`);
  }
  selectPhoto(photo, true);
  if (refocus) photo.button.focus({preventScroll:true});
}
byId('earlier').onclick = () => move(selected, photos.indexOf(selected) - 1);
byId('later').onclick = () => move(selected, photos.indexOf(selected) + 1);
positionInput.onchange = () => {
  if (positionInput.value) move(selected, Math.round(+positionInput.value) - 1);
  else positionInput.value = photos.indexOf(selected) + 1;
};
function release(photo) {
  if (photo.sample) return;
  URL.revokeObjectURL(photo.url);
  if (photo.thumb !== photo.url) URL.revokeObjectURL(photo.thumb);
}
function remove(photo) {
  const index = photos.indexOf(photo);
  if (index < 0) return;
  selectPhoto(null);
  photos.splice(index, 1);
  photo.li.remove();
  photo.cell.remove();
  release(photo);
  if (bookMode && !photos.length) flipbook.clear();
  renderLibrary(index);
  (photos[Math.min(index, photos.length - 1)]?.button || document.querySelector('.upload')).focus();
  announce(`Removed ${photo.name}. ${photos.length} ${bookMode ? 'frames' : 'photos'} left.`);
}
byId('remove').onclick = () => remove(selected);
function clearAll() {
  selectPhoto(null);
  photos.forEach(release);
  photos = [];
  if (bookMode) flipbook.clear();
  zoom = null;
  renderLibrary();
  announce(bookMode ? 'Flipbook cleared.' : 'All photos cleared.');
  (bookMode ? byId('edit-clip') : document.querySelector('.upload')).focus();
}
byId('clear').onclick = () => {
  if (photos[0]?.sample) clearAll();
  else byId('clear-dialog').showModal();
};
byId('confirm-clear').onclick = () => {
  byId('clear-dialog').close();
  clearAll();
};

let dragging;
function endDrag() {
  dragging?.li.classList.remove('dragging');
  gallery.querySelector('.target')?.classList.remove('target');
  dragging = null;
}
function createPhoto(name, url, thumb = url, sample = false, image = new Image()) {
  const li = byId('thumbnail').content.firstElementChild.cloneNode(true);
  const button = li.querySelector('.thumb');
  const cell = document.createElement('div');
  const photo = {name, url, thumb, sample, li, button, cell, badge:button.querySelector('span'), framed:false};
  cell.className = 'cell';
  image.alt = name;
  image.draggable = false;
  if (sample) image.src = url;
  cell.append(image);
  cell.onclick = () => {
    if (innerWidth <= 960 && !document.body.classList.contains('expanded')) {
      showTab('photos');
      selectPhoto(photo, true);
    } else selectPhoto(selected === photo ? null : photo, true);
  };
  button.title = name;
  button.setAttribute('aria-pressed','false');
  button.querySelector('img').src = thumb;
  button.onclick = event => {
    if (event.detail === 0) {
      selectPhoto(photo, true);
      positionInput.focus();
    } else selectPhoto(selected === photo ? null : photo, true);
  };
  const trash = li.querySelector('.quick-remove');
  trash.title = 'Remove ' + name;
  trash.setAttribute('aria-label', trash.title);
  trash.onclick = () => remove(photo);
  button.onkeydown = event => {
    if (!bookMode && !busy && event.key.toLowerCase() === 'f' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      photoFilters.open(photo);
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      remove(photo);
      return;
    }
    if (!event.altKey) return;
    const i = photos.indexOf(photo);
    const target = { ArrowLeft:i-1, ArrowRight:i+1, ArrowUp:i-1, ArrowDown:i+1, Home:0, End:photos.length-1 }[event.key];
    if (target !== undefined) {
      event.preventDefault();
      move(photo, target, true);
    }
  };
  button.ondragstart = event => {
    dragging = photo;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', 'Move photo');
    li.classList.add('dragging');
  };
  button.ondragend = endDrag;
  li.ondragover = event => {
    if (!dragging) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dragging !== photo) li.classList.add('target');
  };
  li.ondragleave = event => {
    if (!li.contains(event.relatedTarget)) li.classList.remove('target');
  };
  li.ondrop = event => {
    if (!dragging) return;
    event.preventDefault();
    const source = dragging;
    endDrag();
    move(source, photos.indexOf(photo));
  };
  return photo;
}

function loadSamples() {
  photos = samples.map(name => createPhoto(name, './samples/' + name.toLowerCase() + '.jpg', undefined, true));
  page = 0;
  renderLibrary();
}
byId('samples').onclick = loadSamples;

// Decode in small batches. Thumbnails stay small even if the original is a large scan.
async function makeThumbnail(image, original) {
  const ratio = 320 / Math.max(image.naturalWidth, image.naturalHeight);
  if (ratio >= 1) return original;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .85));
  return blob ? URL.createObjectURL(blob) : original;
}
async function localPhoto(file) {
  const type = /^image\/(jpe?g|png|webp|avif|gif|bmp)$/i;
  if (!file.size || !(file.type ? type.test(file.type) : /\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(file.name))) return null;
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('No image data');
    const thumb = await makeThumbnail(image, url).catch(() => url);
    return createPhoto(file.name, url, thumb, false, image);
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}
async function addFiles(files) {
  if (!files.length) return;
  if (busy) {
    notify('Please wait for the current photos to finish loading, then try again.');
    return;
  }
  busy = true;
  syncButtons();
  byId('toast').hidden = true;
  const incoming = [];
  const skipped = [];
  try {
    for (let i = 0; i < files.length; i += 3) {
      byId('add-hint').textContent = `Loading ${i+1} of ${files.length}…`;
      const progress = byId('add-hint').textContent;
      document.querySelector('.mobile-add').lastChild.textContent = progress;
      announce(progress);
      const batch = files.slice(i, i + 3);
      const result = await Promise.all(batch.map(localPhoto));
      result.forEach((item,j) => item ? incoming.push(item) : skipped.push(batch[j].name));
    }
    if (incoming.length) {
      selectPhoto(null);
      if (photos[0]?.sample) photos = [];
      const first = photos.length;
      page = Math.floor(first / capacity);
      photos.push(...incoming);
      renderLibrary(first);
      gallery.children[photos.length - incoming.length]?.scrollIntoView({block:'nearest'});
      announce(`Added ${incoming.length} photos. ${totalPages()} pages.`);
    }
    if (skipped.length) {
      const label = skipped.length === 1 ? '“' + skipped[0].slice(0,65) + '”' : skipped.length + ' files';
      notify(`Skipped ${label}. Choose readable JPEG, PNG, WebP, AVIF, GIF or BMP images.`);
    }
  } finally {
    busy = false;
    byId('add-hint').textContent = 'or drag and drop here';
    document.querySelector('.mobile-add').lastChild.textContent = 'Add photos';
    syncButtons();
  }
}
for (const button of document.querySelectorAll('[data-add]')) {
  button.onclick = () => byId('picker').click();
}
byId('picker').onchange = event => {
  const files = Array.from(event.target.files);
  event.target.value = '';
  addFiles(files);
};
const curtain = byId('drop-curtain');
document.addEventListener('dragover', event => {
  if (dragging) return;
  event.preventDefault();
  if (event.dataTransfer.types.includes('Files')) {
    if (document.querySelector('dialog[open]')) return;
    event.dataTransfer.dropEffect = 'copy';
    curtain.querySelector('strong').textContent = bookMode ? 'Drop one MP4 video' : 'Drop photos or an MP4';
    curtain.hidden = false;
  }
});
document.addEventListener('dragleave', event => {
  if (!event.relatedTarget) curtain.hidden = true;
});
document.addEventListener('drop', event => {
  event.preventDefault();
  curtain.hidden = true;
  const files = Array.from(event.dataTransfer.files);
  if (!files.length || document.querySelector('dialog[open]')) return;
  if (bookMode || files.some(file => file.type.startsWith('video/') || /\.mp4$/i.test(file.name))) {
    if (busy || files.length !== 1) return notify('Drop one MP4 at a time after your photos finish loading.');
    flipbook.open(files[0]);
  } else addFiles(files);
});
window.addEventListener('blur', () => { curtain.hidden = true; });

byId('help').onclick = () => byId('help-dialog').showModal();
for (const button of document.querySelectorAll('[data-close]')) {
  button.onclick = () => button.closest('dialog').close();
}
byId('print').onclick = async () => {
  if (!photos.length || busy) return;
  const pending = photos.map(p => p.cell.firstElementChild).filter(image => !image.complete);
  try {
    await Promise.all(pending.map(image => image.decode()));
    if (photos.some(p => !p.cell.firstElementChild.naturalWidth)) throw new Error('Unavailable image');
    window.print();
  } catch {
    notify('Printing could not start. Check that all images are readable and try again.');
  }
};

if (matchMedia('(pointer: coarse)').matches) {
  byId('drag-note').lastChild.textContent = 'Tap a photo to change its position';
}
showTab('preview');
updateMediaHelp();
applyLayout();
loadSamples();
