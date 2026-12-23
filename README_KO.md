# 동선 DONGSEON — 로컬 개발 가이드

이 압축 파일은 배포한 사이트의 소스 코드 스냅샷입니다. 기존 Sites의 Git 설정과 프로젝트 ID 및 인증 정보는 포함하지 않았습니다.

## 실행

터미널에서 ZIP 압축을 해제하고 다음 명령어를 실행하세요.

```bash
unzip dongseon-source.zip
cd dongseon
python3 -m http.server 8000 --directory dist
```

브라우저에서 http://localhost:8000 을 열면 됩니다.

## 파일 구조

- dist/index.html: 화면 구조
- dist/style.css: 반응형 디자인
- dist/app.js: 사용자 인터랙션, 자동완성, 동선 비교(대안 탭 + 시간대별 세로 타임라인), 이동 팁, 앱 설치 버튼
- dist/config.js: 카카오 JavaScript 키를 넣는 곳 (비우면 OpenStreetMap 사용)
- dist/kakao-loader.js: 카카오 지도 SDK 불러오기 (8초 안에 안 되면 OpenStreetMap으로 대체)
- dist/place-provider.js: 장소 검색 (카카오 → 실패 시 Photon/OpenStreetMap)
- dist/route-engine.js: 모의 대중교통 경로 계산, 향후 실제 API 연동 인터페이스
- dist/map-view.js: 지도 (카카오맵 → 실패 시 Leaflet/OpenStreetMap, 고른 장소 핀과 방문 순서 직선 연결)
- dist/vendor/leaflet/: 지도 라이브러리 Leaflet 1.9.4 원본(BSD-2 라이선스)
- dist/manifest.webmanifest, dist/sw.js, dist/icons/: 홈 화면 앱(PWA) 설정, 오프라인 화면 저장, 앱 아이콘

빌드 과정이나 별도 npm 설치가 필요하지 않습니다. 휴대폰 홈 화면 설치(PWA)는 https 주소로 배포했을 때만 동작합니다(내 컴퓨터의 localhost는 예외). ES 모듈을 사용하므로 HTML을 파일로 직접 여는 대신 로컬 HTTP 서버를 사용하세요.

## 주의 사항
현재 장소 검색은 실제 OpenStreetMap 기반이지만, 대중교통 경로·시간·신호등 정보는 예시 데이터입니다. Photon 공개 데모는 소규모 시험용이므로 정식 서비스에서는 적절한 장소 검색 API를 연결하세요. 지도 이미지는 OpenStreetMap 공개 타일 서버에서 불러오며, 이 서버도 소규모 시험용입니다. 지도의 점선은 방문 순서를 잇는 직선이고 실제 이동 경로가 아닙니다. 예시 4개 역 좌표는 2026-12-23 Photon에서 철도역(railway:station)으로 조회한 OSM 값입니다. 개인 이동 팁은 localStorage에 저장됩니다. 네이버 지도·장소 검색 및 대중교통 API 연동 시 비밀 인증키를 브라우저 코드에 직접 넣지 마세요.

## 카카오 지도·장소 검색 켜기

1. developers.kakao.com에서 앱을 만들고 JavaScript 키의 JavaScript SDK 도메인에 `https://unyami0.github.io`, `http://localhost:8000`을 등록합니다.
2. 카카오맵 사용 설정을 켭니다.
3. `dist/config.js`의 `KAKAO_JS_KEY` 따옴표 안에 JavaScript 키를 넣습니다. REST API 키·Admin 키는 넣지 않습니다.

키가 없거나 카카오가 응답하지 않으면 OpenStreetMap 지도와 Photon 검색으로 자동 대체됩니다.
