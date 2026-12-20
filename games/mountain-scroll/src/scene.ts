import { arc, flightTicks, landingTicks, last, peaks, rise, type State } from "./model.ts";
import { dot, landscape, random, sheet } from "./landscape.ts";
import { figure } from "./figure.ts";

type Brush = CanvasRenderingContext2D;
const paper = "#fff6d8";
const smooth = (t: number) => t * t * (3 - 2 * t);
const serif = '"Songti SC", SimSun, serif';

function slip(index: number, h: number, ratio: number) {
  const p = peaks[index]!, w = p.width, c = sheet(w + 20, h + 20, ratio);
  const rand = random(583 + index);
  c.translate(10, 14);
  const wash = c.createLinearGradient(0,0,w,0);
  wash.addColorStop(0, "#11272499");
  wash.addColorStop(.05, "#151f2966");
  wash.addColorStop(.09, "#ffffdb2f");
  wash.addColorStop(.29, "#ffffdb0e");
  wash.addColorStop(.8, "#14201822");
  wash.addColorStop(.95, "#101f2a70");
  wash.addColorStop(1, "#fbdf9d66");
  c.fillStyle = p.color;
  c.fillRect(0,0,w,h);
  c.fillStyle = wash;
  c.fillRect(0,0,w,h);
  for (let j = 0; j < 330; j++) {
    c.fillStyle = j % 2 ? "#d5dac615" : "#101b250d";
    dot(c,rand()*w,rand()*h,rand()*.85,rand()*h*.55);
  }
  c.fillStyle = "#ebcf8f99";
  for (const x of [6,w-7]) c.fillRect(x,0,1,h);
  const size = Math.min(42, 137 / p.name.length);
  const bottom = 39 + p.name.length * size;
  // 简脚是同色的山水小景。
  for(let layer=0;layer<3;layer++){
    c.fillStyle = ["#f1dfb13a","#10252944","#10252988"][layer]!;
    let drift = 0;
    for(let j=0;j<w;j++){
      drift = drift*.88 + rand()*6-3;
      const y = bottom + 98 + layer*28 + drift + Math.sin(j/17+index+layer*3)*18 + Math.sin(j/7)*5;
      c.fillRect(j,y,1,h);
    }
  }
  for (const y of [0, bottom + 70]) {
    c.fillStyle = "#1c231ec9";
    c.fillRect(-1,y,w+2,12);
    c.fillStyle = "#c5a568";
    c.fillRect(-2,y,w+4,3);
    c.fillRect(-1,y+8,w+2,1.5);
    c.fillStyle = wash;
    c.fillRect(-2,y,w+4,12);
  }
  c.fillStyle = "#241f19";
  dot(c,w/2,0,w/2+3,8);
  c.fillStyle = "#d0b780";
  dot(c,w/2,-2,w/2+3,7);
  c.fillStyle = "#fbe2a3";
  dot(c,w/2,-3,w/2-1,5.6);
  c.fillStyle = "#795c36";
  dot(c,w/2,-3,w/2-7,4.5);
  c.fillStyle = "#b89e67";
  dot(c,w/2,-2,w/2-10,3.4);
  c.textAlign="center";
  c.textBaseline="middle";
  c.fillStyle=paper;
  c.shadowColor="#20221fc9";
  c.shadowBlur=3;
  c.font=`${size}px Brush, KaiTi, serif`;
  [...p.name].forEach((ch,i)=>c.fillText(ch,w/2,36+size*(i+.5)));
  c.font=`bold 16px ${serif}`;
  c.fillText(p.place,w/2+4,bottom+15,w-29);
  c.font="bold 19px Georgia, serif";
  c.fillText(`${p.height} m`,w/2+4,bottom+43,w-29);
  return c.canvas;
}

function stamp(c: Brush, x: number, y: number, length: number, amount: number) {
  c.save();
  c.translate(x,y);
  c.beginPath();
  c.rect(-34,-14,70,(length+14)*amount);
  c.clip();
  c.scale(.74,length/400);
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
    const scale=Math.min(1, h/645, w/588);
    const anchor=Math.min(w*.237,321);
    const scrollEnd=s.index===last ? moving*(w*.5-anchor) : 0;
    const homeX=anchor+scrollEnd+here.gap*shift*scale;
    const homeY=Math.min(.55*h, h-293*scale)-rise*shift*scale;
    c.drawImage(sky,0,0,w,h);
    birds(c,w,h,time);
    c.save();
    c.translate(homeX,homeY);
    c.scale(scale,scale);
    for(const [i,p] of peaks.entries()){
      const x=p.x-here.x, y=p.y-here.y;
      if(homeX+(x+95)*scale<0 || homeX+(x-95)*scale>w) continue;
      const length=Math.ceil(h/scale+420);
      let image=slips.get(i);
      if(!image){
        image=slip(i,length,ratio);
        slips.set(i,image);
      }
      c.drawImage(image,x-p.width/2-10,y-14,p.width+20,length+20);
      if(i<=s.index){
        const progress=i===s.index && landing ? Math.min(1,s.age/27) : 1;
        stamp(c,x-p.width/2+9,y,Math.max(310,(h-homeY)/scale-y),progress);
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
    const crouch=s.phase==="charging" ? s.distance/460 : landing ? Math.sin(Math.min(Math.PI,s.age*.17))*.4 : 0;
    c.translate(0,-4);
    figure(c,time,crouch,airborne);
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
