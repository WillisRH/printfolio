// Local browser benchmark. Supply an older build and dist to compare them.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const {chromium} = createRequire(resolve(process.env.TOOL_ROOT || '.', 'package.json'))('playwright-core');
const browser = await chromium.launch({executablePath:process.env.BROWSER_PATH, args:['--disable-background-networking']});
const builds = process.argv.length > 2 ? process.argv.slice(2) : ['dist'];
const runs = new Map(builds.map(build => [build, []]));

async function measure(build) {
  const page = await browser.newPage({offline:true, reducedMotion:'reduce', viewport:{width:1366,height:768}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(pathToFileURL(resolve(build,'index.html')).href);
    const result = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 110;
      canvas.getContext('2d').fillRect(10,10,80,60);
      const blob = await new Promise(done => canvas.toBlob(done));
      const files = Array.from({length:240}, (_,i) => new File([blob],i+'.png',{type:'image/png'}));
      const list = document.querySelector('#gallery');
      const pages = document.querySelector('#sheets');
      const margin = document.querySelector('#margin');
      const flush = () => pages.querySelector('.current .cell').getBoundingClientRect();
      await addFiles(files);
      await document.fonts.ready;
      await new Promise(requestAnimationFrame);
      const item = list.querySelector('.thumb');
      const moveItem = i => item.dispatchEvent(new KeyboardEvent('keydown', {
        key: i % 2 ? 'ArrowLeft' : 'ArrowRight', altKey:true, bubbles:true
      }));
      const adjust = i => {
        margin.value = i % 2 ? '10' : '12';
        margin.dispatchEvent(new Event('input',{bubbles:true}));
      };
      function time(n, action) {
        flush();
        const start = performance.now();
        for (let i=0; i<n; i++) {
          action(i);
          flush(); // include style recalculation and layout, exclude paint
        }
        return Math.round((performance.now() - start) * 10) / 10;
      }
      moveItem(0);
      if (list.children[1].querySelector('.thumb') !== item) throw Error('Move failed');
      moveItem(1);
      adjust(0);
      adjust(1);
      const firstPage = pages.firstElementChild;
      const lastPage = pages.lastElementChild;
      const moves = time(24, moveItem);
      const reusedPages = pages.firstElementChild === firstPage && pages.lastElementChild === lastPage;
      if (item !== list.querySelector('.thumb') || !item.title.includes('0.png')) throw Error('Reorder failed');
      const margins = time(40, adjust);
      const removals = time(16, () => list.lastElementChild.querySelector('.quick-remove').click());
      let color;
      const grade = document.querySelector('#grade-contrast');
      if (grade) {
        document.querySelector('#grading').open = true;
        color = time(40, i => {
          grade.value = i % 2 ? '10' : '12';
          grade.dispatchEvent(new Event('input',{bubbles:true}));
        });
        if (!getComputedStyle(pages.querySelector('img')).filter.includes('print-grade')) throw Error('Grade failed');
      }
      return {moves, margins, removals, color, reusedPages, remaining:list.children.length};
    });
    assert.deepEqual(errors, []);
    assert.equal(result.remaining,224);
    return result;
  } finally {
    await page.close();
  }
}

try {
  console.log('Chromium',browser.version(), '· 240 local PNGs · elapsed milliseconds per batch');
  console.log('build, run, 24 moves, 40 margins, 16 removals, 40 color changes (when supported)');
  for (let i=0; i<5; i++) {
    for (const build of (i%2 ? [...builds].reverse() : builds)) {
      const sample = await measure(build);
      runs.get(build).push(sample);
      console.log(build, i+1, sample.moves, sample.margins, sample.removals, sample.color ?? 'n/a');
    }
  }
  for (const [build, samples] of runs) {
    const median = key => samples.map(s => s[key]).sort((a,b) => a-b)[2];
    console.log(build, 'medians', {
      moves24:median('moves'), margins40:median('margins'), removals16:median('removals'),
      color40:median('color') ?? 'n/a',
      reusedPagesOnMove:samples.every(s => s.reusedPages)
    });
  }
} finally {
  await browser.close();
}

