'use strict';

// Keep the full-resolution source intact. Identical color operations apply to
// the thumbnail, the editing proof, and the image element used for printing.
const photoFilters = (() => {
  const dialog = byId('filter-dialog');
  const preview = byId('filter-preview');
  const strength = byId('strength');
  const frame = byId('polaroid');
  const options = [...dialog.querySelectorAll('[name=look]')];
  const treatments = {
    original: () => '',
    warm: s => `sepia(${.38*s}) saturate(${1+.48*s}) brightness(${1+.04*s})`,
    cool: s => `invert(1) sepia(${.33*s}) invert(1) brightness(${1+.035*s}) saturate(${1+.12*s})`,
    vivid: s => `saturate(${1+.95*s}) contrast(${1+.14*s})`,
    mono: s => `grayscale(${s})`,
    sepia: s => `sepia(${s})`,
    fade: s => `saturate(${1-.44*s}) contrast(${1-.28*s}) brightness(${1+.12*s})`,
    rose: s => `sepia(${.37*s}) hue-rotate(${-36*s}deg) saturate(${1+.5*s}) brightness(${1+.04*s})`
  };

  function describe(photo) {
    const color = photo.effect;
    const summary = [color && `${color.label} · ${color.amount}%`, photo.framed && 'Polaroid frame']
      .filter(Boolean).join(' · ');
    photo.button.setAttribute('aria-description',summary);
    photo.button.title = summary ? photo.name + ' · ' + summary : photo.name;
    byId('active-filter').textContent = color?.label ?? '';
  }

  frame.onchange = () => {
    selected.framed = frame.checked;
    for (const el of [selected.cell, selected.button, byId('filter-card')]) {
      el.classList.toggle('framed', selected.framed);
    }
    describe(selected);
  };

  function update(photo, key, amount) {
    const original = key === 'original';
    const option = options.find(input => input.value === key);
    option.checked = true;
    const label = option.nextElementSibling.textContent.trim();
    const filter = amount ? treatments[key](amount / 100) : '';
    photo.effect = original ? null : {key, amount, label};
    const thumb = photo.button.querySelector('img');
    for (const image of [photo.cell.querySelector('img'),thumb,preview]) {
      image.style.setProperty('--look', filter);
    }
    photo.button.classList.toggle('filtered', !original && amount > 0);
    describe(photo);
    strength.disabled = byId('reset-filter').disabled = original;
    strength.value = amount;
    strength.style.setProperty('--fill', amount + '%');
    byId('strength-value').value = amount + '%';
  }

  function show(photo) {
    selectPhoto(photo, true);
    const index = photos.indexOf(photo);
    byId('filter-counter').textContent = `Photo ${index+1} of ${photos.length}`;
    byId('filter-prev').disabled = index === 0;
    byId('filter-next').disabled = index === photos.length - 1;
    preview.src = photo.url;
    preview.alt = photo.name;
    frame.checked = photo.framed;
    byId('filter-card').classList.toggle('framed',photo.framed);
    for (const input of options) {
      const image = input.nextElementSibling.querySelector('img');
      image.src = photo.thumb;
      image.style.setProperty('--look', treatments[input.value](1));
    }
    update(photo, photo.effect?.key ?? 'original', photo.effect?.amount ?? 0);
  }
  function open(photo) {
    if (!photo || busy || bookMode) return;
    show(photo);
    dialog.showModal();
    dialog.querySelector('[name=look]:checked').focus({preventScroll:true});
  }
  byId('edit-filters').onclick = () => open(selected ?? photos[page*capacity]);
  byId('filter-prev').onclick = () => show(photos[photos.indexOf(selected)-1]);
  byId('filter-next').onclick = () => show(photos[photos.indexOf(selected)+1]);
  for (const option of options) {
    option.onchange = () => update(selected, option.value,
      option.value === 'original' ? 0 : (selected.effect?.amount ?? 100));
  }
  strength.oninput = () => update(selected, selected.effect.key, +strength.value);
  byId('reset-filter').onclick = () => update(selected,'original',0);
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    for (const img of dialog.querySelectorAll('img')) img.removeAttribute('src');
  });
  return {open};
})();
