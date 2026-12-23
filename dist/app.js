import {compareRoutes, MockTransitProvider} from './route-engine.js';
import {searchPlaces} from './place-provider.js';
import {renderMap, mapSource} from './map-view.js';
const selectedPlaces=new Map();
const nameOf=s=>selectedPlaces.get(s)?.name||s;
const placeLabel=place=>place.name+' · '+(place.address||place.lat.toFixed(4)+', '+place.lon.toFixed(4))+' ['+place.id+']';
// Sample stations: OSM station nodes looked up via Photon on 2026-12-23 (osm_tag=railway:station). Display names add '역'.
const SAMPLE=[
 {id:'N:6048953567',name:'철산역',address:'광명시 철산3동 철산상업지구 철산로 지하13',lat:37.4760012,lon:126.8675973},
 {id:'N:13055976391',name:'홍대입구역',address:'서울특별시 서교동 홍대거리 양화로 지하160',lat:37.5566261,lon:126.9234474},
 {id:'N:8829280690',name:'서울역',address:'서울특별시 회현동 봉래동2가 세종대로 지하2',lat:37.5560719,lon:126.9723599},
 {id:'N:6036160325',name:'혜화역',address:'서울특별시 이화동 대학로거리 대학로 120',lat:37.5821381,lon:127.0019525}
].map(place=>{const label=placeLabel(place);selectedPlaces.set(label,place);return label;});
const sampleState=()=>({start:SAMPLE[0],stops:[SAMPLE[1],SAMPLE[2]],end:SAMPLE[3],order:'fixed',preference:'balanced'});
const $=id=>document.getElementById(id),state=sampleState();
let job=0, shownRoutes=[], selectedRoute=0, shownDeparture=0, lookupVersion=0, lookupTimer=null, lookupController=null, activeInput=null, suggestions=[], activeIndex=-1;
const MIN_QUERY=2, SUGGEST_DELAY=650;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clock=()=>{let [h,m]=$('depart').value.split(':').map(Number);return h*60+m;};
function duration(m){return m>=60?Math.floor(m/60)+'시간 '+m%60+'분':m+'분'}
function renderStops(){
 closeSuggestions();
 const rows=[{type:'start',label:'출발지',value:state.start},...state.stops.map((value,index)=>({type:'via',label:'경유지 '+(index+1),value,index})),{type:'end',label:'도착지',value:state.end}];
 $('stops').innerHTML=rows.map(r=>'<div class="stop"><span class="marker '+r.type+'">'+(r.type==='start'?'S':r.type==='end'?'E':r.index+1)+'</span><div class="stop-main"><div class="stop-label"><label for="stop-'+(r.index??r.type)+'">'+r.label+'</label>'+(r.type==='via'?'<div class="stop-actions"><button type="button" class="iconbtn" aria-label="'+r.label+' 위로" data-move="-1" data-i="'+r.index+'" '+(r.index===0?'disabled':'')+'>↑</button><button type="button" class="iconbtn" aria-label="'+r.label+' 아래로" data-move="1" data-i="'+r.index+'" '+(r.index===state.stops.length-1?'disabled':'')+'>↓</button><button type="button" class="iconbtn" aria-label="'+r.label+' 삭제" data-remove="'+r.index+'">×</button></div>':'')+'</div><div class="stop-field"><input id="stop-'+(r.index??r.type)+'" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="suggest-'+(r.index??r.type)+'" placeholder="'+r.label+' 입력" data-type="'+r.type+'" '+(r.index!==undefined?'data-i="'+r.index+'"':'')+' value="'+esc(nameOf(r.value))+'" required><button type="button" class="lookup" data-lookup="'+(r.index??r.type)+'" aria-label="'+r.label+' 실제 장소 검색"><svg width="19" height="19" viewBox="0 0 24 24" fill="none"><circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" stroke-width="2"/><path d="m16 16 5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></div>'+(selectedPlaces.has(r.value)?'<div class="verified-place">실제 장소 · '+esc(selectedPlaces.get(r.value).address)+'</div>':'')+'<div id="suggest-'+(r.index??r.type)+'" class="suggestions" hidden></div></div></div>').join('');
 $('add').disabled=state.stops.length>=5;$('add').textContent=state.stops.length>=5?'경유지 최대 5개':'＋ 경유지 추가';
}
$('stops').addEventListener('input',e=>{
 const el=e.target;if(!el.matches('input[data-type]'))return;
 if(el.dataset.type==='via')state.stops[+el.dataset.i]=el.value;else state[el.dataset.type]=el.value;
 el.closest('.stop-main')?.querySelector('.verified-place')?.remove();markDirty();
 if(!e.isComposing)scheduleLookup(el);
});
$('stops').addEventListener('compositionstart',e=>{if(e.target.matches('input[data-type]'))closeSuggestions();});
$('stops').addEventListener('compositionend',e=>{if(e.target.matches('input[data-type]'))scheduleLookup(e.target);});
$('stops').addEventListener('click',e=>{
 let el=e.target.closest('button');if(!el)return;
 if(el.dataset.lookup!==undefined){const input=$('stop-'+el.dataset.lookup);input.focus();scheduleLookup(input,true);return;}
 if(el.dataset.remove!==undefined){state.stops.splice(+el.dataset.remove,1);renderStops();refreshPlan();}
 if(el.dataset.move){let i=+el.dataset.i,j=i+ +el.dataset.move;[state.stops[i],state.stops[j]]=[state.stops[j],state.stops[i]];renderStops();refreshPlan();}
});
$('stops').addEventListener('keydown',e=>{
 const input=e.target;if(!input.matches('input[data-type]')||e.isComposing||e.keyCode===229)return;
 if(e.key==='Escape'){closeSuggestions();return;}
 if(input!==activeInput||!suggestions.length){
  if(e.key==='Enter'){e.preventDefault();scheduleLookup(input,true);}return;
 }
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){
  e.preventDefault();activeIndex=activeIndex<0?(e.key==='ArrowDown'?0:suggestions.length-1):(activeIndex+(e.key==='ArrowDown'?1:-1)+suggestions.length)%suggestions.length;highlightSuggestion();return;
 }
 if(e.key==='Enter'){e.preventDefault();selectSuggestion(input,suggestions[Math.max(0,activeIndex)]);}
});
document.addEventListener('focusin',e=>{if(activeInput&&!activeInput.closest('.stop-main').contains(e.target))closeSuggestions();});
document.addEventListener('pointerdown',e=>{if(activeInput&&!activeInput.closest('.stop-main').contains(e.target))closeSuggestions();});
$('add').onclick=()=>{if(state.stops.length<5){state.stops.push('');renderStops();markDirty();$('stop-'+(state.stops.length-1)).focus();}};
function syncControls(){for(const b of $('order').querySelectorAll('button')){b.classList.toggle('active',b.dataset.order===state.order);b.setAttribute('aria-pressed',b.dataset.order===state.order)}for(const b of $('prefs').querySelectorAll('button')){b.classList.toggle('active',b.dataset.pref===state.preference);b.setAttribute('aria-pressed',b.dataset.pref===state.preference)}}
$('order').onclick=e=>{let b=e.target.closest('button');if(b){state.order=b.dataset.order;syncControls();refreshPlan();}};
$('prefs').onclick=e=>{let b=e.target.closest('button');if(b){state.preference=b.dataset.pref;syncControls();refreshPlan();}};
$('depart').onchange=refreshPlan;
function markDirty(){job++;$('error').textContent='';$('summary').textContent='계획이 변경되었어요. 다시 비교해 주세요.';$('result').innerHTML='<div class="empty">입력한 동선으로 최적 경로를 비교해 보세요.</div>';updateMap();}
function updateMap(route){
 const points=route?route.points:[state.start,...state.stops,state.end],last=points.length-1;
 const entries=points.map((p,i)=>({badge:i===0?'S':i===last?'E':String(i),kind:i===0?'start':i===last?'end':'via',name:nameOf(p),place:selectedPlaces.get(p)||null}));
 renderMap({card:$('mapCard'),container:$('map'),caption:$('mapCaption'),note:$('mapNote'),entries,connected:!!route,routeName:route?.name});
}
function sample(){Object.assign(state,sampleState());$('depart').value='09:00';renderStops();syncControls();run();}
$('sample').onclick=sample;$('reset').onclick=()=>{Object.assign(state,{start:'',stops:[''],end:'',order:'fixed',preference:'balanced'});$('depart').value='09:00';renderStops();syncControls();markDirty();$('error').textContent='';$('stop-start').focus();};
$('form').onsubmit=e=>{e.preventDefault();run();};
// 결과 화면: 대안 탭 + 요약 + 세로 타임라인. 시간은 한국 길찾기 앱처럼 오전/오후로 표기한다.
const ampm=m=>{const d=Math.floor(m/1440),x=((m%1440)+1440)%1440,h=Math.floor(x/60);return (h<12?'오전 ':'오후 ')+((h%12)||12)+':'+String(x%60).padStart(2,'0')+(d>0?' (+'+d+'일)':'');};
const REASON={fast:'총 소요시간을 가장 우선했어요.',easy:'환승과 도보 부담을 줄이는 쪽에 무게를 뒀어요.',balanced:'시간과 환승·도보·대기 부담을 함께 따졌어요.'};
const MODE_LABEL={walk:'도보',subway:'지하철',bus:'버스',wait:'대기'};
function routeTabs(){return '<div class="route-tabs" role="tablist" aria-label="동선 대안">'+shownRoutes.map((r,i)=>'<button type="button" role="tab" id="tab-'+i+'" class="route-tab" aria-selected="'+(i===selectedRoute)+'" aria-controls="plan" tabindex="'+(i===selectedRoute?0:-1)+'" data-route="'+i+'"><span class="tab-name">'+esc(r.name)+(i===0?'<em>추천</em>':'')+'</span><strong>'+duration(r.total)+'</strong><small>환승 '+r.transfers+'회 · 도보 '+r.walk+'분</small></button>').join('')+'</div>';}
function timeline(r,departure){
 const last=r.points.length-1,rows=[];let t=departure;
 r.points.forEach((p,i)=>{
  const kind=i===0?'start':i===last?'end':'via';
  rows.push('<li class="tl-stop '+kind+'"><time>'+ampm(t)+'</time><span class="tl-dot" aria-hidden="true">'+(i===0?'S':i===last?'E':i)+'</span><div class="tl-body"><strong>'+esc(nameOf(p))+'</strong><small>'+(i===0?'출발':i===last?'도착':'경유지 '+i)+'</small></div></li>');
  const l=r.legs[i];if(!l)return;
  const steps=l.steps.filter(s=>s.min>0);
  rows.push('<li class="tl-leg"><span class="tl-track" aria-hidden="true">'+steps.map(s=>'<i class="'+s.mode+'" style="flex:'+s.min+'"></i>').join('')+'</span><div class="tl-body"><p class="tl-leg-head"><b>'+duration(l.total)+'</b> 이동 · 환승 '+l.transfers+'회</p><ul class="tl-steps">'+steps.map(s=>'<li class="step '+s.mode+'">'+s.label+' <b>'+s.min+'분</b></li>').join('')+'</ul>'+(l.signal?'<p class="tl-note">횡단보도 신호 A '+l.signal+'분 · B '+l.alternateSignal+'분 (가상) → A로 건너면 '+(l.alternateSignal-l.signal)+'분 절약</p>':'')+'</div></li>');
  t+=l.total;
 });
 return '<ol class="timeline" aria-label="시간대별 이동 계획">'+rows.join('')+'</ol>';
}
function planPanel(r,index,departure){
 const diff=r.total-Math.min(...shownRoutes.map(x=>x.total)),sameOrder=r.points.join('|')===shownRoutes[0].points.join('|');
 const modes=[['walk',r.walk],['subway',r.subway],['bus',r.bus],['wait',r.wait]].filter(x=>x[1]>0);
 return '<section class="plan" id="plan" role="tabpanel" aria-labelledby="tab-'+index+'"><div class="plan-summary"><div class="plan-total"><strong>'+duration(r.total)+'</strong><span>'+ampm(departure)+' 출발 → '+ampm(departure+r.total)+' 도착</span></div><p class="plan-meta">환승 '+r.transfers+'회 · 도보 '+r.walk+'분 · 대기 '+r.wait+'분 · '+(diff===0?'가장 빠름':'최단보다 '+diff+'분 더')+'</p><div class="bar" aria-hidden="true">'+modes.map(([id,min])=>'<span class="'+id+'" style="flex:'+min+'"></span>').join('')+'</div><div class="legend">'+modes.map(([id,min])=>'<span><i class="'+id+'"></i>'+MODE_LABEL[id]+' '+min+'분</span>').join('')+'</div>'+(index===0?'<p class="insight"><b>추천 이유</b><span>'+REASON[state.preference]+' 신호 대기까지 포함했고, 장소에 머무는 시간은 빠져 있어요.</span></p>':'')+(sameOrder?'':'<p class="visit-diff">추천 동선과 방문 순서가 달라요.</p>')+'</div><div class="tl-head"><strong>이 정도까지 치밀하다고?</strong><span>신호 대기와 환승 대기까지 분 단위로 나눴어요.</span></div>'+timeline(r,departure)+'</section>';
}
function selectRoute(index,focus=false){
 const r=shownRoutes[index];if(!r)return;
 selectedRoute=index;$('result').innerHTML=routeTabs()+planPanel(r,index,shownDeparture);updateMap(r);
 if(focus)$('tab-'+index).focus();
}
$('result').onclick=e=>{const b=e.target.closest('.route-tab');if(b)selectRoute(+b.dataset.route);};
$('result').onkeydown=e=>{const b=e.target.closest('.route-tab');if(!b)return;const n=shownRoutes.length;let i=+b.dataset.route;if(e.key==='ArrowRight')i=(i+1)%n;else if(e.key==='ArrowLeft')i=(i-1+n)%n;else if(e.key==='Home')i=0;else if(e.key==='End')i=n-1;else return;e.preventDefault();selectRoute(i,true);};
async function run(){const id=++job;$('error').textContent='';const start=state.start.trim(),end=state.end.trim(),stops=state.stops.map(x=>x.trim());if(!start||!end||stops.some(x=>!x)){$('error').textContent='출발지, 도착지와 모든 경유지를 입력해 주세요.';return}if(new Set([start,...stops,end]).size!==stops.length+2){$('error').textContent='같은 장소를 중복해서 입력하지 마세요.';return}const departure=clock();if(!Number.isFinite(departure))return;$('result').innerHTML='<div class="empty">경로를 비교하고 있어요…</div>';try{const routes=await compareRoutes({start,end,stops,order:state.order,departure,preference:state.preference},{getLegOptions:(from,to,t)=>MockTransitProvider.getLegOptions(from,to,t,selectedPlaces)});if(id!==job)return;$('summary').textContent=stops.length+'개 경유지 · '+(state.order==='optimal'?'최적 순서 비교':'입력 순서 유지')+' · '+routes.length+'개 대안';shownRoutes=routes;shownDeparture=departure;selectRoute(0);}catch(err){if(id===job)$('result').innerHTML='<div class="empty">경로 비교 중 오류가 발생했어요. 다시 시도해 주세요.</div>';}}
function refreshPlan(){
 closeSuggestions();
 const points=[state.start,...state.stops,state.end];
 if(points.every(p=>p.trim())&&new Set(points).size===points.length&&Number.isFinite(clock()))run();else markDirty();
}
function closeSuggestions(){
 lookupVersion++;clearTimeout(lookupTimer);lookupController?.abort();lookupController=null;
 if(activeInput){activeInput.setAttribute('aria-expanded','false');activeInput.removeAttribute('aria-activedescendant');const p=$(activeInput.getAttribute('aria-controls'));if(p){p.hidden=true;p.replaceChildren();}}
 activeInput=null;suggestions=[];activeIndex=-1;
}
function showStatus(input,message){
 const panel=$(input.getAttribute('aria-controls'));if(!panel)return;
 panel.hidden=false;panel.removeAttribute('role');panel.innerHTML='<p class="suggest-status" role="status">'+esc(message)+'</p>';input.setAttribute('aria-expanded','true');
}
function scheduleLookup(input,immediate=false){
 closeSuggestions();
 const query=input.value.trim();if(query.length<MIN_QUERY)return;
 activeInput=input;const version=lookupVersion;
 showStatus(input,'장소를 찾고 있어요…');
 lookupTimer=setTimeout(()=>lookupPlaces(input,query,version),immediate?0:SUGGEST_DELAY);
}
async function lookupPlaces(input,query,version){
 const controller=new AbortController();lookupController=controller;
 const timeout=setTimeout(()=>controller.abort(),10000);
 try{
  const found=await searchPlaces(query,controller.signal);
  if(version!==lookupVersion||activeInput!==input||input.value.trim()!==query||!input.isConnected)return;
  suggestions=found;activeIndex=-1;
  if(!found.length){showStatus(input,'검색 결과가 없어요. 지역명이나 주소를 함께 입력해 보세요.');return;}
  const panel=$(input.getAttribute('aria-controls'));panel.replaceChildren();panel.hidden=false;
  const list=document.createElement('div');panel.setAttribute('role','listbox');panel.setAttribute('aria-label','실제 장소 검색 결과');
  input.setAttribute('aria-controls',panel.id);input.setAttribute('aria-expanded','true');
  found.forEach((place,i)=>{
   const b=document.createElement('button');b.type='button';b.className='suggest-option';b.id=panel.id+'-option-'+i;b.role='option';b.setAttribute('aria-selected','false');b.tabIndex=-1;
   const icon=document.createElement('span');icon.className='suggest-pin';icon.setAttribute('aria-hidden','true');icon.textContent='⌖';
   const body=document.createElement('span');body.className='suggest-body';
   const title=document.createElement('strong');title.textContent=place.name;
   const address=document.createElement('span');address.textContent=place.address||'주소 정보 없음';body.append(title,address);
   b.append(icon,body);b.onmousedown=e=>e.preventDefault();b.onclick=()=>selectSuggestion(input,place);list.append(b);
  });
  panel.append(list);
 }catch(err){if(version===lookupVersion&&activeInput===input)showStatus(input,'장소 검색에 실패했어요. 검색 아이콘을 눌러 다시 시도하거나 예시 경로로 비교하세요.');}
 finally{clearTimeout(timeout);}
}
function highlightSuggestion(){
 if(!activeInput)return;
 const panel=$(activeInput.getAttribute('aria-controls')),rows=panel.querySelectorAll('[role=option]');
 rows.forEach((row,i)=>row.setAttribute('aria-selected',String(i===activeIndex)));
 const option=rows[activeIndex];if(option){activeInput.setAttribute('aria-activedescendant',option.id);option.scrollIntoView({block:'nearest'});}
}
function selectSuggestion(input,place){
 if(!input.isConnected)return;
 const id=input.dataset.type==='via'?input.dataset.i:input.dataset.type;
 const label=placeLabel(place);
 selectedPlaces.set(label,place);
 if(id==='start'||id==='end')state[id]=label;else state.stops[+id]=label;
 const ids=['start',...state.stops.map((_,i)=>String(i)),'end'];
 const points=[state.start,...state.stops,state.end];
 renderStops();markDirty();
 const current=ids.indexOf(id),next=ids.findIndex((_,i)=>i>current&&!selectedPlaces.has(points[i]));
 if(points.every(p=>selectedPlaces.has(p))){run();return;}
 if(next!==-1){const el=$('stop-'+ids[next]);el.focus();el.select();}
}
const tipDialog=$('tipDialog');
let tips=[];try{const saved=JSON.parse(localStorage.getItem('dongseon-tips-v1')||'[]');if(Array.isArray(saved))tips=saved;}catch{}
function renderTips(){
 $('tips').replaceChildren();
 if(!tips.length){$('tips').innerHTML='<div class="tip-empty">아직 기록한 팁이 없어요. 자주 가는 장소의 나만의 이동 노하우를 남겨보세요.</div>';return;}
 tips.forEach((tip,i)=>{const card=document.createElement('article');card.className='tip-card';card.innerHTML='<div><span class="tip-category">'+esc(tip.category)+'</span><strong>'+esc(tip.place)+'</strong><p>'+esc(tip.text)+'</p></div><button class="iconbtn" aria-label="팁 삭제" data-tip-delete="'+i+'">×</button>';$('tips').append(card);});
}
function saveTips(){try{localStorage.setItem('dongseon-tips-v1',JSON.stringify(tips));return true;}catch{alert('이 브라우저에서 저장 공간을 사용할 수 없어 팁은 현재 화면에만 남습니다.');return false;}}
$('tipAdd').onclick=()=>{ $('tipForm').reset();tipDialog.showModal();$('tipPlace').focus();};
$('tipClose').onclick=()=>tipDialog.close();
$('tipForm').onsubmit=e=>{e.preventDefault();const place=$('tipPlace').value.trim(),text=$('tipText').value.trim();if(!place||!text)return;tips.unshift({place,category:$('tipCategory').value,text});saveTips();renderTips();tipDialog.close();};
$('tips').onclick=e=>{const b=e.target.closest('[data-tip-delete]');if(b){tips.splice(+b.dataset.tipDelete,1);saveTips();renderTips();}};
renderTips();renderStops();syncControls();run();
// 카카오가 준비되면 출처·안내 문구를 카카오 기준으로 바꾼다.
mapSource.then(source=>{if(source!=='kakao')return;
 $('searchHelp').textContent='장소명을 입력하면 카카오 장소 후보가 자동으로 뜹니다.';
 $('credits').innerHTML='지도·장소 데이터: <a href="https://map.kakao.com" target="_blank" rel="noopener noreferrer">카카오맵</a>';
 $('dataNote').textContent='장소 검색과 지도는 카카오를 이용하며, 입력한 검색어는 카카오에 전송됩니다. 경로, 이동시간, 교통수단, 신호 대기는 실제 교통 데이터가 아닌 시뮬레이션이므로 길찾기에 사용하지 마세요.';
});
// PWA: 홈 화면 설치와 오프라인 화면. 서비스 워커는 https 또는 localhost에서만 동작한다.
if('serviceWorker' in navigator&&isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>{});
let installPrompt=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false;});
addEventListener('appinstalled',()=>{installPrompt=null;$('install').hidden=true;});
$('install').onclick=async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice.catch(()=>null);installPrompt=null;$('install').hidden=true;};
