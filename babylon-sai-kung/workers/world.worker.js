function heightAt(x,z) {
  return Math.max(-3, 10*Math.sin(x*.018)*Math.cos(z*.014)+5*Math.sin((x+z)*.035)+22*Math.exp(-Math.pow((x+90)/72,2))*Math.exp(-Math.pow(z/210,2)));
}
function makeBuildings() {
  const out=[];
  for(let row=0;row<7;row++) for(let col=0;col<8;col++) {
    out.push({x:-92+col*25+(row%2)*8,z:-88+row*27,floors:2+((row*7+col*3)%9),width:10+(col%3)*2,depth:10+(row%2)*3});
  }
  return out;
}
self.onmessage = ({data}) => {
  if(data?.type!=='generate-world') return;
  const n=Math.min(160,Math.max(40,data.subdivisions||120)),size=520;
  const positions=new Float32Array((n+1)*(n+1)*3),indices=new Uint32Array(n*n*6);
  let p=0,k=0;
  for(let z=0;z<=n;z++) for(let x=0;x<=n;x++) {
    const px=(x/n-.5)*size,pz=(z/n-.5)*size;
    positions[p++]=px;positions[p++]=heightAt(px,pz);positions[p++]=pz;
    if(x<n&&z<n){const a=z*(n+1)+x,b=a+1,c=a+n+1,d=c+1;indices[k++]=a;indices[k++]=c;indices[k++]=b;indices[k++]=b;indices[k++]=c;indices[k++]=d;}
  }
  self.postMessage({positions,indices,buildings:makeBuildings()},[positions.buffer,indices.buffer]);
};
