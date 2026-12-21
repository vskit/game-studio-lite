import { arc, flightTicks, landingTicks, last, peaks, rise, type State } from "./model.ts";
import { dot, landscape, random, sheet } from "./landscape.ts";
import { athlete, figure } from "./figure.ts";

type Brush = CanvasRenderingContext2D;
const bamboo = new Image();
bamboo.src = new URL("../assets/ink-slip.webp", import.meta.url).href;

export function loadArt() {
  return Promise.all([athlete.decode(), bamboo.decode(), document.fonts.load("42px Brush", "泰山")]);
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const serif = '"Songti SC", SimSun, serif';

function slip(index: number, h: number, ratio: number) {
  const p = peaks[index]!, w = p.width, c = sheet(w + 20, h + 20, ratio);
  const rand = random(583 + index);
  c.translate(10, 14);
  // 从整卷取出一片。上下两段保留原来的编绳和墨边，只拉伸中间的简面。
  c.save();
  if (index % 2) {
    c.translate(w, 0);
    c.scale(-1, 1);
  }
  c.drawImage(bamboo, 0, 0, 124, 86, -10, -12, w+20, 50);
  c.drawImage(bamboo, 0, 86, 124, 418, -10, 37, w+20, h-79);
  c.drawImage(bamboo, 0, 504, 124, 86, -10, h-43, w+20, 49);
  c.restore();
  c.globalCompositeOperation = "source-atop";
  const wash = c.createLinearGradient(0, 0, 0, h);
  wash.addColorStop(0, p.color+"a0");
  wash.addColorStop(.14, p.color+"36");
  wash.addColorStop(.49, "#fff4d993");
  wash.addColorStop(.74, p.color+"45");
  wash.addColorStop(1, p.color+"df");
  c.fillStyle = wash;
  c.fillRect(-10,-12,w+20,h+18);
  const size = Math.min(34, Math.max(18, (w - 16) * .72), 128 / p.name.length);
  const bottom = 38 + p.name.length * size;
  for(let layer=0;layer<3;layer++){
    const ridge = c.createLinearGradient(0, h-86, 0, h-32);
    ridge.addColorStop(0, p.color + ["46","72","bc"][layer]!);
    ridge.addColorStop(1, p.color+"00");
    c.fillStyle = ridge;
    let drift = 0;
    for(let j=0;j<w;j++){
      drift = drift*.88 + rand()*6-3;
      const y = bottom + 94 + layer*23 + drift + Math.sin(j/17+index+layer*3)*16 + Math.sin(j/7)*5;
      if (y<h-32) c.fillRect(j,y,1,h-32-y);
    }
  }
  c.globalCompositeOperation = "source-over";
  // 细笔补出承重的平顶，飞白仍由原稿提供。
  c.fillStyle = "#1d2321cb";
  c.beginPath();
  c.moveTo(-2, 0);
  c.quadraticCurveTo(w*.43, -2, w+1, -1);
  c.lineTo(w, 2);
  c.quadraticCurveTo(w*.66, 1, 0, 5);
  c.fill();
  for (const y of [23,h-26]) {
    c.fillStyle = "#292720ac";
    c.beginPath();
    c.moveTo(-3,y);
    c.quadraticCurveTo(w*.45,y+4,w+3,y-1);
    c.quadraticCurveTo(w*.56,y+6,-3,y+1);
    c.fill();
    for (const x of [1,w-1]) dot(c,x,y,5,1.8,(rand()-.5)*.75);
  }
  c.textAlign="center";
  c.textBaseline="middle";
  c.fillStyle="#152322";
  c.shadowColor="#fff9e6";
  c.shadowBlur=4;
  c.font=`${size}px Brush, KaiTi, serif`;
  [...p.name].forEach((ch,i)=>c.fillText(ch,w/2,36+size*(i+.5)));
  const placeSize = Math.max(9, Math.min(12, w / 6.4));
  c.font=`bold ${placeSize}px ${serif}`;
  const parts = p.place.split("·");
  parts.forEach((part, i) => c.fillText(part, w/2, bottom + 10 + i * (placeSize + 3), w - 8));
  c.font=`bold ${Math.max(11, Math.min(15, w / 4.6))}px Georgia, serif`;
  c.fillText(`${p.height} m`, w/2, bottom + 10 + parts.length * (placeSize + 3) + 8, w - 8);
  return c.canvas;
}

function stamp(c: Brush, x: number, y: number, length: number, amount: number, width: number) {
  c.save();
  c.translate(x,y);
  c.beginPath();
  c.rect(-18,-14,36,(length+14)*amount);
  c.clip();
  c.scale(Math.min(.52, width / 140),length/400);
  const rand = random(931);
  c.fillStyle="#dd3019";
  c.fill(new Path2D("M-9 0Q-18 -12 7 -6L15 16L8 91L3 213L-1 350L-7 395L-12 195L-8 104Z"));
  for(let i=0;i<57;i++){
    c.strokeStyle=i%3?"#d62813bd":"#ff50268f";
    c.lineWidth=rand()*2;
    const a=(rand()-.5)*25;
    c.beginPath();
    c.moveTo(a,-rand()*6);
    c.bezierCurveTo(a+4,68,a-10,241,a*.55-7,280+rand()*136);
    c.stroke();
  }
  c.fillStyle="#d93217";
  for(let i=0;i<25;i++) dot(c,(rand()-.5)*48,rand()**3*215,rand()*2,rand()*4);
  c.restore();
}

function birds(c: Brush, w: number, h: number, time: number) {
  c.fillStyle="#213639";
  for(let j=0;j<7;j++){
    const x = w*.395 + (j-3)*29 + 12*Math.sin(time*.16);
    const y = h*.208 + Math.abs(j-4)*10 + Math.sin(j*23)*14;
    c.save();
    c.translate(x,y);
    c.rotate(Math.sin(j*7)*.3);
    const a=.45+(j%3)*.19, wing=7+Math.sin(time*2+j)*5;
    c.scale(a,a);
    c.fill(new Path2D(`M-16 -${wing}Q-6 -${wing} 0 0Q5 -${wing} 17 -${wing}Q6 -4 0 4Q-5 -3 -16 -${wing}`));
    c.restore();
  }
}

export function createScene(canvas: HTMLCanvasElement) {
  const c=canvas.getContext("2d")!;
  let w=0,h=0,ratio=1;
  let sky: HTMLCanvasElement;
  const slips = new Map<number, HTMLCanvasElement>();
  function resize(){
    const aspect=canvas.clientWidth / canvas.clientHeight;
    w=Math.round(Math.max(540,Math.min(1730,aspect*770)));
    h=Math.round(w/aspect);
    ratio=Math.min(2,canvas.clientWidth*devicePixelRatio/w);
    canvas.width=Math.round(w*ratio);
    canvas.height=Math.round(h*ratio);
    c.setTransform(ratio,0,0,ratio,0,0);
    sky=landscape(w,h,ratio);
    slips.clear();
  }
  function draw(s: State, time: number) {
    const here=peaks[s.index]!;
    const landing=s.phase==="landing", won=s.phase==="won";
    const moving=landing ? smooth(s.age/landingTicks) : 1;
    const shift=1-moving;
    // 兼顾横屏满蓄力最高点的手臂和竖屏最远的落脚点。
    const scale=Math.min(1, h/752, w/588);
    const anchor=Math.min(w*.237,321);
    const scrollEnd=s.index===last ? moving*(w*.5-anchor) : 0;
    const homeX=anchor+scrollEnd+here.gap*shift*scale;
    const homeY=.55*h-rise*shift*scale;
    c.drawImage(sky,0,0,w,h);
    birds(c,w,h,time);
    c.save();
    c.translate(homeX,homeY);
    c.scale(scale,scale);
    for(const [i,p] of peaks.entries()){
      const x=p.x-here.x, y=p.y-here.y;
      if(homeX+(x+95)*scale<0 || homeX+(x-95)*scale>w) continue;
      const length=Math.round(.45*h/scale)-32+rise*i;
      let image=slips.get(i);
      if(!image){
        image=slip(i,length,ratio);
        slips.set(i,image);
      }
      c.drawImage(image,x-p.width/2-10,y-14,p.width+20,length+20);
      if(i<=s.index){
        const progress=i===s.index && landing ? Math.min(1,s.age/27) : 1;
        stamp(c,x-p.width/2+7,y,Math.min(length,(h-homeY)/scale-y),progress,p.width);
      }
    }
    if(s.phase==="charging"){
      const hit=Math.abs(s.distance-peaks[s.index+1]!.gap)<=peaks[s.index+1]!.width/2;
      c.fillStyle=hit?"#bc2e15":"#193b41";
      for(let j=1;j<20;j++){
        const pos=arc(s.distance,j/20);
        dot(c,pos.x,pos.y,2+j/16);
      }
      c.strokeStyle=c.fillStyle;
      c.lineWidth=3;
      c.beginPath();
      c.arc(s.distance,-rise-5,12,0,Math.PI*2);
      c.stroke();
      dot(c,s.distance,-rise-5,5);
    }
    const airborne=s.phase==="flying" || s.phase==="missed";
    const leap=arc(s.distance,s.age/flightTicks);
    if(s.phase==="missed") {
      c.translate(s.distance,-rise+s.age*11+s.age*s.age*.45);
      c.globalAlpha=Math.max(0,1-s.age/25);
    } else if(airborne) c.translate(leap.x,leap.y);
    else {
      if(landing) c.translate((s.distance-here.gap)*shift,0);
      c.fillStyle="#182a2c88";
      dot(c,0,-3,24,3);
    }
    figure(c,time,s);
    c.restore();
    const veil=c.createLinearGradient(0,h-Math.min(h*.22,154),0,h);
    veil.addColorStop(0,"#f7f1dd00");
    veil.addColorStop(.68,"#f7f1deda");
    veil.addColorStop(1,"#f7f1de");
    c.fillStyle=veil;
    c.fillRect(0,0,w,h);
    if(won){
      c.fillStyle="#f6eed6be";
      c.fillRect(0,0,w,h);
    }
  }
  return { resize, draw };
}
