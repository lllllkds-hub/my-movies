# 씨네카이브

내가 본 영화를 포스터 달력으로 모으는 개인용 웹앱입니다. 갤럭시 폴드8의 접은 화면과 펼친 화면에 맞춰 만들었고, 홈 화면에 추가하면 앱처럼 열립니다.

- **캘린더**: 본 날에 포스터가 놓입니다. 날짜를 누르면 그날 기록을 보거나 새로 적습니다.
- **기록**: 별점(0.5점 단위), 한줄평, 본 날, 본 곳, 좌석, 티켓 사진.
- **포스터**: 영화를 고르면 자동으로 들어갑니다. **포스터 바꾸기**에서 같은 영화의 다른 포스터를 고르거나, 저장해 둔 사진을 넣을 수 있습니다.
- **티켓 읽기**: 영수증이나 예매 화면 사진에서 영화, 영화관, 상영관, 좌석, 날짜를 읽어 채웁니다. 글자는 휴대폰 안에서 읽습니다.
- **예매 화면 공유**: 영화관 앱에서 예매 화면을 캡처해 **공유 → 씨네카이브**를 누르면 내용이 채워진 기록이 열립니다. 아직 보지 않은 영화는 달력에 **예매**로 올라가고, 그날이 될 때까지 통계에 들어가지 않습니다.
- **배우 기록**: 출연 배우가 기록마다 자동으로 채워지고, 예전에 적은 기록도 앱을 열면 채워집니다. 배우를 누르면 그 배우와 본 영화가 모이고, 찾기에서 배우와 감독 이름으로도 찾을 수 있습니다.
- **통계와 결산**: 월별·요일별 편수, 자주 만난 배우, 월말 결산 이미지.
- **연말 리캡**: 한 해를 영화처럼 한 장씩 넘겨 봅니다. 편수와 시간, 많이 본 달과 요일, 앉은 자리, 장르, 배우, 한줄평, 별점을 지나 올해의 영화를 고르면 엔딩 크레딧이 올라가고, 티켓·포스터·크레딧 이미지로 저장할 수 있습니다.

## 처음 한 번 하는 설정

### 1. 웹에 올리기 (GitHub Pages)

1. 이 저장소의 **Settings → Pages → Build and deployment → Source**에서 **GitHub Actions**를 고릅니다.
2. **Actions → 앱 배포 → Run workflow**를 눌러 첫 배포를 시작합니다. 그 뒤로는 `main`에 코드가 올라올 때마다 자동으로 검사하고 배포합니다.
3. 실행 목록에 초록색 체크가 뜨면 `https://<GitHub 아이디>.github.io/<저장소 이름>/`에서 앱이 열립니다.

무료 계정에서는 저장소가 공개여야 합니다. 공개되는 것은 앱의 코드뿐이고, 본 영화 기록은 이곳에 저장되지 않습니다.

### 2. 포스터 검색 (TMDB)

1. [themoviedb.org](https://www.themoviedb.org/signup)에 가입하고 [설정 → API](https://www.themoviedb.org/settings/api)에서 키를 받습니다. 개인 용도는 무료입니다.
2. 앱의 **설정 → 포스터 검색**에 붙여 넣습니다. 키는 내 기록과 같은 곳에만 저장되고 이 저장소에는 들어가지 않습니다.

### 3. 구글 로그인과 클라우드 저장 (Firebase)

이 단계를 마치기 전에는 기록이 휴대폰 안에만 저장됩니다. 나중에 로그인하면 그때까지의 기록이 계정으로 옮겨집니다.

1. [Firebase 콘솔](https://console.firebase.google.com)에서 프로젝트를 만듭니다. 요금제는 무료인 Spark 그대로 둡니다.
2. **보안 → Authentication**에서 **시작하기**를 누르고, **로그인 방법** 탭에서 **Google**을 켭니다.
3. **보안 → Authentication → 설정 → 승인된 도메인**에 `<GitHub 아이디>.github.io`를 추가합니다.
4. **데이터베이스 및 스토리지 → Firestore**에서 데이터베이스를 만듭니다. Standard 버전, 위치는 `asia-northeast3 (서울)`, 모드는 프로덕션 모드로 고릅니다.
5. **Firestore → 규칙**에 [`firestore.rules`](firestore.rules)의 내용을 붙여 넣고, `OWNER_EMAIL`을 내 지메일 주소로 바꾼 뒤 게시합니다. 주소는 콘솔에만 적고 이 저장소에는 적지 않습니다.
6. **프로젝트 개요 → 앱 추가**에서 웹 앱(`</>`)을 등록하고, 화면에 나오는 `firebaseConfig` 값을 한 줄로 이어 `.env.production` 파일에 적습니다.

   ```
   VITE_FIREBASE_CONFIG={"apiKey":"…","authDomain":"…","projectId":"…","appId":"…"}
   ```

   이 값은 어느 프로젝트인지 알려 주는 이름표라 [공개되어도 됩니다](https://firebase.google.com/docs/projects/api-keys). 누가 읽을 수 있는지는 5번의 규칙이 정합니다. GitHub가 `Google API Key`를 찾았다는 알림을 보낼 수 있는데, 이 값이라면 그대로 두어도 됩니다.

### 4. 휴대폰에 설치

크롬으로 앱 주소를 열고 **⋮ → 홈 화면에 추가 → 설치**를 누릅니다. 설치해야 휴대폰의 공유 목록에 앱이 나옵니다.

예매 화면 공유가 생기기 전에 설치했다면 홈 화면에서 앱을 지우고 다시 추가합니다. 그대로 두어도 하루 이틀 안에 크롬이 [알아서 바꿉니다](https://web.dev/articles/manifest-updates).

## 고치고 확인하기

```bash
npm install
npm run dev            # 개발용으로 띄우기
npm test               # 단위 시험
npm run build          # 배포용 빌드
npm run build:preview  # 예시 기록이 든 미리보기 빌드 (dist-preview)
```

`npm run dev`로 띄운 뒤 `/dev/ocr.html`을 열면 영수증 사진에서 읽은 글자와 뽑아낸 값을 그대로 볼 수 있습니다.

| 위치 | 내용 |
| --- | --- |
| `.env` | 앱 이름 |
| `src/ui/` | 화면. `state.ts`가 열려 있는 탭과 창을 관리 |
| `src/data/` | 저장소. 휴대폰(`device.ts`)과 클라우드(`cloud.ts`)가 같은 방식으로 동작 |
| `src/receipt/` | 티켓 읽기. 글자 인식(`ocr.worker.ts`), 값 뽑기(`parse.ts`), 지점 이름(`theaters.ts`), 제목으로 영화 찾기(`film.ts`) |
| `public/share.js`, `src/lib/shared.ts` | 공유받은 사진. 앞의 파일이 받아 두고 앱을 열면 뒤의 파일이 꺼냄. 공유 목록에 나오게 하는 설정은 `vite.config.ts` |
| `src/ui/Story.tsx`, `src/ui/slides.tsx` | 연말 리캡. 앞의 파일이 장을 고르고 넘기며, 뒤의 파일에 장마다의 화면이 있음 |
| `src/lib/recap.ts` | 연말 리캡에 나오는 숫자 계산 |
| `src/images/draw.ts` | 저장하는 이미지(월말 결산, 연말 리캡) |
| `src/preview/` | 미리보기용 예시 기록과 직접 그린 포스터. 배포용 앱에는 들어가지 않음 |
| `public/ocr/` | 글자 인식 모델 |

## 출처

This product uses the TMDB API but is not endorsed or certified by TMDB. 쓰인 오픈소스와 라이선스는 [`public/licenses.txt`](public/licenses.txt)에 있습니다.
