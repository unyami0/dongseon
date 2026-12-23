// 장소 검색: 카카오 키가 있으면 카카오 장소 검색, 없거나 실패하면 Photon(OpenStreetMap)을 쓴다.
// Photon 공개 데모 서버는 소규모 시험용이다.
import {kakaoReady} from './kakao-loader.js';
const photonEndpoint='https://photon.komoot.io/api';
const cache=new Map();
const abortError=()=>new DOMException('Aborted','AbortError');

function kakaoSearch(kakao,q,signal){
 return new Promise((resolve,reject)=>{
  const {Places,Status}=kakao.maps.services;
  new Places().keywordSearch(q,(data,status)=>{
   if(signal?.aborted)return reject(abortError());
   if(status===Status.ZERO_RESULT)return resolve([]);
   if(status!==Status.OK)return reject(new Error('Kakao place search failed'));
   resolve(data.map(p=>({id:'kakao:'+p.id,name:p.place_name,address:p.road_address_name||p.address_name,category:(p.category_name||'').split(' > ').pop(),lat:Number(p.y),lon:Number(p.x)})).filter(p=>p.name&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)));
  },{location:new kakao.maps.LatLng(37.56,126.98),size:8});
 });
}

async function photonSearch(q,signal){
 const url=new URL(photonEndpoint);
 // lang=default: 브라우저 언어가 영어여도 영어 이름(Gwanghwamun Gate) 대신 현지 이름(광화문)을 받는다.
 url.search=new URLSearchParams({q,limit:'8',bbox:'124,33,132,39',lat:'37.56',lon:'126.98',lang:'default'});
 const response=await fetch(url,{signal,credentials:'omit'});
 if(!response.ok)throw Error('Place lookup unavailable');
 const data=await response.json();
 const parsed=(data.features||[]).filter(f=>f.geometry?.type==='Point'&&f.properties?.countrycode==='KR').map(f=>{
  const p=f.properties;const [lon,lat]=f.geometry.coordinates;
  return {id:p.osm_type+':'+p.osm_id,name:p.name||[p.street,p.housenumber].filter(Boolean).join(' ')||p.locality||p.city,address:[p.city,p.district,p.locality,p.street,p.housenumber].filter((x,i,all)=>x&&all.indexOf(x)===i).join(' '),lat,lon};
 }).filter(p=>p.name&&Number.isFinite(p.lat)&&Number.isFinite(p.lon));
 return parsed.filter((p,i)=>parsed.findIndex(x=>x.id===p.id)===i);
}

export async function searchPlaces(query, signal){
 const q=query.trim();if(q.length<2)return [];
 const kakao=await kakaoReady.catch(()=>null);
 if(signal?.aborted)throw abortError();
 const key=(kakao?'kakao:':'osm:')+q;
 if(cache.has(key))return cache.get(key);
 let found;
 if(kakao){
  try{found=await kakaoSearch(kakao,q,signal);}
  catch(err){if(err.name==='AbortError')throw err;found=await photonSearch(q,signal);} // 카카오 오류(할당량 초과 등) 시 Photon으로 대체
 }else found=await photonSearch(q,signal);
 cache.set(key,found);return found;
}
