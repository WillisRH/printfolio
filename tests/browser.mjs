import { before, after, beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const tools = createRequire(resolve(process.env.TOOL_ROOT || '.', 'package.json'));
const checks = createRequire(resolve(process.env.CHECK_ROOT || '.', 'package.json'));
const { chromium } = tools('playwright-core');
const { PDFDocument, PDFName, decodePDFRawStream } = checks('pdf-lib');
const axe = checks('axe-core');
let browser, page, errors, files;

before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH,
    args: ['--disable-background-networking', '--disable-sync', '--no-first-run']
  });
  const blank = await browser.newPage({offline:true});
  const data = await blank.evaluate(() => [[640,320], [180,360], [150,150]].map(([w,h]) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#da6';
    ctx.fillRect(0,0,w,h);
    ctx.fillStyle = '#259';
    ctx.fillRect(w/3,0,w/3,h);
    return c.toDataURL().split(',')[1];
  }));
  files = Array.from({length: 101}, (_, i) => ({
    name: `local-${i}.png`, mimeType: 'image/png', buffer: Buffer.from(data[i%3], 'base64')
  }));
  await blank.close();
});
after(async () => browser?.close());
beforeEach(async () => {
  errors = [];
  page = await browser.newPage({offline:true, viewport:{width:1366,height:768}});
  page.setDefaultTimeout(3500);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('request', req => { if (!/^(file|blob|data):/.test(req.url())) errors.push(req.url()); });
  await page.goto(pathToFileURL(resolve('dist/index.html')).href);
  await page.locator('.sheet.current img').first().waitFor();
});
afterEach(async () => {
  await page?.close();
  assert.deepEqual(errors, [], 'no script errors or network requests');
});

const text = selector => page.locator(selector).textContent();
const first = () => page.locator('.sheet.current img').first().getAttribute('alt');
const thumbnails = () => page.locator('.thumb');
const enter = async (selector, value) => {
  await page.fill(selector, String(value));
  await page.press(selector, 'Enter');
};
async function add(batch) {
  await page.setInputFiles('#picker',batch);
  await page.waitForFunction(() => !document.querySelector('.upload').disabled);
}
async function pdf(width, height, counts, numbered = false) {
  const buffer = await page.pdf({preferCSSPageSize:true, printBackground:false});
  const doc = await PDFDocument.load(buffer);
  assert.equal(doc.getPageCount(), counts.length);
  return doc.getPages().map((p,i) => {
    const size = p.getSize();
    assert.ok(Math.abs(size.width * 25.4/72 - width) < .45, `Wrong width ${size.width} pt for ${width} mm`);
    assert.ok(Math.abs(size.height * 25.4/72 - height) < .45, `Wrong height ${size.height} pt for ${height} mm`);
    const contents = Buffer.from(decodePDFRawStream(p.node.Contents()).decode()).toString('latin1');
    assert.equal(/\bBT\b/.test(contents), numbered, 'only numbered cards should have text');
    assert.equal((contents.match(/\/X\d+ Do/g) ?? []).length, counts[i], 'image count on page '+(i+1));
    return contents;
  });
}
async function audit() {
  await page.evaluate(axe.source);
  const issues = await page.evaluate(async () => {
    // Measure final foreground/background contrast after dialog fades settle.
    const transitions = document.getAnimations().filter(animation =>
      animation.playState === 'running' && Number.isFinite(animation.effect.getComputedTiming().endTime));
    await Promise.allSettled(transitions.map(animation => animation.finished));
    const results = await window.axe.run(document, {runOnly: {type:'tag', values:['wcag2a','wcag2aa','wcag21aa']}});
    return results.violations.map(issue => [issue.id, issue.nodes.map(node => node.target.join(' '))]);
  });
  assert.deepEqual(issues, []);
}
test('samples, keyboard order, pointer order, selection, deletion and page controls', async () => {
  assert.equal(await text('#count'), '8');
  assert.equal(await text('#total'), '2');
  await page.click('#next');
  assert.equal(await first(), 'Poppies');
  await page.click('#previous');
  await thumbnails().first().press('Alt+ArrowRight');
  assert.equal(await first(), 'Lemons');
  assert.equal(await page.locator(':focus').getAttribute('title'), 'Riviera');
  await page.keyboard.press('Alt+End');
  assert.equal(await page.inputValue('#page-number'), '2');
  assert.equal(await page.inputValue('#position'), '8');
  await enter('#position', 1);
  assert.equal(await first(), 'Riviera');
  await page.click('#later');
  await page.click('#earlier');
  await thumbnails().first().dragTo(thumbnails().nth(2));
  assert.equal(await first(), 'Lemons');
  assert.equal(await thumbnails().nth(2).getAttribute('title'), 'Riviera');
  await thumbnails().nth(2).press('Delete');
  assert.equal(await text('#count'), '7');
  await thumbnails().first().hover();
  await page.locator('.quick-remove').first().click();
  assert.equal(await text('#total'), '1');
  assert.equal(await first(), 'Fuji');
});
test('broken files, mixed import, drag and drop, clear, empty and refill', async () => {
  const bad = [{name:'fake.jpg',mimeType:'image/jpeg',buffer:Buffer.from('invalid')},
    {name:'empty.png',mimeType:'image/png',buffer:Buffer.alloc(0)},
    {name:'text.txt',mimeType:'text/plain',buffer:Buffer.from('invalid')}];
  await add(bad);
  assert.match(await text('#toast'), /Skipped 3/);
  assert.equal(await first(), 'Riviera');
  await add([files[0], ...bad, files[1]]);
  assert.equal(await text('#count'), '2');
  assert.equal(await first(), 'local-0.png');
  await add([files[0]]);
  assert.equal(await text('#count'), '3');
  await page.evaluate(data => {
    const transfer = new DataTransfer();
    const array = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    transfer.items.add(new File([array], 'dropped.png', {type:'image/png'}));
    for (const type of ['dragover', 'drop']) document.dispatchEvent(new DragEvent(type, {dataTransfer:transfer}));
  }, files[2].buffer.toString('base64'));
  await page.waitForFunction(() => document.querySelector('#count').textContent === '4');
  assert.equal(await thumbnails().last().getAttribute('title'), 'dropped.png');
  await page.click('#clear');
  await page.keyboard.press('Escape');
  assert.equal(await text('#count'), '4');
  await page.click('#clear');
  await page.click('#confirm-clear');
  assert.ok(await page.isVisible('#empty'));
  assert.ok(await page.isDisabled('#print'));
  await page.click('#samples');
  assert.equal(await text('#count'), '8');
  await page.click('#clear');
  await add([files[1]]);
  assert.equal(await text('#count'), '1');
  await thumbnails().first().click();
  await page.click('#remove');
  assert.ok(await page.isVisible('#empty'));
});
test('many pictures retain order, repaginate, and print beyond the current page', async () => {
  await add(files);
  assert.equal(await text('#count'), '101');
  assert.equal(await text('#total'), '17');
  await enter('#page-number', 17);
  assert.equal(await first(), 'local-96.png');
  await page.click('label:has([name=slots][value="12"])');
  assert.equal(await text('#total'), '9');
  assert.equal(await first(), 'local-96.png');
  await page.evaluate(() => {
    window.keptPages = [...document.querySelectorAll('.sheet')];
    window.keptThumb = document.querySelector('.thumb');
  });
  await thumbnails().last().press('Alt+Home');
  assert.equal(await first(), 'local-100.png');
  assert.ok(await page.evaluate(() => window.keptPages.every((p,i) => p === document.querySelectorAll('.sheet')[i])
    && window.keptThumb === document.querySelectorAll('.thumb')[1]));
  assert.deepEqual(await page.locator('#sheets img').evaluateAll(imgs=>imgs.map(img=>img.alt)),
    [files.at(-1),...files.slice(0,-1)].map(file=>file.name));
  await page.click('#zoom-in');
  await page.click('#expand');
  await page.keyboard.press('Escape');
  await page.click('#zoom-value');
  await page.evaluate(() => { window.print = () => { window.printClicked = true; }; });
  await page.click('#print');
  assert.equal(await page.evaluate(() => window.printClicked), true);
  await pdf(210,297,[...Array(8).fill(12),5]);
});
test('paper sizes and orientations produce correct PDF boxes and populated pages', async () => {
  await add(files.slice(0,7));
  for (const [name,w,h] of [['A4',210,297],['A5',148,210],['A3',297,420],['Letter',215.9,279.4],
    ['Legal',215.9,355.6],['4 × 6 in',101.6,152.4],['5 × 7 in',127,177.8]]) {
    await page.selectOption('#paper',name);
    for (const landscape of [false,true]) {
      await page.click('label:has([value="'+(landscape?'landscape':'portrait')+'"])');
      await pdf(landscape?h:w,landscape?w:h,[6,1]);
    }
  }
});
test('margins, spacing, aspect ratio, crop, guides and reset match across print and screen', async () => {
  await add(files.slice(0,5));
  await page.click('label:has([name=slots][value="4"])');
  await page.selectOption('#paper','Letter');
  await page.click('label:has([value=landscape])');
  await enter('#margin-number', 15);
  await enter('#gap-number', 8);
  const geometry = () => page.evaluate(() => {
    const sheet = document.querySelector('.sheet.current').getBoundingClientRect();
    const cells = [...document.querySelectorAll('.current .cell')].map(el => el.getBoundingClientRect());
    const scale = sheet.width/279.4;
    return [sheet.height,cells[0].left-sheet.left,cells[0].top-sheet.top,
      cells[1].left-cells[0].right,cells[2].top-cells[0].bottom,cells[0].width,cells[0].height].map(n => Math.round(n/scale*10)/10);
  });
  const expected = [215.9,15,15,8,8,120.7,89];
  const check = values => values.forEach((n,i) => assert.ok(Math.abs(n-expected[i]) < .15, JSON.stringify(values)));
  check(await geometry());
  await page.emulateMedia({media:'print'});
  check(await geometry());
  assert.equal(await page.locator('button:visible').count(),0);
  assert.equal(await page.locator('.sheet:visible').count(),2);
  await page.emulateMedia({media:null});
  const [fit] = await pdf(279.4,215.9,[4,1]);
  const matrix = fit.match(/([\d.]+) 0 0 -([\d.]+) ([\d.]+) ([\d.]+) cm\s+0 0 0 RG/);
  assert.ok(matrix && Math.abs(+matrix[1]/+matrix[2] - 2) < .02, '2:1 photo aspect ratio preserved in actual PDF');
  await page.click('label:has([value=cover])');
  assert.equal(await page.locator('.cell img').first().evaluate(img => getComputedStyle(img).objectFit), 'cover');
  const [crop] = await pdf(279.4,215.9,[4,1]);
  assert.notEqual(crop,fit);
  await page.click('label:has(#guides)');
  assert.ok(await page.isChecked('#guides'));
  await page.click('#reset');
  assert.equal(await page.inputValue('#margin-number'),'10');
  assert.equal(await page.inputValue('#paper'),'A4');
  assert.ok(await page.isChecked('[value=contain]'));
  assert.ok(!(await page.isChecked('#guides')));
  assert.equal(await text('#count'),'5');
});
test('phone, tablet and desktop layouts, focus and accessibility', async () => {
  await audit();
  for (const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({width, height:780});
    await page.waitForFunction(() => {
      const sheet = document.querySelector('.current').getBoundingClientRect();
      const viewport = document.querySelector('#viewport').getBoundingClientRect();
      return sheet.width>0 && sheet.width<=viewport.width && sheet.height<=viewport.height;
    });
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
  }
  await page.setViewportSize({width:375,height:740});
  await page.click('nav [data-tab=photos]');
  await thumbnails().first().click();
  await page.click('#later');
  assert.equal(await page.inputValue('#position'),'2');
  await enter('#position', 7);
  await page.click('nav [data-tab=preview]');
  assert.equal(await first(), 'Riviera');
  await page.click('nav [data-tab=settings]');
  await page.click('label:has([value=landscape])');
  assert.ok(await page.isVisible('.current'));
  await audit();
  await page.click('nav [data-tab=photos]');
  await pdf(297,210,[6,2]);
  await page.click('#help');
  assert.ok(await page.isVisible('#help-dialog'));
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id),'help');
});
test('all grids, largest safe spacing, zero margins, keyboard position and mobile selection', async () => {
  await add(files.slice(0,13));
  await page.selectOption('#paper','4 × 6 in');
  await enter('#margin-number',30);
  await enter('#gap-number',20);
  for (const count of [1,2,4,6,9,12]) {
    await page.click('label:has([name=slots][value="'+count+'"])');
    assert.equal(await text('#total'),String(Math.ceil(13/count)));
    assert.equal(await page.isDisabled('#gap'),count === 1);
    assert.ok(await page.locator('.current .cell').evaluateAll(cells => cells.every(cell =>
      cell.clientHeight > 0 && cell.clientWidth > 0)));
    const pages = Array.from({length:Math.ceil(13/count)},(_,i) => Math.min(count,13-i*count));
    await pdf(101.6,152.4,pages);
  }
  await enter('#margin-number',0);
  await enter('#gap-number',0);
  await page.click('label:has([value=cover])');
  await pdf(101.6,152.4,[12,1]);
  await thumbnails().first().press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id),'position');
  await enter('#position',13);
  assert.equal(await first(), 'local-0.png');
  await page.setViewportSize({width:390,height:760});
  await page.click('.current .cell');
  assert.ok(await page.isVisible('#selection'));
  assert.equal(await page.inputValue('#position'),'13');
});

test('paper type updates the simulation and driver guidance without moving the artwork or changing neutral PDFs', async () => {
  const plain = page.getByRole('radio', {name: /HVS/});
  const photo = page.getByRole('radio', {name: 'Photo paper'});
  assert.ok(await plain.isChecked());
  assert.ok(await page.getByRole('switch',{name:'Simulate paper'}).isChecked());
  assert.match(await text('#preview-medium'),/HVS.*Approximate preview/);
  assert.match(await text('#media-note'), /Plain Paper manually.*print dialog or printer driver/);
  await add(files.slice(0,9));
  await page.selectOption('#paper','Letter');
  await page.click('label:has([value=landscape])');
  await page.click('label:has([name=slots][value="4"])');
  await page.click('label:has([value=cover])');
  await enter('#margin-number', 12);
  await enter('#gap-number', 7);
  await page.click('#next');
  await page.click('#zoom-in');

  const layout = () => page.evaluate(() => ({
    size: document.querySelector('#paper').value,
    rule: document.querySelector('#page-rule').textContent,
    page: document.querySelector('#page-number').value,
    total: document.querySelector('#total').textContent,
    zoom: document.querySelector('#zoom-value').textContent,
    order: Array.from(document.querySelectorAll('.cell img'), img => img.alt),
    boxes: Array.from(document.querySelectorAll('.sheet.current, .current .cell'), el => el.getBoundingClientRect().toJSON())
  }));
  const before = await layout();
  const plainPages = await pdf(279.4,215.9,[4,4,1]);
  await plain.press('ArrowRight');
  assert.ok(await photo.isChecked());
  assert.match(await text('#preview-medium'),/Photo paper.*Approximate preview/);
  assert.match(await text('#media-note'), /Photo Paper manually/);
  assert.deepEqual(await layout(), before);
  const photoPages = await pdf(279.4,215.9,[4,4,1]);
  assert.deepEqual(photoPages, plainPages, 'the PDF page drawing commands must remain identical');
  await page.click('#help');
  assert.match(await text('#help-dialog'), /can’t set your printer’s media type/);
  assert.match(await text('#media-tip'), /Photo Paper.*glossy or matte/);
  await page.keyboard.press('Escape');
  await page.selectOption('#paper','A5');
  assert.ok(await photo.isChecked());
  await page.click('#reset');
  assert.ok(await plain.isChecked());
  assert.match(await text('#media-tip'), /HVS.*Plain Paper/);
  assert.equal(await page.inputValue('#paper'), 'A4');
  assert.equal(await text('#count'), '9');
  await page.setViewportSize({width:360, height:740});
  await page.click('nav [data-tab=settings]');
  await page.click('.media-options label:has([value=photo])');
  assert.ok(await photo.isChecked());
  assert.equal(await text('#media-name'), 'Photo Paper');
  assert.ok(await page.isVisible('#paper-caption'));
  await page.click('label:has(#simulate-paper)');
  assert.match(await text('#preview-medium'),/Photo paper.*Simulation off/);
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 360);
  await audit();
});

test('control motion is scoped to normal screens, including pseudo-elements', async () => {
  const readMotion = () => page.evaluate(() => {
    const css = (selector, pseudo) => getComputedStyle(document.querySelector(selector), pseudo);
    return {
      paper: css('.photo-print', '::after').animationName,
      switchDuration: css('.cut-row i', '::after').transitionDuration,
      dialog: css('#help-dialog').animationName,
      backdrop: css('#help-dialog', '::backdrop').animationName,
      gridDuration: css('.grid-icon').transitionDuration,
      buttonDuration: css('#print').transitionDuration,
      artworkEffects: document.querySelector('#sheets').getAnimations({subtree:true}).length
    };
  });
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.click('.media-options label:has([value=photo])');
  await page.click('#help');
  const normal = await readMotion();
  assert.notEqual(normal.paper,'none');
  assert.notEqual(normal.dialog,'none');
  assert.notEqual(normal.backdrop,'none');
  assert.notEqual(normal.gridDuration,'0s');
  assert.equal(normal.artworkEffects,0);
  const off = {paper:'none',switchDuration:'0s',dialog:'none',backdrop:'none',
    gridDuration:'0s',buttonDuration:'0s',artworkEffects:0};
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.deepEqual(await readMotion(), off);
  await page.keyboard.press('Escape');
  await page.click('.media-options label:has([value=hvs])');
  await page.click('.cut-row label');
  assert.equal(await page.evaluate(() => document.getAnimations().length),0);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.click('.media-options label:has([value=photo])');
  await page.click('#help');
  await page.emulateMedia({media:'print'});
  assert.deepEqual(await readMotion(), off);
  assert.equal(await page.evaluate(() => document.getAnimations().length),0);
  assert.equal(await page.locator('#media-note:visible, #help-dialog:visible, .settings:visible').count(),0);
  assert.equal(await page.locator('.sheet:visible').count(),2);
  await page.emulateMedia({media:null});
  await page.keyboard.press('Escape');
  await page.click('#reset');
  await page.click('.media-options label:has([value=photo])');
  await pdf(210,297,[6,2]);
});

// Produce deterministic local MP4s. FFmpeg is only a test fixture generator.
function movie(long = false) {
  const input = long ? 'testsrc2=size=192x108:d=185:r=2' :
    "nullsrc=size=192x108:d=6:r=10,geq=lum='16+3*N':cb=128:cr=128";
  const buffer = execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i',input, '-an',
    '-c:v',long ? 'libvpx-vp9' : 'libx264','-pix_fmt','yuv420p','-g','10','-bf','0',
    ...(long ? ['-deadline','realtime','-cpu-used','8'] : []),
    '-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'],{windowsHide:true});
  return {name:'scene.mp4',mimeType:'video/mp4',buffer};
}
async function chooseVideo(file) {
  const chooser = page.waitForEvent('filechooser');
  await page.click('#edit-clip');
  await (await chooser).setFiles(file);
  await page.locator('#clip-fields:visible, #clip-error:visible').first().waitFor();
}
async function createBook() {
  await page.click('#extract');
  await page.locator('#clip-dialog').waitFor({state:'hidden',timeout:15000});
  await page.locator('#stack .top').waitFor();
}
test('trim a real H.264 MP4, confirm sampled pixels, flip and print, preserve the photo workspace',async () => {
  await add(files.slice(0,8));
  await page.selectOption('#paper','Letter');
  await page.click('#next');
  await page.click('#book-mode');
  assert.ok(await page.isVisible('#book-empty'));
  assert.ok(await page.isDisabled('#print'));
  await chooseVideo(movie());
  await audit();
  await enter('#clip-start',1.05);
  await enter('#clip-end',3.55);
  await enter('#frame-count',5);
  assert.equal(await text('#clip-summary'),'2.5 s selected · 5 frames · 1 print sheet');
  await createBook();
  assert.equal(await text('#count'),'5');
  assert.equal(await text('#frame-counter'),'Frame 1 of 5');
  const pixels = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d',{willReadFrequently:true});
    return [...document.querySelectorAll('#sheets .cell img')].map(img => {
      ctx.drawImage(img,0,0);
      return ctx.getImageData(50,50,1,1).data[0];
    });
  });
  // At 10 fps, sample 10,15,20,25,30. Limited-range YUV converts to full RGB.
  pixels.forEach((p,i) => assert.ok(Math.abs(p - (10+5*i)*3*255/219)<4, JSON.stringify(pixels)));
  const turn = await page.evaluate(() => {
    document.querySelector('#frame-next').click();
    return getComputedStyle(document.querySelector('#stack .turn')).animationName;
  });
  assert.notEqual(turn,'none');
  assert.equal(await text('#frame-counter'),'Frame 2 of 5');
  await page.press('#viewport','End');
  assert.equal(await text('#frame-counter'),'Frame 5 of 5');
  await page.press('#viewport','Home');
  await page.selectOption('#speed','2');
  await page.click('#play-book');
  await page.waitForFunction(()=>document.querySelector('#scrub').value==='2');
  await page.click('#play-book');
  assert.equal(await page.locator('#play-book').getAttribute('aria-label'),'Play flipbook');
  await page.click('#layout-view');
  await page.click('label:has([name=slots][value="4"])');
  assert.equal(await text('#total'),'2');
  await thumbnails().first().press('Alt+End');
  assert.match(await first(),/Frame 001/);
  await page.click('#flip-view');
  assert.equal(await text('#frame-counter'),'Frame 5 of 5');
  assert.match(await page.locator('#stack .top img').getAttribute('alt'),/Frame 001/);
  assert.equal(await page.locator('#stack .top').getAttribute('data-position'),'5');
  await pdf(210,297,[4,1],true);
  await page.click('#grading summary');
  await page.fill('#grade-brightness','12');
  for (const selector of ['#stack .top img','#sheets img']) {
    assert.match(await page.locator(selector).first().evaluate(el=>getComputedStyle(el).filter),/print-grade.*contrast/);
  }
  const gradedBook = await pdf(210,297,[4,1],true);
  await page.click('label:has(#simulate-paper)');
  assert.doesNotMatch(await page.locator('#stack .top img').evaluate(el=>getComputedStyle(el).filter),/contrast/);
  assert.deepEqual(await pdf(210,297,[4,1],true),gradedBook);
  await page.click('label:has(#binding)');
  await page.click('label:has([value=landscape])');
  await pdf(297,210,[4,1]);
  await page.click('#photo-mode');
  assert.equal(await text('#count'),'8');
  assert.ok(await page.isChecked('#simulate-paper'));
  assert.equal(await text('#grade-status'),'Neutral');
  assert.equal(await page.inputValue('#paper'),'Letter');
  assert.equal(await page.inputValue('#page-number'),'2');
  await pdf(215.9,279.4,[6,2]);
  await page.click('#book-mode');
  assert.equal(await text('#count'),'5');
  assert.ok(!await page.isChecked('#simulate-paper'));
  assert.equal(await page.inputValue('#grade-brightness'),'12');
  assert.equal(await page.inputValue('#paper'),'A4');
  assert.ok(await page.isChecked('[value=landscape]'));
  await thumbnails().first().press('Delete');
  assert.equal(await text('#count'),'4');
  await page.click('#reset');
  assert.ok(await page.isChecked('[name=slots][value="10"]'));
  assert.ok(await page.isChecked('#simulate-paper'));
  assert.equal(await text('#grade-status'),'Neutral');
  await page.click('#clear');
  await page.click('#confirm-clear');
  assert.ok(await page.isVisible('#book-empty'));
  assert.ok(await page.isDisabled('#print'));
});
test('bad videos, invalid trim, editing, and cancellation keep the previous book intact',async () => {
  await page.click('#book-mode');
  for (const [name,payload] of [['invalid.mp4',''],['wrong.mov','text'],['broken.mp4','0000ftypbad-video']]) {
    await chooseVideo({name,mimeType:'video/mp4',buffer:Buffer.from(payload)});
    assert.ok(await page.isVisible('#clip-error'));
    assert.ok(await page.isDisabled('#extract'));
    await page.click('#cancel-clip');
    assert.ok(await page.isDisabled('#print'));
  }
  await chooseVideo(movie());
  await enter('#clip-start',5);
  assert.ok(await page.isDisabled('#extract'));
  await enter('#clip-start',0);
  await enter('#clip-end',200);
  assert.ok(await page.isDisabled('#extract'));
  await enter('#clip-end',3);
  for (const amount of [0,121,2.5]) {
    await enter('#frame-count',amount);
    assert.ok(await page.isDisabled('#extract'));
  }
  await enter('#frame-count',3);
  await createBook();
  const old = await page.locator('#sheets img').first().getAttribute('src');
  await page.click('#edit-clip');
  await page.locator('#clip-fields').waitFor();
  assert.equal(await page.inputValue('#clip-end'),'3');
  assert.equal(await page.inputValue('#frame-count'),'3');
  await enter('#frame-count',120);
  await page.click('#extract');
  await page.waitForFunction(()=>document.getElementById('progress').value>0);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  assert.equal(await text('#count'),'3');
  assert.equal(await page.locator('#sheets img').first().getAttribute('src'), old);
  await page.click('#edit-clip');
  await page.locator('#clip-fields').waitFor();
  await page.setInputFiles('#clip-picker',{name:'oops.mp4',mimeType:'video/mp4',buffer:Buffer.from('wrong')});
  await page.locator('#clip-error').waitFor();
  await page.click('#cancel-clip');
  assert.equal(await text('#count'),'3');
});
test('long MP4, mobile editing, accessible frame navigation, reduced motion and preview geometry',async () => {
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.click('#book-mode');
  await chooseVideo(movie(true));
  assert.equal(await page.inputValue('#clip-end'),'4');
  await enter('#clip-start',175);
  await enter('#clip-end',184);
  await enter('#frame-count',12);
  await page.setViewportSize({width:375,height:780});
  await createBook();
  assert.equal(await text('#count'),'12');
  await page.press('#viewport','ArrowRight');
  assert.equal(await text('#frame-counter'),'Frame 2 of 12');
  assert.equal(await page.locator('#stack .turn').count(),0);
  assert.equal(await page.evaluate(()=>document.getAnimations().length),0);
  const ratio = sel => page.locator(sel).first().evaluate(el=>el.offsetWidth/el.offsetHeight);
  const preview = await ratio('#stack .cell');
  await audit();
  await page.click('#layout-view');
  const card = await ratio('.current .cell');
  assert.ok(Math.abs(preview-card)<.025);
  await page.click('#flip-view');
  await page.press('#scrub','End');
  assert.equal(await text('#frame-counter'),'Frame 12 of 12');
  await pdf(210,297,[10,2],true);
  await page.click('nav [data-tab=photos]');
  await page.click('#edit-clip');
  await page.locator('#clip-fields').waitFor();
  assert.equal(await page.inputValue('#clip-start'),'175');
  await page.click('#set-start');
  await page.click('#cancel-clip');
  await page.click('nav [data-tab=preview]');
  await page.click('#frame-prev');
  assert.equal(await text('#frame-counter'),'Frame 11 of 12');
});

test('mixed cards keep their own centered frames without changing other slots in print and preview',async()=>{
  await add(files.slice(0,9));
  assert.equal(await page.locator('.app-bar .modes button').count(),2);
  assert.equal(await page.locator('#polaroid-mode').count(),0);
  await page.click('label:has([name=slots][value="4"])');
  await page.click('label:has(#guides)');
  assert.equal(await text('#total'),'3');
  const unchanged = () => page.locator('.current .cell').nth(1).boundingBox();
  const original = await unchanged();
  await page.click('#edit-filters');
  await page.locator('#polaroid').press('Space');
  assert.ok(await page.isChecked('#polaroid'));
  assert.match(await text('#card-size'), /92.5 × 112.5 mm/);
  await page.click('#filter-next');
  assert.ok(!await page.isChecked('#polaroid'));
  await page.click('label:has(#polaroid)');
  await page.click('label:has(#polaroid)');
  await page.click('#filter-next');
  await page.click('label:has(#polaroid)');
  await page.click('.filter-footer [data-close]');
  assert.deepEqual(await unchanged(),original);
  assert.deepEqual(await page.locator('.cell.framed img').evaluateAll(imgs=>imgs.map(img=>img.alt)),['local-0.png','local-2.png']);
  await enter('#gap-number',7);
  const verify = async width => {
    const dims = await page.evaluate(paper => {
      const sheet = document.querySelector('.sheet.current');
      const grid = sheet.querySelector('.sheet-grid');
      const cards = Array.from(grid.children, el=>el.getBoundingClientRect());
      const c = cards[0], img = grid.querySelector('img').getBoundingClientRect();
      const px = sheet.getBoundingClientRect().width/paper;
      const slot = cards[1];
      return [c.width/c.height,img.width/img.height,(c.bottom-img.bottom)/(img.top-c.top),
        (img.left-c.left)/(img.top-c.top),(c.y+c.height/2-slot.y-slot.height/2)/px,
        (slot.x - slot.width/2 - c.x - c.width/2)/px, (cards[3].y-slot.bottom)/px];
    },width);
    const expected = [88/107,1,24/5,1,0,7,7];
    dims.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<.035,JSON.stringify(dims)));
  };
  await verify(210);
  await page.click('label:has([value=landscape])');
  await page.click('label:has([value=cover])');
  await verify(297);
  await page.emulateMedia({media:'print'});
  await verify(297);
  assert.equal(await page.locator('.cell').first().evaluate(el=>getComputedStyle(el).boxShadow),'none');
  await page.emulateMedia({media:null});
  await pdf(297,210,[4,4,1]);
  await page.click('#reset');
  assert.equal(await text('#total'),'2');
  assert.equal(await page.locator('.cell.framed').count(),2);
  await thumbnails().first().press('Alt+End');
  assert.equal(await page.locator('.current .framed img').getAttribute('alt'),'local-0.png');
  await page.click('#edit-filters');
  assert.ok(await page.isChecked('#polaroid'));
  await page.click('label:has(#polaroid)');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.cell.framed img').getAttribute('alt'),'local-2.png');
  await pdf(210,297,[6,3]);
});

test('mixed PDF artwork uses the original image pixels and separate physical window sizes',async()=>{
  await add([files[2],files[5]]);
  await page.click('label:has([name=slots][value="4"])');
  await page.click('#edit-filters');
  await page.click('label:has(#polaroid)');
  await page.keyboard.press('Escape');
  const [commands] = await pdf(210,297,[2]);
  // Chromium's outer transform converts each image placement to PDF points.
  const scale = parseFloat(commands) * 25.4/72;
  const draws = [...commands.matchAll(/^([\d.]+) 0 0 -([\d.]+) [\d.]+ [\d.]+ cm/gm)].slice(-2);
  assert.equal(draws.length,2);
  for (const [i,width] of [92.5*78/88,92.5].entries()) {
    for (const d of [1,2]) assert.ok(Math.abs(+draws[i][d]*scale - width)<.4,commands);
  }
  const doc = await PDFDocument.load(await page.pdf({preferCSSPageSize:true}));
  const images = doc.getPage(0).node.Resources().lookup(PDFName.of('XObject'));
  for (const [,obj] of images.entries()) {
    const dict = doc.context.lookup(obj).dict;
    for (const key of ['Width','Height']) assert.equal(dict.lookup(PDFName.of(key)).asNumber(),150);
  }
});

// Synthetic PNGs have a solid blue stripe through the middle. Read the
// actual PDF image streams, including the ones rasterized by Chromium.
async function pdfCenters() {
  const doc = await PDFDocument.load(await page.pdf({preferCSSPageSize:true,printBackground:false}));
  const p = doc.getPage(0);
  const commands = Buffer.from(decodePDFRawStream(p.node.Contents()).decode()).toString('latin1');
  const objects = p.node.Resources().lookup(PDFName.of('XObject'));
  return [...commands.matchAll(/\/(X\d+) Do/g)].map(([,name]) => {
    const img = objects.lookup(PDFName.of(name));
    const w = img.dict.lookup(PDFName.of('Width')).asNumber();
    const h = img.dict.lookup(PDFName.of('Height')).asNumber();
    const pixels = decodePDFRawStream(img).decode();
    const i = (Math.floor(h/2)*w+Math.floor(w/2))*3;
    return Array.from(pixels.slice(i,i+3));
  });
}
test('photo filters are independent, printable, reorderable, and resettable', async()=>{
  await add(files.slice(0,3));
  await page.click('label:has(#simulate-paper)');
  await thumbnails().first().press('f');
  await page.click('label:has(#polaroid)');
  await page.click('label:has([value=mono])');
  assert.equal(await page.inputValue('#strength'),'100');
  await page.click('#filter-next');
  assert.ok(await page.isChecked('[value=original]'));
  await page.click('label:has([value=mono])');
  await page.fill('#strength','40');
  assert.equal(await text('#strength-value'),'40%');
  await page.click('#filter-prev');
  assert.equal(await page.inputValue('#strength'),'100');
  await page.click('.filter-footer [data-close]');
  const effects = () => page.locator('#sheets .cell img').evaluateAll(imgs => imgs.map(img=>getComputedStyle(img).filter));
  assert.deepEqual(await effects(),['grayscale(1)','grayscale(0.4)','none']);
  for (const framed of [true,false,true]) {
    if (await page.locator('.cell.framed').count() !== +framed) {
      await page.click('#edit-filters');
      await page.click('label:has(#polaroid)');
      await page.keyboard.press('Escape');
    }
    const [mono,partial,original] = await pdfCenters();
    const chroma = rgb => Math.max(...rgb)-Math.min(...rgb);
    assert.ok(chroma(mono)<=1, JSON.stringify(mono));
    assert.ok(Math.abs(chroma(partial)-.6*chroma(original))<3, JSON.stringify(partial));
    assert.deepEqual(original,[34,85,153]);
  }
  await thumbnails().first().press('Alt+End');
  await page.click('#book-mode');
  assert.ok(!(await page.isVisible('#edit-filters')));
  await page.click('#photo-mode');
  assert.deepEqual(await effects(),['grayscale(0.4)','none','grayscale(1)']);
  await page.click('#edit-filters');
  await page.click('#reset-filter');
  assert.ok(await page.isChecked('#polaroid'));
  await page.keyboard.press('Escape');
  assert.deepEqual(await effects(),['grayscale(0.4)','none','none']);
  await page.click('#reset');
  await page.click('label:has(#simulate-paper)');
  assert.equal((await effects())[0],'grayscale(0.4)');
  await pdf(210,297,[3]);
});
test('filter navigation and presets work on a narrow phone and keep the original source', async()=>{
  await page.setViewportSize({width:320,height:710});
  await page.click('nav [data-tab=photos]');
  await page.click('#edit-filters');
  await page.click('label:has(#polaroid)');
  const url = await page.getAttribute('#filter-preview','src');
  for(const key of ['warm','cool','vivid','mono','sepia','fade','rose']) {
    await page.click('label:has([value='+key+'])');
    await page.fill('#strength','65');
    const [proof,thumb,sheet] = await page.evaluate(()=>['#filter-preview','.thumb img','.cell img'].map(s=>getComputedStyle(document.querySelector(s)).filter));
    assert.ok(proof && proof !== 'none');
    assert.equal(proof,thumb);
    assert.ok(sheet.startsWith(proof+' '),sheet);
    assert.equal(await page.getAttribute('#filter-preview','src'),url);
  }
  await audit();
  assert.ok(await page.locator('#filter-dialog').evaluate(el=>el.scrollWidth===el.clientWidth));
  await page.click('label:has([value=original])');
  assert.ok(await page.isDisabled('#strength'));
  assert.ok(await page.isChecked('#polaroid'));
  await page.click('.filter-footer [data-close]');
  await page.click('nav [data-tab=preview]');
  assert.ok(await page.isVisible('.current'));
  assert.equal(await page.evaluate(()=>document.body.scrollWidth),320);
});
test('all extra flipbook layouts preserve frame order, cut lines and binding numbers', async()=>{
  await page.click('#book-mode');
  await chooseVideo(movie());
  await enter('#frame-count',25);
  await createBook();
  await page.press('#viewport','End');
  const order = () => page.locator('#sheets img').evaluateAll(imgs=>imgs.map(img=>img.alt));
  const frames = await order();
  for(const n of [3,8,15,16,18,20,24]) {
    await page.click('label:has([name=slots][value="'+n+'"])');
    const pages = Math.ceil(25/n);
    assert.equal(await text('#total'),String(pages));
    assert.equal(await page.inputValue('#page-number'),String(pages));
    assert.equal(await text('#frame-counter'),'Frame 25 of 25');
    assert.deepEqual(await order(),frames);
    await page.emulateMedia({media:'print'});
    const cards = await page.locator('#sheets .cell').evaluateAll(cells=>cells.map((c,i)=>{
      const img = c.querySelector('img');
      const guide = getComputedStyle(c,'::after');
      const label = getComputedStyle(c,'::before');
      return guide.borderTopStyle==='dashed' && label.content==='"'+(i+1)+'"' &&
        img.offsetWidth>0 && img.offsetWidth<c.offsetWidth && c.offsetHeight>0;
    }));
    assert.ok(cards.length===25 && cards.every(Boolean));
    await page.emulateMedia({media:null});
    await pdf(210,297,Array.from({length:pages},(_,i)=>Math.min(n,25-i*n)),true);
  }
  await page.click('#layout-view');
  await page.selectOption('#paper','4 × 6 in');
  await page.click('label:has([value=landscape])');
  await enter('#margin-number',30);
  await enter('#gap-number',20);
  await enter('#page-number',1);
  assert.ok(await page.locator('.sheet.current .cell').evaluateAll(cards=>cards.length === 24 && cards.every(c=>c.offsetWidth>0 && c.offsetHeight>0)));
  await pdf(152.4,101.6,[24,1],true);
});

// Compare pixels Chromium actually painted with the image streams it printed.
// All fixtures and screen captures stay in this offline test process.
async function screenColors() {
  const png = (await page.screenshot({animations:'disabled'})).toString('base64');
  return page.evaluate(async data => {
    const shot = new Image();
    shot.src = 'data:image/png;base64,'+data;
    await shot.decode();
    const c = document.createElement('canvas');
    c.width = shot.width;
    c.height = shot.height;
    const ctx = c.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(shot,0,0);
    const pixel = (x,y) => Array.from(ctx.getImageData(x,y,1,1).data.slice(0,3));
    const cells = [...document.querySelectorAll('.current .cell')];
    const colors = cells.map(cell => {
      const r = cell.querySelector('img').getBoundingClientRect();
      return pixel(r.x+r.width/2,r.y+r.height/2);
    });
    const card = cells[0].getBoundingClientRect();
    return {colors,border:pixel(card.x+card.width/2,card.bottom-card.height*.1)};
  },png);
}
function closeRGB(actual,expected) {
  assert.ok(expected.every((v,i) => Math.abs(v-actual[i])<=3),JSON.stringify({actual,expected}));
}

test('paper simulation changes painted pixels only, preserving frames, filters, print grades and PDF pixels',async()=>{
  await add([files[2],files[5]]);
  await page.click('#edit-filters');
  await page.click('label:has(#polaroid)');
  await page.click('label:has([value=mono])');
  await page.keyboard.press('Escape');
  const toggle = () => page.press('#simulate-paper','Space');
  const choose = paper => page.click('.media-options label:has([value='+paper+'])');
  const chroma = rgb => Math.max(...rgb)-Math.min(...rgb);
  const printed = await pdfCenters();
  assert.deepEqual(printed[1],[34,85,153]);
  const hvs = await screenColors();
  assert.deepEqual(hvs.border,[255,255,255]);
  assert.ok(chroma(hvs.colors[0])<=1);
  assert.ok(chroma(hvs.colors[1]) < chroma(printed[1])-15);
  await choose('photo');
  const photo = await screenColors();
  assert.deepEqual(photo.border,[255,255,255]);
  assert.ok(chroma(photo.colors[1]) > chroma(printed[1])+5);
  assert.deepEqual(await pdfCenters(),printed);
  await toggle();
  for (const paper of ['photo','hvs']) {
    await choose(paper);
    const raw = await screenColors();
    raw.colors.forEach((color,i)=>closeRGB(color,printed[i]));
    assert.deepEqual(await pdfCenters(),printed);
  }

  await page.click('#grading summary');
  await page.fill('#grade-brightness','15');
  const graded = await pdfCenters();
  assert.notDeepEqual(graded,printed);
  await toggle();
  assert.match(await text('#preview-medium'),/HVS.*Approximate preview/);
  const simulated = await screenColors();
  assert.notDeepEqual(simulated.colors,hvs.colors);
  assert.ok(chroma(simulated.colors[1]) < chroma(graded[1])-15);
  assert.deepEqual(await pdfCenters(),graded);
  await page.emulateMedia({media:'print'});
  assert.ok(!await page.isVisible('#paper-caption'));
  const filter = await page.locator('.cell.framed img').evaluate(el=>getComputedStyle(el).filter);
  assert.match(filter,/grayscale.*print-grade/);
  assert.doesNotMatch(filter,/saturate|contrast|brightness/);
  // Release emulation so subsequent PDF exports use the browser's print media.
  await page.emulateMedia({media:null});
  assert.deepEqual(await screenColors(),simulated);
  await choose('photo');
  assert.deepEqual(await screenColors(),photo);
  assert.deepEqual(await pdfCenters(),printed);
  await choose('hvs');
  assert.equal(await page.inputValue('#grade-brightness'),'15');
  assert.deepEqual(await screenColors(),simulated);
});

test('with simulation off both media have independent grades, match PDF pixels, and reset without losing edits',async()=>{
  await add([files[2],files[5]]);
  await page.click('label:has(#simulate-paper)');
  await page.click('#edit-filters');
  await page.click('label:has(#polaroid)');
  await page.click('label:has([value=mono])');
  await page.keyboard.press('Escape');
  const urls = () => page.locator('#sheets img').evaluateAll(imgs=>imgs.map(img=>img.src));
  const sources = await urls();
  const initial = await pdfCenters();
  assert.deepEqual(initial[1],[34,85,153]);
  assert.equal(initial[0][0],initial[0][2]);
  await page.click('#grading summary');
  const controls = ['brightness','contrast','saturation','red','green','blue'];
  const values = () => page.locator('[data-grade]').evaluateAll(inputs=>inputs.map(el=>+el.value));
  const neutral = [0,0,0,0,0,0];
  assert.deepEqual(await values(),neutral);
  assert.ok(await page.isDisabled('#reset-grade'));
  async function checkGrade(adjustments) {
    for (const [i,key] of controls.entries()) await page.fill('#grade-'+key,String(adjustments[i]));
    assert.equal(await text('#grade-status'),'Adjusted');
    assert.deepEqual(await values(),adjustments);
    const {colors,border} = await screenColors();
    assert.deepEqual(border,[255,255,255]);
    const printed = await pdfCenters();
    const [b,c,s,...balance] = adjustments;
    for (const [i,rgb] of initial.entries()) {
      const gray = rgb[0]*.2126 + rgb[1]*.7152 + rgb[2]*.0722;
      const expected = rgb.map((n,k)=>{
        const sat = gray + (n-gray)*(1+s/100);
        const contrasted = 127.5 + (sat-127.5)*(1+c/100);
        return Math.min(255, Math.max(0, contrasted*(1+b/100)*(1+balance[k]/100)));
      });
      closeRGB(colors[i], expected);
      closeRGB(printed[i], expected);
      closeRGB(printed[i], colors[i]);
    }
    return printed;
  }
  const plain = [12,-20,35,18,-12,10];
  const firstGrade = await checkGrade(plain);
  await page.click('.media-options label:has([value=photo])');
  assert.deepEqual(await values(),neutral);
  assert.deepEqual(await pdfCenters(),initial);
  await checkGrade([-9,15,-50,-10,18,-15]);
  await page.click('#edit-filters');
  assert.ok(await page.isChecked('#polaroid'));
  assert.ok(await page.isChecked('[value=mono]'));
  assert.match(await page.locator('#filter-preview').evaluate(el=>getComputedStyle(el).filter),/grayscale.*print-grade/);
  await page.keyboard.press('Escape');
  await page.click('#reset-grade');
  assert.deepEqual(await values(),neutral);
  assert.deepEqual(await pdfCenters(),initial);
  await page.click('.media-options label:has([value=hvs])');
  assert.deepEqual(await values(),plain);
  assert.deepEqual(await pdfCenters(),firstGrade);
  await page.click('#reset-grade');
  assert.deepEqual(await pdfCenters(),initial);
  assert.deepEqual(await urls(),sources);
  assert.equal(await page.locator('.cell.framed').count(),1);
});

test('keyboard print color, test guide and neutral reset on a narrow screen',async()=>{
  await page.setViewportSize({width:320,height:710});
  await page.click('nav [data-tab=settings]');
  await page.press('#grading summary','Enter');
  await page.press('#grade-saturation','ArrowRight');
  assert.equal(await text('#value-saturation'),'+1%');
  await page.press('#grade-green','Home');
  assert.equal(await text('#value-green'),'-30%');
  await audit();
  await page.click('#test-guide');
  assert.match(await text('#guide-dialog'),/ICC profile/);
  assert.match(await text('#guide-dialog'),/applying it twice/);
  await audit();
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#test-guide').evaluate(el=>el===document.activeElement));
  assert.ok(await page.locator('#grading').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.click('#reset');
  assert.equal(await text('#grade-status'),'Neutral');
  assert.equal(await page.inputValue('#grade-green'),'0');
  assert.equal(await page.evaluate(()=>document.body.scrollWidth),320);
});

