type Brush = CanvasRenderingContext2D;
export function random(seed: number) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
}
export function dot(c: Brush, x: number, y: number, w: number, h = w, a = 0) {
  c.beginPath();
  c.ellipse(x, y, w, h, a, 0, Math.PI * 2);
  c.fill();
}
export function sheet(w: number, h: number, scale: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const c = canvas.getContext("2d")!;
  c.scale(scale, scale);
  return c;
}

// 用多尺度折线勾出山脊，再沿山脊落墨，渲染一次后整层缓存。
export function landscape(w: number, h: number, ratio: number) {
  const c = sheet(w, h, ratio), rand = random(375);
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#e3e6db");
  sky.addColorStop(.32, "#f9efda");
  sky.addColorStop(.75, "#c8d8d1");
  sky.addColorStop(1, "#eeeade");
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  const sunX = w * .645, sunY = h * .213, radius = Math.min(w * .08, h * .081);
  const sun = c.createLinearGradient(0, sunY - radius, 0, sunY + radius);
  sun.addColorStop(0, "#d24a30");
  sun.addColorStop(1, "#ee9870");
  c.fillStyle = sun;
  dot(c, sunX, sunY, radius);
  for (let i = 0; i < 460; i++) {
    c.fillStyle = i % 2 ? "#ffffff19" : "#ebe4ca0d";
    dot(c, rand() * w, rand() * h * .65, 5 + rand() * 145, .3 + rand() ** 4 * 18, -.06);
  }
  c.fillStyle = "#fff4db85";
  for (let j = 0; j < 12; j++) {
    dot(c, sunX + (rand() - .5) * 170, sunY + radius * (.35 + rand() * .48), rand() * 100, rand() * 3, -.045);
  }

  function ridge(points: number[], color: string, texture: number) {
    const line: number[] = [];
    function segment(x: number, y: number, end: number, top: number) {
      if (end - x <= 1) { line[x] = y; return; }
      const mid = (x + end) >> 1;
      const value = (y + top) / 2 + (rand() - .5) * Math.pow(end - x, .78) * .99;
      segment(x, y, mid, value);
      segment(mid, value, end, top);
    }
    const dx = w / (points.length - 1);
    for (let i = 1; i < points.length; i++) {
      segment(Math.round(dx * (i - 1)), points[i - 1]! * h, Math.round(dx * i), points[i]! * h);
    }
    c.save();
    c.beginPath();
    c.moveTo(0, h);
    line.forEach((v, x) => c.lineTo(x, v));
    c.lineTo(w, h);
    c.closePath();
    c.clip();
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    for (let x = 0; x < line.length; x++) {
      const y = line[x]!;
      const slope = line[Math.min(line.length - 1, x + 19)]! - y;
      c.fillStyle = slope >= 0 ? "#0c3539" : "#fffbe5";
      c.globalAlpha = rand() * texture;
      const slant = Math.sin(x / 61) * .24 + .11;
      dot(c, x, y + 25 + rand() * 66, 1 + rand() ** 4 * 14, rand() * 175, slant);
      for (let j = 0; j < 9; j++) {
        c.globalAlpha = rand() * texture * 2;
        dot(c, x, y + rand() ** 2 * 145, .2 + rand() * 2.2, .6 + rand() * 4, slant);
      }
    }
    c.restore();
    line.forEach((y,x) => {
      if (rand() < texture * 3) {
        const r = .5 + rand() * 2.6;
        c.fillStyle = color;
        dot(c, x, y, r, r * .8);
        if (r > 2.4) {
          // 顶脊的点苔，留少量针叶树剪影。
          c.fillRect(x,y-r*3,.8,r*4);
          for (let k=0;k<4;k++) dot(c,x+Math.sin(x+k),y-r*(3-k*.65),.8+k*.64,1,-.2);
        }
      }
    });
  }
  function fog(y: number, length: number) {
    const grad = c.createLinearGradient(0, y * h, 0, (y + length) * h);
    grad.addColorStop(0, "#f9f5e500");
    grad.addColorStop(1, "#f8f4e7");
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#fffef118";
    for (let i = 0; i < 175; i++) {
      dot(c, rand() * w, (y + length * (.46 + .6 * rand())) * h, rand() * 240, .3 + rand() ** 3 * 22, -.06);
    }
  }
  ridge([.27,.35,.32,.42,.34,.3,.36,.27,.21,.31,.29,.36,.33,.24,.3,.19,.21], "#aabdb566", .028);
  fog(.19, .23);
  ridge([.31,.32,.45,.49,.43,.3,.34,.46,.39,.42,.47,.36,.29,.37,.21,.28], "#7b9c9c9c", .049);
  fog(.26,.29);
  ridge([.32,.42,.44,.61,.58,.53,.48,.36,.51,.52,.62,.48,.47,.44,.39,.27,.32], "#51787ce0", .085);
  fog(.34,.35);
  ridge([.44,.6,.68,.71,.61,.57,.65,.73,.68,.64,.5,.55,.53,.46,.4], "#355b5b", .096);
  fog(.48,.33);
  ridge([.64,.7,.77,.82,.72,.66,.78,.8,.75,.67,.74,.58,.56], "#24494a", .12);
  fog(.6,.34);
  // 一枝斜松压住近景，冠层由墨团和细针组成。
  function pine(x: number, y: number, scale: number) {
    c.save();
    c.translate(x,y);
    c.scale(scale,scale);
    c.fillStyle = "#142f2d";
    c.fill(new Path2D("M-10 132Q23 96 32 61L12 61Q55 48 74 16L68 1L98 -19L80 4L83 20Q57 59 49 64L34 118Z"));
    for (const [bx,by,ex,ey] of [[34,57,14,6],[48,53,126,31],[72,21,37,-18],[94,-15,135,-42],[94,-16,77,-56],[42,75,99,60]] as const) {
      c.beginPath();
      c.moveTo(bx-6,by+6);
      c.quadraticCurveTo(ex,by-17,ex,ey);
      c.quadraticCurveTo(ex,by-8,bx,by+7);
      c.fill();
      for(let j=0;j<68;j++){
        const a=rand()*Math.PI*2,d=rand()**.5;
        const px=ex+Math.cos(a)*d*42,py=ey+Math.sin(a)*d*13;
        c.fillStyle=j%3 ? "#142f2dcf" : "#29453cc4";
        dot(c,px,py,rand()*10+1,rand()*4+1,-.18);
        for (let k=0;k<7;k++) dot(c,px+rand()*12,py-rand()*13,.36,rand()*9,rand()*2-1);
      }
    }
    c.restore();
  }
  pine(-12,h*.655,Math.min(.89,w/1400));
  c.save();
  c.translate(w,0);
  c.scale(-1,1);
  pine(-15,h*.76,Math.min(.72,w/1450));
  c.restore();
  fog(.76,.23);
  // 宣纸纤维与细颗粒。
  const data = c.getImageData(0,0,c.canvas.width,c.canvas.height);
  for (let i=0;i<data.data.length;i+=4) {
    const noise = (rand()-.5)*16;
    for(let channel=i;channel<i+3;channel++) data.data[channel]=data.data[channel]!+noise;
  }
  c.putImageData(data,0,0);
  return c.canvas;
}
