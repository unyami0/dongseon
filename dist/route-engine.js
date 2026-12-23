// Provider interface: async getLegOptions(from, to, departureMinutes) -> Leg[]
// A real transit/geocoding/pedestrian provider can replace MockTransitProvider.
const fixtures={'철산역':[0,1],'서울역':[5,5],'홍대입구역':[3,7],'합정역':[2,6],'여의도역':[3,3],'강남역':[9,2],'혜화역':[8,8],'성수역':[11,6],'왕십리역':[10,7],'신촌역':[4,7],'광화문역':[6,7],'사당역':[6,1]};
export const strategies=[{id:'balanced',name:'균형 동선',weight:[1,5,.45,.25]},{id:'fast',name:'최단 시간',weight:[1,0,0,0]},{id:'easy',name:'최소 이동 부담',weight:[1,11,1.25,.6]}];
const hash=s=>[...s].reduce((h,c)=>(Math.imul(h,31)+c.charCodeAt(0))>>>0,7);
const point=s=>fixtures[s]||[hash(s)%15,Math.floor(hash(s)/31)%12];
const score=(obj,w)=>obj.total*w[0]+obj.transfers*w[1]+obj.walk*w[2]+obj.wait*w[3];
const sum=(arr,key)=>arr.reduce((a,b)=>a+b[key],0);
export const MockTransitProvider={
 id:'mock',
 async getLegOptions(from,to,departureMinutes,places){
  if(from===to)return [{from,to,total:0,walk:0,wait:0,transfers:0,subway:0,bus:0,signal:0,alternateSignal:0,steps:[]}];
  const a=point(from),b=point(to),p=places?.get(from),q=places?.get(to);
  // Verified coordinates improve only the mock distance estimate; not a routed travel distance.
  const km=p&&q?Math.hypot((p.lat-q.lat)*111,(p.lon-q.lon)*111*Math.cos((p.lat+q.lat)/2*Math.PI/180)):null;
  const d=Math.max(1,km===null?Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]):Math.round(km*1.15)),seed=hash(from+'|'+to);
  const signal=1+(seed%3),rush=(Math.floor(departureMinutes/60)%24>=7&&Math.floor(departureMinutes/60)%24<10)||(Math.floor(departureMinutes/60)%24>=17&&Math.floor(departureMinutes/60)%24<20)?2:0;
  // Each option consists only of synthetic travel segments. No real infrastructure implied.
  const configs=[
   {walk:5+seed%4,transfer:d>5?1:0,ride:Math.round(5+d*2.3),mode:'subway',waiting:3},
   {walk:2+seed%3,transfer:0,ride:Math.round(10+d*3.1),mode:'bus',waiting:4+rush},
   {walk:10+seed%5,transfer:d>3?1:0,ride:Math.round(2+d*1.65),mode:'subway',waiting:1}
  ];
  return configs.map(c=>{
   const steps=[],startWalk=Math.ceil(c.walk/2),endWalk=c.walk-startWalk;
   steps.push({mode:'walk',min:startWalk,label:'도보'});
   steps.push({mode:'wait',min:signal,label:'신호 대기'});
   steps.push({mode:'wait',min:c.waiting,label:'탑승 대기'});
   if(c.transfer){const first=Math.floor(c.ride/2);steps.push({mode:c.mode,min:first,label:c.mode==='bus'?'버스':'지하철'});steps.push({mode:'wait',min:3,label:'환승 대기'});steps.push({mode:c.mode,min:c.ride-first,label:c.mode==='bus'?'버스':'지하철'});}
   else steps.push({mode:c.mode,min:c.ride,label:c.mode==='bus'?'버스':'지하철'});
   steps.push({mode:'walk',min:endWalk,label:'도보'});
   const wait=steps.filter(s=>s.mode==='wait').reduce((n,s)=>n+s.min,0);
   return {from,to,total:c.ride+c.walk+wait,walk:c.walk,wait,transfers:c.transfer,subway:c.mode==='subway'?c.ride:0,bus:c.mode==='bus'?c.ride:0,signal,alternateSignal:signal+1+seed%4,steps};
  });
 }
};
function permutations(a){if(a.length<2)return [a];return a.flatMap((x,i)=>permutations(a.filter((_,j)=>j!==i)).map(p=>[x,...p]));}
async function evaluate(points,departure,weight,provider){
 let frontier=[{legs:[],total:0,walk:0,wait:0,transfers:0,subway:0,bus:0}];
 // Beam of alternatives preserves time-dependent options while limiting API fan-out.
 for(let i=1;i<points.length;i++){
  const expanded=await Promise.all(frontier.map(async route=>(await provider.getLegOptions(points[i-1],points[i],departure+route.total)).map(leg=>{
   const legs=[...route.legs,leg];return {legs,points,total:sum(legs,'total'),walk:sum(legs,'walk'),wait:sum(legs,'wait'),transfers:sum(legs,'transfers'),subway:sum(legs,'subway'),bus:sum(legs,'bus')};
  })));
  frontier=expanded.flat().sort((a,b)=>score(a,weight)-score(b,weight)).slice(0,4);
 }
 return frontier[0];
}
export async function compareRoutes({start,end,stops,order,departure,preference},provider=MockTransitProvider){
 const orders=order==='optimal'?permutations(stops):[stops];
 const routes=[];
 for(const strategy of strategies){
  let best=null;
  for(const via of orders){
   const route=await evaluate([start,...via,end],departure,strategy.weight,provider);
   if(!best||score(route,strategy.weight)<score(best,strategy.weight))best=route;
  }
  routes.push({...best,strategy:strategy.id,name:strategy.name});
 }
 const selected=strategies.find(s=>s.id===preference)||strategies[0];
 routes.sort((a,b)=>score(a,selected.weight)-score(b,selected.weight)||Number(b.strategy===preference)-Number(a.strategy===preference));
 const distinct=[];
 for(const r of routes){const key=JSON.stringify([r.points,r.legs.map(l=>l.steps)]);if(!distinct.some(x=>x.key===key))distinct.push({...r,key});else distinct.find(x=>x.key===key).name+=' · '+r.name;}
 return distinct;
}
