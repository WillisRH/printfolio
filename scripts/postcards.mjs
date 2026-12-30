// Draw the bundled sample prints locally. Only needed to regenerate the JPEGs.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const sharp = createRequire(resolve(process.env.TOOL_ROOT || '.', 'package.json'))('sharp');
await mkdir('public/samples', {recursive: true});
let seed = 317;
const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const r = (a,b) => a+(b-a)*rand();
const pick = list => list[Math.floor(rand()*list.length)];
const rep = (n, fn) => Array.from({length:n}, (_,i) => fn(i)).join('');
const rect = (x,y,w,h,c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
const bg = c => rect(0,0,925,890,c);
const path = (d,c) => `<path d="${d}" fill="${c}"/>`;
const line = (d,c,w=2) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
const oval = (x,y,w,h,c) => `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${c}"/>`;
const dot = (x,y,s,c) => oval(x,y,s,s,c);
const group = (x,y,s,a,content) => `<g transform="translate(${x},${y}) rotate(${a}) scale(${s})">${content}</g>`;
const alpha = (o,content) => `<g opacity="${o}">${content}</g>`;
const grad = (a,b,id='g') => `<defs><linearGradient id="${id}" x2="0%" y2="100%"><stop stop-color="${a}"/><stop offset="100%" stop-color="${b}"/></linearGradient></defs>`;
async function print(name, drawing) {
  const src = Buffer.from(`<svg width="1480" height="1424" viewBox="0 0 925 890" xmlns="http://www.w3.org/2000/svg">${drawing}</svg>`);
  const {data,info} = await sharp(src).removeAlpha().raw().toBuffer({resolveWithObject:true});
  for (let i=0; i<data.length; i+=3) {
    const noise=(rand()+rand()+rand()-1.5)*29;
    for (let j=i; j<i+3; j++) data[j]=Math.min(255,Math.max(0,Math.round(data[j]+noise)));
  }
  await sharp(data, {raw:info}).jpeg({quality:84,mozjpeg:true}).toFile(`public/samples/${name}.jpg`);
}
const cream='#fff5db', navy='#113750', fern='#123e34';
function sky(a,b) {return grad(a,b)+bg('url(#g)')}
function cloud(x,y,s,c=cream) {
  return group(x,y,s,0,path('M0 0 Q 40 -16 92 -12 Q106 -28 139 -22 Q172 -68 230 -33 Q251 -43 277 -16 Q340 -15 381 0Z',c));
}
function water(y,a,b,n=360) {
  return grad(a,b,'sea')+rect(0,y,925,890-y,'url(#sea)')+
    rep(n,()=>alpha(r(.15,.85),oval(r(0,930),r(y,900),r(2,38),r(.3,2.5),pick([a,b,cream]))));
}
function boat(x,y,s) {
  return group(x,y,s,0,path('M-52 0 L48 -5 32 6 -38 8 Z',navy)+path('M-38 -8 Q-8 -49 1 -118 L1 -9 Z M6 -94 L41 -12 7 -10Z','#fffcef')+
    alpha(.7,rep(16,i=>oval(r(-17,17),13+i*3,r(3,21),1.6,cream))));
}
function cypress(x,y,s,col=fern) {
  return group(x,y,s,r(-4,4),rect(-4,-70,8,70,col)+path('M0 -14Q-41 -18 -30 -102Q-21 -249 0 -279Q18 -265 29 -132Q47 -21 0 -14',col)+
  rep(80,()=>{const h=r(25,253);return dot((1-h/315)*r(-41,41),-h,r(4,10),col)}));
}
function villa(x,y,s,c,shade,cols,rows) {
  const w=cols*21+6, h=rows*29;
  return group(x,y,s,0,rect(0,-h,w,h,c)+path(`M0 -${h} l-33 -13 v${h} l33 13Z`,shade)+
  path(`M-3 -${h} l-35 -14 h${w} l41 14Z`,pick(['#d45932','#b4412c','#e7653c']))+
  rep(rows,i=>rep(cols,j=>rect(10+j*21,-h+8+i*29,8,14,pick([navy,'#215560',shade])))+
  rect(-21,-h+i*29,8,14,navy)));
}
function leaves(x,y,s,a,c,vein) {
  return group(x,y,s,a,path('M0 0 Q84 -112 236 -30 Q119 66 0 0Z',c)+line('M-4 1 Q110 -25 211 -29',vein,3));
}

await print('riviera',sky('#51b8d2','#f8e5bd')+cloud(240,160,.8)+cloud(693,100,1.6)+cloud(-130,87,.9)+
  path('M0 121L118 143 224 187 273 237 383 267 442 320 595 374 0 400Z','#458998')+
  path('M541 411L720 329 768 325 893 236 925 237V430Z','#61a4b0')+
  path('M615 422L719 393 748 362 797 350 845 304 925 280V430Z','#27788a')+
  water(416,'#187e9b','#3cd9c5')+
  path('M0 102L53 155 110 161 211 270 272 269 409 349 482 378 534 473 0 580Z','#13626a')+
  path('M0 220L129 304 277 403 470 436 514 498 454 540 371 570 252 670 150 734 0 795Z','#b9744c')+
  path('M0 438L157 466 241 532 358 539 276 628 222 722 0 851Z','#904d38')+
  rep(270,()=>{const x=r(-20,480);return dot(x,246+x*.49+r(-70,65),r(8,29),pick([fern,'#38744e','#587339']))})+
  rep(8,i=>cypress(60+i*50,290+26*i,r(.27,.7)))+
  rep(5,i=>rep(6-i,j=>villa(422-72*j-47*i,480-38*j+62*i,r(.73,1.3),
    pick(['#f58456','#fff7d7','#f5ad46','#ec6540','#ffcc83',cream]),pick(['#b45339','#c87850','#ce5433']),3,Math.floor(r(2,5)))))+
  rep(150,()=>{const x=r(0,395);return dot(x,789-x*.55+r(-18,20),r(7,20),pick([fern,'#4f7039','#758632']))})+
  villa(18,555,1.7,cream,'#c96849',4,3)+villa(90,652,1.5,'#ffba64','#c45b34',3,4)+
  boat(628,524,.61)+boat(804,709,1.13)+boat(484,721,.42)+
  rep(125,()=>leaves(r(-60,440),r(853,980),r(.24,.74),r(-168,-10),pick(['#174432','#10443a','#39723b']),fern))+
  rep(340,()=>{const x=r(-30,450);return dot(x,r(688+x*.44,958),r(5,23),pick(['#de2752','#ff6149','#b81244','#fa3666']))}));

function lemon(x,y,s,a) {
  return group(x,y,s,a,path('M-13 -174Q-10 -200 15 -194 L27 -174C187 -123 156 107 41 164Q-4 212 -28 169C-182 124 -180 -132 -13 -174Z','#ffb500')+
  path('M-13 -174Q-10 -200 15 -194L27 -174C139 -111 120 50 22 128 Q-75 184 -132 51 Q-173 -121 -13 -174Z','#ffda20')+
  path('M-91 -94Q-67 -134 -27 -136Q-67 -103 -91 -36Q-110 -39 -91 -94Z','#ffed64')+
  rep(172,()=>{const h=r(-1,1);return dot(r(-124,119)*Math.sqrt(1-h*h),h*161,r(1,3),pick(['#ffa704','#ffe868']))}));
}
function bloom(x,y,s) {
  return group(x,y,s,0,rep(5,i=>group(0,0,1,i*72,oval(0,-27,19,34,cream)))+dot(0,0,13,'#f8a722'));
}
await print('lemons',bg('#88bdd6')+
  line('M-30 -17Q164 200 467 229T864 543M470 230Q337 212 263 443M563 160Q619 249 587 397M500 255Q472 478 377 531M1000 936Q603 490 350 819','#334c2b',16)+
  rep(19,i=>{const [x,y,a]=[[150,127,178],[351,226,-142],[222,174,114],[251,413,195],[397,238,12],[581,309,-32],[624,172,-61],[683,260,-23],[790,413,31],[662,287,62],[473,355,120],[460,401,28],[466,683,159],[666,688,124],[890,836,-68],[227,871,203],[98,855,260],[338,35,-8],[846,709,-125]][i];return leaves(x,y,r(1,1.63),a,pick(['#0b5747','#163e34','#257751','#0b6147']),'#5b9b5c')})+
  lemon(155,452,.94,35)+lemon(689,368,1.06,-28)+
  leaves(503,237,1.47,-21,'#19654b','#6c9653')+leaves(660,288,1.49,87,'#204734','#5d9250')+
  lemon(415,602,1.14,16)+leaves(349,374,1.25,27,'#136046','#65a05d')+
  bloom(380,286,.95)+bloom(297,317,.55)+bloom(735,663,.8)+bloom(778,593,.62)+bloom(88,105,.51));
function pine(x,y,s,color=navy) {
  return group(x,y,s,0,rect(-4,-236,8,236,color)+rep(44,i=>{
    const w=i*1.6+r(1,16);return path(`M0 ${i*5-248} q${w*.65} 26 ${w} 32 l-${w} -6 l-${w} 4 Q-${w*.65} ${i*5-224} 0 ${i*5-248}`,color);
  }));
}
function shore(x,y,w,h,c) {
  return group(x,y,1,0,path(`M0 0V-${h}L${w} 0Z`,c)+rep(49,i=>pine(i*w/49,-h*(1-i/49)+12,r(.16,.42)*(1-i/62),c)));
}
await print('fuji',sky('#ed8875','#ffd19d')+dot(629,241,140,'#fa472b')+
  cloud(-10,179,.76,'#ffd2a5')+cloud(571,288,1.4,'#ffbc92')+cloud(114,301,1.19,'#ffd7aa')+
  path('M-20 563Q280 415 427 213L508 210Q672 447 970 541V617H0Z','#536090')+
  path('M-20 577Q260 435 427 213L476 215L420 321L450 305L334 476L414 425L382 502L630 576Z','#334c79')+
  path('M295 351Q359 304 427 210L459 205L472 211L510 209Q577 308 632 350L557 301L582 357L500 277L515 326L462 259L421 348L430 278L363 345L395 288Z','#ffddbd')+
  path('M0 378L112 406L249 513L408 538L540 525L607 501L717 487L810 407L925 368V640H0Z','#4c5077')+
  path('M0 433L129 470L207 536L429 572L671 554L790 483L925 438V648H0Z','#2a446b')+
  water(571,'#f9ad83','#6d6a8d',520)+
  rep(98,i=>oval(635+r(-1,1)*(18+i*.83),571+i*3,r(3,47),r(.5,3),pick(['#ffb478','#fff0b8','#ef875f'])))+
  shore(0,625,471,79,'#1d3859')+shore(925,698,-455,119,'#1d3859')+shore(0,780,369,123,'#122941')+
  rep(13,i=>pine(850+i*15,r(926,979),r(.6,2.35),'#0f273c'))+
  rep(30,i=>pine(i*17,968,(1-i/35)*r(.5,2.94),'#0f273c')));

function agave(x,y,s) {
  return group(x,y,s,0,rep(28,()=>group(0,0,r(.54,1.24),r(-78,78),
    path('M0 0 Q-40 -63 0 -194 Q40 -84 0 0',pick(['#112f31','#236553','#337657','#10443a']))+
    path('M0 0 Q-27 -71 0 -194Z','#719451')))+
    path('M-69 0L-52 112H52L69 0Z','#ac4229')+path('M-18 0L-9 112H52L69 0Z','#df622e')+rect(-75,-10,150,21,'#ef7a41'));
}
await print('arch',sky('#367dca','#9ee5ea')+dot(507,285,69,'#ffda7b')+cloud(177,357,.65)+cloud(516,406,.67)+
  path('M200 451L390 494L608 461L755 379V561H200Z','#438eaa')+water(487,'#026dae','#3abcd9',140)+
  boat(410,554,.53)+rect(0,614,925,276,'#ffb47a')+
  rect(159,590,301,51,'#ffe3ac')+rect(460,590,333,51,'#ffe3ac')+rect(161,586,609,10,'#fff5cb')+
  rep(4,i=>rect(157,642+i*32,609,32,'#cd5b42')+rect(159,642+i*32,604,10,'#ffd699'))+
  path('M-2 -2H927V890H682V362A187 213 0 0 0 308 362V772H-2Z','#b44538')+
  path('M-1 -1H926V890H699V343A241 262 0 0 0 217 343V890H-1Z','#fa906f')+
  path('M-1 402L360 0H-1ZM217 521L0 747V890H217Z','#e16855')+
  path('M925 275V890H699V503Z','#ffb889')+
  path('M0 890L429 773H704L566 890Z','#f9c28c')+
  path('M0 890V733L308 604V773L175 890Z','#a13d38')+
  path('M217 334Q223 82 461 82Q235 115 217 334','#ffc48e')+
  agave(604,547,.38)+agave(167,694,1.34)+agave(811,753,.79)+
  rep(24,i=>group(958,-42,1.54,-i*3,path('M0 0 Q-104 -7 -303 113Q-173 46 0 0',fern)))+
  rep(18,i=>leaves(r(-46,13),r(-100,45),r(.65,1.25),r(-10,130),pick(['#154736','#0e3b37','#326443']),'#326443')));

function parasol(x,y,s,angle) {
  return group(x,y,s,angle,oval(67,69,149,149,'#ad6a4d')+
    rep(16,i=>group(0,0,1,22.5*i,path('M0 0L-30 -151 Q0 -165 30 -151Z',i%2?'#fffae6':'#ed4d2d')+
      alpha(.12,path('M0 0L-30 -151Q-12 -159 -5 -156Z','#8c2523'))))+dot(0,0,10,cream)+dot(0,0,6,'#90361d'));
}
const surf='M-120 367Q29 296 181 375T461 488T720 541T1025 701V1012H-120Z';
await print('shore',sky('#008093','#60d6c8')+
  rep(1260,()=>alpha(.37,group(r(-20,950),r(0,640),r(.14,1.3),r(-4,37),oval(0,0,r(2,22),2,'#e4f6de'))))+
  alpha(.5,group(15,-99,1,0,path(surf,'#78dccc')))+
  alpha(.76,group(10,-51,1,0,path(surf,'#9ce2c9')))+
  group(8,-19,1,0,path(surf,'#f3f6db'))+
  path(surf,'#dba471')+group(-12,61,1,0,path(surf,'#ffdcaa'))+
  rep(1350,()=>{const x=r(-50,970);const y=322+x*.321+Math.sin(x*.013+3)*20+r(-1,1)*r(5,55);return dot(x,y,r(1,6),'#f5ffed')})+
  group(510,230,1,20,path('M0 -74Q-13 -18 -8 57Q0 66 10 57Q17 -34 0 -74Z',cream)+rect(-4,-14,9,25,'#eb663c')+dot(0,-14,6,navy)+line('M-20 -18L22 21',navy,3))+
  group(340,611,.95,17,rect(-15,-72,67,149,'#fbf1cd')+rect(-15,55,67,9,'#e7653a')+rect(-15,-60,67,9,'#e7653a'))+
  group(673,798,.85,24,rect(-18,-95,74,169,'#3d9baf')+rect(-18,43,74,10,cream))+
  parasol(127,549,.97,8)+parasol(484,757,1.02,13)+parasol(870,834,.8,-10));

await print('tuscany',sky('#fbb283','#ffebad')+dot(345,286,107,'#ffe7ab')+
  path('M0 413Q202 237 469 342T925 254V890H0Z','#cd8152')+
  path('M0 359Q168 434 356 375T925 360V890H0Z','#938447')+
  path('M0 498Q301 301 778 512L925 479V890H0Z','#c29a38')+
  path('M0 547Q254 504 498 436T925 401V890H0Z','#798538')+
  path('M0 573Q601 496 925 559V890H0Z','#375934')+
  rep(100,i=>dot(i*10,512+48*Math.cos(i/19),r(5,19),'#375934'))+
  cypress(536,480,.82)+cypress(594,488,.49)+cypress(849,445,.78)+
  villa(663,457,1.2,'#ffdd98','#c76532',5,2)+villa(767,449,1,cream,'#d48442',3,3)+
  cypress(635,486,.41)+cypress(815,474,.46)+
  path('M0 692Q369 432 925 440V890H0Z','#dfac32')+
  path('M0 512Q364 448 925 766V890H0Z','#f3c54a')+
  path('M0 636Q252 581 804 835L0 890Z','#d69226')+
  rep(9,i=>cypress(15+i*43,592+i*5,.97-i*.071,'#214533'))+
  path('M0 567Q242 544 800 883L0 890Z','#58703a')+
  path('M0 705Q304 697 602 890H0Z','#244b32')+
  path('M925 541Q663 594 374 774L175 890H925Z','#a6a039')+
  path('M925 621Q677 637 310 890H925Z','#456130')+
  rep(24,i=>line(`M${i*48} 902Q${622+i*12} 670 941 ${615+i*7}`,'#889235',6))+
  cypress(764,894,1.1)+cypress(858,923,1.63)+cypress(895,910,.8));

function flower(x,y,s,color) {
  return group(x,y,s,0,rep(6,i=>group(0,0,r(.9,1.26),i*60,
    path('M0 0Q-150 -128 -40 -159Q5 -187 46 -154Q141 -137 0 0Z',color)))+
    dot(0,0,32,navy)+rep(20,i=>group(0,0,1,i*18,dot(0,37,5,'#e7a725'))));
}
await print('poppies',bg('#f9c6b8')+rep(12,()=>leaves(r(0,925),r(390,930),r(1.16,2.1),r(-153,-6),'#2a6045','#789562'))+
  rep(5,i=>line(`M${i*165} 920Q${i*230} 663 ${133+i*176} ${i%2?523:196}`,fern,14))+
  flower(110,176,1.4,'#f34a2c')+flower(492,227,.78,cream)+flower(888,179,1.23,'#ea3327')+
  flower(608,587,1.38,'#f84d27')+flower(211,660,.96,cream)+flower(377,946,1,'#ee2b27'));
await print('alpine',sky('#628abe','#f7e8bf')+cloud(170,150,.83)+cloud(549,250,1.2)+
  path('M0 422L215 219L299 317L501 110L666 309L735 277L925 442V520H0Z','#7594ae')+
  path('M0 422L215 219L142 389L222 320L283 370L501 110L455 259L520 221L606 471Z','#364e7b')+
  path('M341 275L501 110L684 338L563 234L561 275L486 193L412 307L430 235Z',cream)+water(510,'#199aab','#6ac9b7')+
  shore(0,545,455,221,'#2e626e')+shore(925,591,-406,325,'#184866')+
  shore(0,623,329,194,navy)+boat(490,668,.83)+
  rep(17,i=>pine(i*70,r(951,1052),r(.35,2.3)*Math.abs(9-i)/7,'#102e44')));
