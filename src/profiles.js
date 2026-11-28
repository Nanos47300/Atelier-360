const polygons={
 rectangle:[[-1,-1],[1,-1],[1,1],[-1,1]],
 triangle:[[-1,-1],[1,-1],[0,1]],
 diamond:[[0,-1],[1,0],[0,1],[-1,0]],
 hexagon:[[-.5,-1],[.5,-1],[1,0],[.5,1],[-.5,1],[-1,0]],
};

export const profileTypes=['rectangle','circle','triangle','diamond','hexagon'];

export function polygonPoints({type,w,d}){
 return polygons[type].map(([x,y])=>[x*w/2,y*d/2]);
}

export function profileContains(profile,u,v){
 if(profile.type==='circle')return Math.hypot(u,v)<=profile.w/2;
 const points=polygonPoints(profile);
 return points.every(([x,y],index)=>{
  const [nextX,nextY]=points[(index+1)%points.length];
  return (nextX-x)*(v-y)-(nextY-y)*(u-x)>=0;
 });
}
