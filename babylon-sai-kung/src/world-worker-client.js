export function generateWorldData() {
  return new Promise((resolve) => {
    if (!('Worker' in window)) return resolve(generateFallback());
    const worker = new Worker(new URL('../workers/world.worker.js', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => { worker.terminate(); resolve(generateFallback()); }, 8000);
    worker.onmessage = ({ data }) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(data);
    };
    worker.onerror = () => {
      clearTimeout(timer);
      worker.terminate();
      resolve(generateFallback());
    };
    worker.postMessage({ type: 'generate-world', subdivisions: 120 });
  });
}
function generateFallback() {
  const positions = [];
  const indices = [];
  const n = 120, size = 520;
  for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) {
    const px = (x / n - .5) * size, pz = (z / n - .5) * size;
    positions.push(px, heightAt(px, pz), pz);
    if (x < n && z < n) {
      const a = z * (n + 1) + x, b = a + 1, c = a + n + 1, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return { positions, indices, buildings: buildingData() };
}
function heightAt(x,z) {
  return Math.max(-3, 10*Math.sin(x*.018)*Math.cos(z*.014)+5*Math.sin((x+z)*.035)+22*Math.exp(-Math.pow((x+90)/72,2))*Math.exp(-Math.pow(z/210,2)));
}
function buildingData() {
  const out=[];
  for(let row=0;row<7;row++) for(let col=0;col<8;col++) {
    out.push({x:-92+col*25+(row%2)*8,z:-88+row*27,floors:2+((row*7+col*3)%9),width:10+(col%3)*2,depth:10+(row%2)*3});
  }
  return out;
}
