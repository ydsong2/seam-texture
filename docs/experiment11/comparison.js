'use strict';
const imageRoot = 'https://raw.githubusercontent.com/ydsong2/seam-texture/d099276734fd6122490d4af6bccfc045ae6ffd74/media/experiment11/';
const method = document.getElementById('method');
const step = document.getElementById('step');
const counter = document.getElementById('step-label');
const board = document.getElementById('islands');
const visualization = document.getElementById('visualization');
const blender = document.getElementById('blender');
const warning = document.getElementById('error');
const {runs, bounds, zero, steps} = comparison;
const query = new URLSearchParams(location.search);
if (Object.hasOwn(runs, query.get('run'))) method.value = query.get('run');
if (query.has('step') && Number.isInteger(+query.get('step'))) step.value = query.get('step');

function number(value, digits) {
  const [integer, fraction] = value.toFixed(digits).split('.');
  return integer + '.' + fraction.match(/.{1,3}/g).join('\u202f');
}
function reduction(value, initial) {
  const percent = 100 * (1 - value / initial);
  return (Math.abs(percent) < 0.05 ? 0 : percent).toFixed(1) + '%';
}
function display(column, image, src, result) {
  const cell = document.getElementById(column);
  const link = cell.querySelector('a');
  image.alt = link.firstElementChild.alt;
  if (link.firstElementChild !== image) link.replaceChildren(image);
  link.href = src;
  const score = (name, value, initial, digits) =>
    '<div>' + name + ': <b>' + number(value,digits) + '</b>' +
    '<div class="reduction">reduction from Step 0: <b>' + reduction(value,initial) + '</b></div></div>';
  cell.querySelector('.metrics').innerHTML =
    score('RGB MSE', result.m, zero.m, 8) + score('LPIPS', result.l, zero.l, 6) +
    '<div>texel budget: <span class="allocation"><b>' + (100 * result.f).toFixed(2) + '%</b> used</span></div>';
}

// The corner of an affine rectangle can reach beyond the painted triangles.
// Reserve its full extent, even when the overlay is off. Keep the original
// island ordering and the same magnification for all 606 frames.
const boardScale = 4;
function layout() {
  const order = Array.from(bounds.keys()).sort((i,j) =>
    bounds[j][1] - bounds[i][1] || bounds[j][0] - bounds[i][0]);
  let best = {cost:Infinity};
  for (let width=860; width<=1510; width+=4) {
    const cells=[];
    let x=0, y=0, height=0;
    for (const i of order) {
      const [w,h] = bounds[i].map((v,axis) => Math.max(v,overlayLayout.extent[i][axis]) + 10);
      if (x+w > width) { x=0; y+=height; height=0; }
      cells[i] = [x,y,w,h];
      x+=w;
      height=Math.max(height,h);
    }
    const total = y + height;
    const cost = width * total * (1 + .32 * Math.abs(width / total - 1.8));
    if (cost < best.cost) best = {cost,cells,width,total};
  }
  board.width = best.width * boardScale;
  board.height = best.total * boardScale;
  return best.cells;
}
const positions = layout();
window.islandOverlays = Object.create(null);
const loadedOverlays = new Map();
function loadOverlay(key) {
  if (!loadedOverlays.has(key)) {
    const file = document.createElement('script');
    file.src = 'runs/'+key+'/overlay.js';
    loadedOverlays.set(key,new Promise((resolve,reject) => {
      file.onload = () => resolve(window.islandOverlays[key]);
      file.onerror = () => {
        loadedOverlays.delete(key);
        reject(new Error('Could not load the visualization for '+key));
      };
      document.head.appendChild(file);
    }));
  }
  return loadedOverlays.get(key);
}

// Each overlay uses the exact same local origin as its texture sprite.
// Affine frames contain four (x,y) corners per island. Strips contain the
// variable-length x edges for all islands followed by all the y edges.
function overlayFrame(encoded,affine) {
  const bytes = atob(encoded);
  const xy = new Float32Array(bytes.length/2);
  for (let j=0;j<xy.length;j++) {
    const raw=bytes.charCodeAt(2*j) | (bytes.charCodeAt(2*j+1)<<8);
    xy[j]=raw/overlayLayout.units-overlayLayout.offset;
  }
  if (affine) return i=>xy.subarray(8*i,8*i+8);
  let at=0;
  const axes=[0,1].map(a=>overlayLayout.span.map(s=>{
    const first=at;
    at+=s[a]+1;
    return xy.subarray(first,at);
  }));
  return i=>[axes[0][i],axes[1][i]];
}
const cyan = '#00ffff';
function drawAffine(ctx,corners) {
  ctx.beginPath();
  ctx.moveTo(corners[0],corners[1]);
  for(let i=2;i<8;i+=2) ctx.lineTo(corners[i],corners[i+1]);
  ctx.closePath();
  ctx.lineJoin='round';
  ctx.strokeStyle='rgba(0,48,61,.78)';
  ctx.lineWidth=2.1;
  ctx.stroke();
  ctx.strokeStyle=cyan;
  ctx.lineWidth=1.2;
  ctx.stroke();
  ctx.fillStyle=cyan;
  ctx.strokeStyle='#003943';
  ctx.lineWidth=.85;
  for(let i=0;i<8;i+=2) {
    ctx.beginPath();
    ctx.arc(corners[i],corners[i+1],2.15,0,2*Math.PI);
    ctx.fill();
    ctx.stroke();
  }
}
function drawStrips(ctx,[x,y]) {
  ctx.beginPath();
  for (const u of x) {ctx.moveTo(u,y[0]);ctx.lineTo(u,y[y.length-1]);}
  for (const v of y) {ctx.moveTo(x[0],v);ctx.lineTo(x[x.length-1],v);}
  ctx.strokeStyle=cyan;
  ctx.globalAlpha=.8;
  ctx.lineWidth=.22;
  ctx.stroke();
}
function drawIslands(sheet, boxes, overlay, affine) {
  const ctx = board.getContext('2d');
  ctx.setTransform(boardScale,0,0,boardScale,0,0);
  ctx.clearRect(0,0,board.width/boardScale,board.height/boardScale);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#ecf0f3';
  const geometry=overlay && overlayFrame(overlay,affine);
  positions.forEach(([x,y,w,h],i) => {
    const [u,v,sw,sh] = boxes[i];
    const left=x+(w-sw)/2, top=y+(h-sh)/2;
    ctx.fillRect(x+1,y+1,w-2,h-2);
    ctx.drawImage(sheet,u,v,sw,sh,left,top,sw,sh);
    if (geometry) {
      ctx.save();
      ctx.translate(left,top);
      if (affine) drawAffine(ctx,geometry(i));
      else drawStrips(ctx,geometry(i));
      ctx.restore();
    }
  });
  board.dataset.overlay=geometry?(affine?'affine':'strips'):'off';
}

const cache = new Map();
function loadImage(src) {
  const previous = cache.get(src);
  if (previous) {
    cache.delete(src);
    cache.set(src,previous);
    return previous;
  }
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  const ready = img.decode().then(() => img).catch(() => {
    cache.delete(src);
    throw new Error('Could not load ' + src);
  });
  cache.set(src,ready);
  if (cache.size>14) cache.delete(cache.keys().next().value);
  return ready;
}

// Commit the bake, its scores and the corresponding islands together. Keep
// only the most recent slider position while decoding large local PNGs.
let completedPack, completedFrame, pending=false, busy=false;
async function update() {
  if (busy) return;
  busy=true;
  try {
    while (pending) {
      pending=false;
      const key=method.value, n=+step.value, run=runs[key], enabled=visualization.checked;
      const backend=blender.checked?'any':'ps';
      const frame=run.frames[n], packed=run.pack[backend];
      const frameID=key+'_'+n+'_'+enabled;
      const needFrame=completedFrame!==frameID;
      const base=imageRoot+(n===0?'shared/00':'runs/'+key+'/'+String(n).padStart(2,'0'));
      const finalSrc=imageRoot+packed.path+'front.png';
      try {
        const [front,sheet,final,overlay]=await Promise.all([
          needFrame?loadImage(base+'.png'):null,needFrame?loadImage(base+'_islands.png'):null,
          completedPack===finalSrc?null:loadImage(finalSrc),
          needFrame && enabled?loadOverlay(key):null
        ]);
        if (key!==method.value || n!==+step.value || enabled!==visualization.checked || packed!==run.pack[blender.checked?'any':'ps']) continue;
        if (final) {
          display('repacked',final,finalSrc,packed);
          final.alt='Samurai with the step 100 texture repacked by '+(blender.checked?'Blender':'PackingSolver');
          document.getElementById('packed-atlas').href=imageRoot+packed.path+'atlas.png';
          completedPack=finalSrc;
        }
        if (needFrame) {
          display('baked',front,base+'.png',frame);
          drawIslands(sheet,frame.b,enabled?overlay[n]:null,run.k==='affine');
          document.querySelector('.duration').textContent=Math.round(run.time)+' sec';
          completedFrame=frameID;
        }
        warning.hidden=true;
        document.body.dataset.frame=key+'_'+n;
      } catch (error) {
        if (!pending) {
          warning.textContent=error.message;
          warning.hidden=false;
        }
      }
    }
  } finally { busy=false; }
}
function requestUpdate() {
  counter.textContent=step.value+' / '+steps;
  if (pending) return;
  pending=true;
  if (!busy) requestAnimationFrame(update);
}
method.addEventListener('change',requestUpdate);
visualization.addEventListener('change',requestUpdate);
blender.addEventListener('change',requestUpdate);
step.addEventListener('input',requestUpdate);
document.addEventListener('keydown',event=>{
  if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  if (event.key!=='ArrowLeft' && event.key!=='ArrowRight') return;
  event.preventDefault();
  step.value=event.key==='ArrowLeft'?step.min:step.max;
  requestUpdate();
},{capture:true});

requestUpdate();
