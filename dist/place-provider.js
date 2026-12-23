// Public Photon demo endpoint is for very occasional prototype searches only.
// Replace with a production geocoder (e.g. Kakao Local via a server-side API) for public launch.
const endpoint='https://photon.komoot.io/api';
const cache=new Map();
export async function searchPlaces(query, signal){
 const q=query.trim();if(q.length<2)return [];
 if(cache.has(q))return cache.get(q);
 const url=new URL(endpoint);// lang=default: 브라우저 언어가 영어여도 영어 이름(Gwanghwamun Gate) 대신 현지 이름(광화문)을 받는다.
 url.search=new URLSearchParams({q,limit:'8',bbox:'124,33,132,39',lat:'37.56',lon:'126.98',lang:'default'});
 const response=await fetch(url,{signal,credentials:'omit'});
 if(!response.ok)throw Error('Place lookup unavailable');
 const data=await response.json();
 const parsed=(data.features||[]).filter(f=>f.geometry?.type==='Point'&&f.properties?.countrycode==='KR').map(f=>{
  const p=f.properties;const [lon,lat]=f.geometry.coordinates;
  return {id:p.osm_type+':'+p.osm_id,name:p.name||[p.street,p.housenumber].filter(Boolean).join(' ')||p.locality||p.city,address:[p.city,p.district,p.locality,p.street,p.housenumber].filter((x,i,all)=>x&&all.indexOf(x)===i).join(' '),lat,lon};
 }).filter(p=>p.name&&Number.isFinite(p.lat)&&Number.isFinite(p.lon));
 const unique=parsed.filter((p,i)=>parsed.findIndex(x=>x.id===p.id)===i);
 cache.set(q,unique);return unique;
}
