// 카카오 지도 SDK(장소 검색 포함)를 불러온다. 키가 없거나 8초 안에 준비되지 않으면 실패로 처리한다.
import {KAKAO_JS_KEY} from './config.js';

function loadKakao(key) {
  return new Promise((resolve, reject) => {
    if (!key) return reject(new Error('카카오 키 없음'));
    const timer = setTimeout(() => reject(new Error('카카오 지도 준비 시간 초과')), 8000);
    const script = document.createElement('script');
    script.src = 'https://dapi.kakao.com/v2/maps/sdk.js?appkey=' + encodeURIComponent(key) + '&autoload=false&libraries=services';
    script.async = true;
    script.onerror = () => { clearTimeout(timer); reject(new Error('카카오 지도 불러오기 실패')); };
    script.onload = () => {
      if (!window.kakao?.maps?.load) { clearTimeout(timer); return reject(new Error('카카오 지도 응답 오류')); }
      window.kakao.maps.load(() => { clearTimeout(timer); resolve(window.kakao); });
    };
    document.head.append(script);
  });
}

export const kakaoReady = loadKakao(KAKAO_JS_KEY.trim());
kakaoReady.catch(() => {});
