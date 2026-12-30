'use strict';

// The active paper has one set of adjustments in each workspace. Nothing
// survives a reload, and changing paper never rewrites an individual look.
const printColor = (() => {
  const id = name => document.getElementById(name);
  const fields = [...document.querySelectorAll('[data-grade]')];
  const reset = id('reset-grade');
  const settings = {photos:{}, book:{}};
  const workspace = () => settings[document.body.dataset.mode];
  const paper = () => id('settings').elements.paperType.value;

  // Combine saturation around sRGB luma, contrast around half gray,
  // brightness and RGB channel gains in a single alpha-preserving transform.
  // One shared SVG resource updates every view, including printed sheets.
  function matrix(values) {
    const {brightness:b, contrast:c, saturation:s} = values;
    const luma = [.2126,.7152,.0722];
    const rows = ['red','green','blue'].flatMap((channel, i) => {
      const gain = (1 + b/100) * (1 + values[channel]/100);
      const row = luma.map((weight,j) =>
        gain * (1 + c/100) * ((i === j ? 1 + s/100 : 0) - weight*s/100));
      return [...row,0,-c/200 * gain];
    });
    return [...rows,0,0,0,1,0].join(' ');
  }

  function render() {
    const values = {};
    for (const field of fields) {
      const key = field.dataset.grade;
      const n = values[key] = +field.value;
      const label = (n > 0 ? '+' : '') + n + '%';
      if (id('value-'+key).value !== label) {
        id('value-'+key).value = label;
        field.setAttribute('aria-valuetext',label);
      }
      field.style.setProperty('--fill', (50 + 50*n/field.max) + '%');
    }
    workspace()[paper()] = values;
    const active = Object.values(values).some(Boolean);
    if (active) id('grade-matrix').setAttribute('values', matrix(values));
    // Neutral bypasses filtering entirely. Never grade white borders or guides.
    document.body.classList.toggle('graded',active);
    reset.disabled = !active;
    const status = active ? 'Adjusted' : 'Neutral';
    if (id('grade-status').textContent !== status) id('grade-status').textContent = status;
  }
  function load() {
    const values = workspace()[paper()];
    id('grade-paper').textContent = paper() === 'photo' ? 'Photo paper' : 'HVS (plain)';
    for (const field of fields) field.value = values?.[field.dataset.grade] ?? 0;
    render();
  }
  reset.onclick = () => {
    delete workspace()[paper()];
    load();
    fields[0].focus({preventScroll:true});
    id('status').textContent = 'Print color reset for ' + id('grade-paper').textContent + '.';
  };
  id('test-guide').onclick = () => id('guide-dialog').showModal();
  return {load, render, resetWorkspace() { settings[document.body.dataset.mode] = {}; }};
})();

