# 북끄북끄 · Bookku Bookku

책을 읽고, 나만의 방식으로 끄적여요. 어린이를 위한 모바일 독서 기록 PWA입니다. [기능 명세](APP-SPEC.md), [서비스 요구](SERVICE-INTAKE.md), [확정 화면 디자인](screen/)을 기준으로 구현합니다.

## 로컬 실행

Node.js 22.13 이상인 22.x, npm 10.9.x와 Docker Compose를 사용합니다.

```sh
cp .env.example .env
npm ci
docker compose up -d --wait db
npm run db:migrate
npm run dev:full
```

브라우저에서 `http://localhost:5173` 또는 `http://127.0.0.1:5173`을 엽니다. 로그인 세션은 주소별로 저장됩니다. 기존 계정은 **이메일로 로그인**을 선택하세요. 새 계정은 **회원가입**을 눌러 표시 이름, 이메일, 비밀번호(8~128자)를 입력하세요. 가입하면 이메일이 채워진 로그인 화면으로 돌아옵니다. 루트의 `.bookku-mail/`에 생성된 최신 JSON의 `link`를 새 탭에서 열고 **이메일 확인하기**를 누른 다음, 원래 탭에서 비밀번호를 입력해 로그인하세요. 비밀번호를 잊었을 때도 같은 폴더에서 재설정 링크를 확인할 수 있습니다. 메일함에는 로컬 테스트용 일회성 링크가 들어 있으니 개발 계정만 사용하세요.

브라우저를 다시 열어도 최대 7일간 로그인 상태를 이어갑니다. **아이디 기억하기**를 체크하고 로그인하면 같은 브라우저의 다음 로그인에서 이메일이 자동으로 채워집니다. 체크를 해제하고 로그인하면 저장된 이메일을 지웁니다. 비밀번호는 브라우저 저장소에 기록하지 않습니다. 서버를 업데이트할 때는 `npm run db:migrate`로 세션 설정을 추가하세요.

### 소셜 로그인

사용할 제공자의 앱을 등록하고 서버 환경의 두 값을 모두 설정하세요. 카카오에서는 로그인을 활성화하고 클라이언트 시크릿을 켭니다. 네이버에서는 네이버 로그인 API와 웹 환경을 등록합니다. Google에서는 **웹 애플리케이션** 유형의 OAuth 클라이언트를 생성합니다.

| 제공자 | 서버 환경변수 | `APP_ORIGIN` 뒤에 붙일 콜백 경로 |
|---|---|---|
| [카카오](https://developers.kakao.com/docs/ko/kakaologin/prerequisite) | `KAKAO_REST_API_KEY`, `KAKAO_CLIENT_SECRET` | `/api/auth/kakao/callback` |
| [네이버](https://developers.naver.com/docs/login/api/api.md) | `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` | `/api/auth/naver/callback` |
| [Google](https://developers.google.com/identity/openid-connect/openid-connect) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `/api/auth/google/callback` |

1. 제공자 콘솔에 위 경로를 붙인 **전체 주소**를 리다이렉트 URI로 등록하세요. 예를 들어 `APP_ORIGIN=http://localhost:5173`이면 네이버 콜백은 `http://localhost:5173/api/auth/naver/callback`입니다. 운영에서는 `https://bookkbookk.netlify.app`을 사용합니다. 키와 시크릿은 운영 Express 환경에 둡니다.
2. `npm run db:migrate`로 스키마를 적용하고 `npm run dev:full`을 실행하세요. `APP_ORIGIN`과 동일한 주소에서 각 로그인 버튼을 테스트하세요. 제공자 앱이 테스트 상태라면 콘솔에서 허용한 테스트 계정으로 로그인하세요.
3. 처음에는 `users`에 계정이 생기고 제공자 회원 ID가 `social_identities`에 연결됩니다. 기존 계정 ID와 독서 기록은 그대로 유지됩니다. 같은 이메일을 가진 계정이나 서로 다른 제공자의 계정을 자동으로 합치지 않습니다. `REGISTRATION_ENABLED=false`에서는 기존 계정만 소셜 로그인할 수 있습니다.

네이버 개발자 센터의 **내 애플리케이션 → API 설정**에서 **네이버 로그인**을 선택하고 **PC 웹** 환경을 등록합니다. 로컬 서비스 URL은 `http://localhost:5173`, Callback URL은 `http://localhost:5173/api/auth/naver/callback`입니다. Netlify 운영에서는 서비스 URL에 `https://bookkbookk.netlify.app`, Callback URL에 `https://bookkbookk.netlify.app/api/auth/naver/callback`을 사용합니다. 개발 상태라면 콘솔에서 테스트 계정을 등록하세요. 첫 가입 때 표시 이름을 채우려면 제공 정보에 **별명**을 설정하세요. 사용자가 동의한 별명을 표시 이름으로 저장하고, 별명이 없으면 **네이버 독자**를 사용합니다. 이메일과 프로필 사진은 저장하지 않습니다. [네이버 웹 로그인 가이드](https://developers.naver.com/docs/login/web/web.md)

Google Cloud의 **Google Auth Platform → Clients**에서 **웹 애플리케이션** OAuth 클라이언트를 만들고 **승인된 리디렉션 URI**에 로컬 `http://localhost:5173/api/auth/google/callback`과 운영 `https://bookkbookk.netlify.app/api/auth/google/callback`을 등록합니다. OAuth 동의 화면은 **Branding**과 **Audience**에서 설정합니다. Google이 제공한 프로필 이름은 첫 가입 때만 저장합니다. 이름이 없으면 **Google 독자**를 사용합니다. [Google 웹 서버 OAuth 설정](https://developers.google.com/identity/protocols/oauth2/web-server)

카카오 닉네임을 처음 가입할 때 표시 이름으로 사용하려면 카카오 개발자 콘솔의 **카카오 로그인 → 동의항목 → 닉네임**을 설정하세요. 닉네임을 받을 수 없으면 **카카오 독자**를 사용합니다. 가입 뒤 표시 이름은 **마이페이지 → 프로필 수정**에서 관리합니다. [카카오 동의항목 안내](https://developers.kakao.com/docs/ko/kakaologin/prerequisite#consent-items)

### 개발 데이터베이스

개발 DB는 PostgreSQL `bookkbookk`입니다. 이전 스타터의 `starter_dev` 볼륨을 삭제하지 않고 별도 `bookku_db` 볼륨을 사용합니다. 이전 계정을 옮겨 쓰려면 그 DB를 가리키도록 환경을 지정해 마이그레이션을 적용할 수 있습니다. 0005 이전 계정은 기존 로그인 접근을 유지합니다. `docker compose down -v`는 현재 Compose 볼륨의 개발 데이터를 삭제합니다.

테이블 생성 SQL은 `backend/migrations/0001_users.sql`부터 `0005_account_and_reminders.sql`까지에 있습니다. `0006_simplify_bookku_schema.sql`은 기존 테이블 이름에서 `bookku_` 접두사를 제거하고, 독서 기록 날짜를 작성 시각의 한국 표준시 기준으로 계산합니다. 기존 날짜가 계산 결과와 다르면 마이그레이션이 중단됩니다. `0007_remove_app_table_prefix.sql`은 계정·세션·푸시 구독·마이그레이션 이력 테이블을 각각 `users`, `sessions`, `push_subscriptions`, `schema_migrations`로 변경합니다. 개발 DB에 전체 변경을 적용하려면 루트에서 `npm run db:migrate`를 실행하세요.

이미 PostgreSQL을 준비했다면 `backend/.env`에 `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`를 두고 `npm run db:migrate`, `npm run dev:full`를 실행하세요. `backend/.env`의 `DATABASE_URL`도 지원합니다. 셸이나 루트 `.env`에서 `DATABASE_URL`을 지정하면 그 주소가 우선합니다. `backend/.env`를 사용할 때는 루트 `.env`의 예제 주소를 비워 두세요.

## 샘플 책장

개발 DB 마이그레이션 후 `npm run db:seed`를 실행하면 `books-demo@example.invalid` 계정에 가상의 어린이책 6권과 삽화 표지가 저장됩니다. 최초 실행 시 출력된 비밀번호로 로그인해 **내 책장**을 여세요. 다시 실행하면 빠진 샘플 책만 추가합니다.

기존 계정에 추가하려면 `npm run db:seed -- 이메일주소`를 실행하세요.

## 환경변수

| 값 | 용도 |
|---|---|
| `API_PORT`, `WEB_PORT` | 개발 Express/Vite 포트. 기본 3000과 5173 |
| `DATABASE_URL`, `TEST_DATABASE_URL` | 개발 `bookkbookk`와 격리된 로컬 `starter_test` |
| `APP_ORIGIN` | 경로 없이 브라우저가 열 앱 출처. 메일 링크에 이 출처를 사용합니다. `dev:full`과 로컬 PM2 실행에서는 `WEB_PORT`의 `localhost`와 `127.0.0.1`도 요청 출처로 허용합니다. |
| `AUTH_ENABLED`, `REGISTRATION_ENABLED` | 인증과 공개 가입. 기본값은 활성화 |
| `KAKAO_REST_API_KEY`, `NAVER_CLIENT_ID`, `GOOGLE_CLIENT_ID` 및 각 `*_CLIENT_SECRET` | 소셜 로그인 서버 설정. 각 제공자의 두 값으로 활성화 |
| `SESSION_COOKIE_NAME`, `TRUST_PROXY_HOPS` | 세션 쿠키 이름과 신뢰하는 역방향 프록시 수. 프록시가 전달 헤더를 덮어쓸 때만 신뢰 범위를 설정 |
| `BOOKKU_MAIL_DIRECTORY` | 개발 전용 파일 메일함. 예시 경로는 백엔드 작업 디렉터리 기준 `../.bookku-mail` |
| `BOOKKU_SENDMAIL_PATH`, `BOOKKU_MAIL_FROM` | 메일 전송을 위한 sendmail 호환 프로그램의 절대 경로와 발신 주소. 운영에서 파일 메일함 대신 사용 |
| `PUSH_ENABLED`, `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web Push 활성화와 VAPID 설정. 기본은 비활성화 |
| `PUSH_REMINDERS_ENABLED` | 15분 주기의 미접속 알림 작업. 기본은 비활성화. 실제 발송에는 Web Push 설정도 필요 |

## 화면과 데이터

- 앱 기본 글꼴은 강원특별자치도교육청의 강원교육모두체입니다. 앱의 기본 글씨는 Bold(700)를 사용합니다. 글꼴은 [눈누에서 제공하는 웹폰트](https://noonnu.cc/font_page/802)로 불러오며, 웹폰트에 연결할 수 없으면 시스템 글꼴을 사용합니다. 사용 조건은 [강원교육 서체 안내](https://www.gwe.go.kr/main/content.do?key=m2307211207715)에서 확인할 수 있습니다.
- 공통 글자 크기는 `frontend/src/styles.css`에서 관리합니다. 페이지 제목은 24px을 기준으로 간판 공간에 맞춰 22~28px, 팝업 제목은 20px, 섹션 제목과 주요 버튼은 18px, 본문·입력·일반 버튼은 16px, 보조 정보와 하단 메뉴는 14px을 사용합니다.
- 하단 메뉴는 북카페, 내 책장, 기록하기, 꾸미기, 내 기록입니다. 홈과 하단 메뉴에서 책 선택 모달을 열 수 있고, 등록한 책이 없으면 첫 책 등록으로 이어집니다. 책을 고르면 글을 쓰고 그림을 그릴 수 있는 독서 감상 페이지로 이동하며, 이 페이지에서 하단 메뉴를 사용할 수 있습니다.
- 하단 메뉴의 첫 화면에서 책 상세, 그림 그리기, 상점처럼 한 단계 더 들어가면 **‹ 뒤로**로 직전 화면에 돌아갈 수 있습니다.
- 북카페나 내 책장에서 책을 누르면 책 이야기 모달이 열립니다. 표지와 독서 진척도, 독서감상을 확인할 수 있습니다. 진행 바를 마우스나 손가락으로 움직이면 **페이지** 값이 바로 바뀌고, 놓으면 선택한 쪽수가 자동 저장됩니다. 달력에서 **시작일·종료일**을 고르거나 쪽수를 직접 입력하고 **− / ＋**로 조절할 수도 있습니다. 마지막 쪽에 도달하거나 **완독**을 누르면 완독으로 표시됩니다.
- 책 제목과 글쓴이 아래의 **좋아요**를 눌러 좋아요를 설정할 수 있습니다.
- **한줄평 남기기** 또는 저장된 한줄평을 누르면 같은 카드 안에서 1~5점의 별점과 최대 240자의 한줄평을 입력할 수 있습니다. **저장**으로 변경 사항을 저장하고, **취소**로 편집을 닫을 수 있습니다.
- 저장된 한줄평 띠지의 점 세 개 메뉴에서 **수정**하거나 한줄평과 별점을 함께 **삭제**할 수 있습니다.
- 한줄평과 별점 편집은 대표책장에 꽂힌 책에서만 표시됩니다. 새 띠지의 색은 밤색, 숲색, 버건디, 청록색 중 무작위로 정해집니다. 추천사가 있는 책은 북카페 대표책장의 표지에도 상세 화면과 같은 색의 얇은 띠지를 두릅니다.
- 책 상세에서 **감상 추가하기**를 열면 생각 노트에 글을 쓰고 사진, 그림, 기분을 추가할 수 있습니다. 본문에 `#책추천`처럼 해시태그를 쓰면 생각 노트에 저장되고 책 이야기의 감상 카드 하단에도 표시됩니다. 이전에 저장한 글귀는 책 이야기와 내 기록에서 확인할 수 있습니다. 감상 카드 오른쪽 위 **⋮** 메뉴에서 **수정하기**와 **삭제하기**를 선택할 수 있습니다. 감상을 삭제해도 함께 저장한 쪽수는 남습니다. 책 정보 카드의 진행률 슬라이더에서 전체 쪽수와 읽은 쪽수를 확인할 수 있습니다. 슬라이더를 움직이거나 **페이지**에 숫자를 입력하고 **− / +** 버튼으로 조절할 수 있습니다. 날짜와 쪽수 변경은 독서 일기와 함께 저장됩니다. 작성한 내용은 **독서 일기 저장하기**로 저장합니다.
- 홈에서 현재 성장 단계와 보유 코인을 확인할 수 있습니다. 홈 중앙의 추천 책장에서는 **대표책추가** 받침을 눌러 두 줄에 걸쳐 대표 책을 최대 6권까지 지정할 수 있습니다. 기존 DB에는 `npm run db:migrate`로 4~6번 자리를 추가하세요. 추천 책장 양옆에는 완독 책장이 하나씩 있습니다. 좌우로 스와이프하거나 이동하려는 쪽의 화살표를 눌러 책장을 넘길 수 있습니다. 완독한 책은 완독 순서대로 첫째 줄부터 꽂힙니다. 다음 책의 책등이 들어갈 공간이 부족하면 아래 줄로 넘어가고, 셋째 줄까지 차면 다음 책장을 채웁니다. 책등에는 표지 이미지의 일부와 제목이 표시되고, 표지를 불러올 수 없으면 기본 색상이 표시됩니다. 1번은 오른쪽, 2번은 왼쪽이며 이후 책장은 오른쪽과 왼쪽 바깥으로 번갈아 추가됩니다. 대표 책에 포함된 완독 도서도 꽂히며, 완독 화면에는 표시 이름과 함께 **완독도서들** 간판과 **완독책장 1/2** 형식의 위치가 표시됩니다. 완독 화면에서는 책장 조명과 설치한 조명 소품을 숨깁니다. 지정한 자리 오른쪽 위의 둥근 수정 버튼으로 책을 바꾸거나, 선택 창 아래의 **이 자리 비우기**를 눌러 자리를 비울 수 있습니다. 책장의 자리를 비워도 책과 독서 기록은 내 책장에 남습니다. 홈 오른쪽 위의 톱니바퀴 아이콘을 누르면 마이페이지가 열립니다. 마이페이지에서 누적 독서 통계와 독서 기록을 확인할 수 있습니다. **프로필 수정** 하단 시트에서 이메일을 확인하고 닉네임과 비밀번호를 변경할 수 있습니다. 새 비밀번호는 숫자와 특수문자를 포함한 8~128자여야 합니다. 닉네임만 바꾸려면 비밀번호 두 칸을 비우고 **변경하기**를 누르세요. **테마 설정**을 누르면 화면 아래에서 **화면 모드**가 열립니다. 시스템 설정, 밝게, 어둡게 중 하나를 선택하고 **저장**을 누르면 적용됩니다. 마이페이지 메뉴에서 **로그아웃**할 수 있습니다. 푸시 기능이 활성화된 경우 **알림** 메뉴도 표시됩니다. **고객센터에 메일 보내기**에서 **메일 앱 열기**를 누르면 받는 사람과 제목이 채워진 작성 화면이 열립니다. **주소 복사**로 원하는 메일 서비스에서 작성할 수도 있습니다. 책 상세에서 좋아요를 누른 책은 마이페이지에서 모아볼 수 있습니다. 독서 기록에 남긴 글귀는 원래 기록에서 볼 수 있습니다.
- 홈 추천 책장 왼쪽 위의 **지난 전시**에서 이전 전시를 확인할 수 있습니다. 전시 중인 책을 교체하거나 빼거나 위치를 옮기면 직전 전시의 책 제목과 기존에 저장한 추천 이유가 **지난 전시**에 자동으로 남습니다.
- 한 기록에 마지막으로 읽은 쪽, 글, 그림, 사진, 감정 스티커를 자유롭게 조합할 수 있습니다. 같은 책의 앞뒤 기록 사이에서 쪽수를 수정하면 이후에 새로 읽은 쪽수도 재계산합니다. 현재 버전의 진행률은 책 한 권당 한 번의 읽기 흐름을 지원합니다.
- 내 기록에서 월간 달력의 날짜를 선택하면 해당 날짜의 독서 기록을 볼 수 있습니다. 페이지 맨 위에서 월별 출석·쪽수·완독 수를 확인할 수 있습니다.
- 코인은 한국 시간 기준 하루 첫 독서 10개, 새로 읽은 10쪽당 1개(하루 최대 5개), 하루 첫 감상 5개, 첫 완독 10개(하루 최대 2권)를 지급합니다. 생각 노트·글귀·그림·사진이 감상일에 포함됩니다. 도서 검색에서 ISBN이 있는 책을 고르면 같은 ISBN으로 등록된 책을 안내합니다. 기록 수정으로 이미 받은 코인과 가구는 유지되며 이전 날짜의 수정은 오늘 코인을 발생시키지 않습니다. 개발 DB의 새 기능은 루트에서 `npm run db:migrate`를 실행해 적용합니다.
- 성장 단계 기준은 누적 독서일·감상일 각각 3·1일, 7·3일, 15·6일, 30·12일, 60·24일입니다. 기존 출석 단계와 달성한 성장 단계는 보존됩니다. 출석 선물은 누적 독서일 기준으로 계속 지급합니다.
- 꾸미기 상점과 내 가구 미리보기는 같은 상품 이미지를 사용합니다. 별빛 책장과 보라 책장은 각각 `screen/decorate/bookshelf/`의 `mint`, `purple` 이미지를 사용합니다. 꾸미기 미리보기와 홈 추천도서는 `01.png`로 끝나는 파일을, 상점과 홈 완독 책장은 `02.png`로 끝나는 파일을 사용합니다. 보라 책장은 180코인으로 구매할 수 있습니다. 상점의 기본·파랑·분홍 책장은 각각 `basic02.png`, `blue02.png`, `pink02.png`를 사용합니다. `screen/decorate/`의 원본은 상품과 화면 요소에 쓰입니다. 기존 개발 DB에서 새 상품을 표시하려면 루트에서 `npm run db:migrate`를 실행한 뒤 상점을 새로고침하세요. 추가 상품별 원본 경로는 `backend/migrations/0009_expand_furniture_catalog.sql`과 `backend/migrations/0010_add_garden_signboard.sql`에 기록되어 있습니다. `character/`의 분홍 곰은 기본 곰돌이 장식이며 나머지 7종은 캐릭터 탭의 별도 상품입니다.

- **꾸미기 → 벽지**는 `screen/decorate/background/`의 기본·꽃무늬·초록·민트·보라·무지개·하늘색 이미지 7종을 사용합니다. 루트에서 `npm run db:migrate`를 실행하면 기존 벽지 보유 및 배치 상태를 유지하면서 새 이미지와 상품 목록을 적용합니다. 기본 벽지는 무료이며 나머지는 꾸미기 상점에서 90코인으로 구매할 수 있습니다.
- 조명과 화분은 꾸미기에서 직접 배치하면 표시됩니다. 새 북카페와 **원상복구**한 미리보기에서는 두 가구가 비어 있습니다. 기존 개발 DB에 `npm run db:migrate`를 적용하면 이전에 무료로 받은 기본 조명과 화분을 한 번 숨깁니다. 내 가구에서 다시 선택하면 저장된 위치와 크기로 배치할 수 있습니다.

  | 적용 위치 | 원본 |
  | --- | --- |
  | 상점 배너 | `screen/decorate/home/baner.png` |
  | 꾸미기 버튼, 벽지 탭 | `screen/decorate/home/{brush,background}.png` |
  | 원목·민트 구름·무지개·별빛 책장 | `screen/decorate/bookshelf/{basic01,mint-bookshelf,rainbow,purple}.png` |
  | 딸기 핑크 책장, 코인 | 기존 `shelf-pink.webp`, `home-icon-coin.webp` |
  | 소파, 화분, 조명 | `screen/decorate/home/{sofa,pot,light}.png`, `screen/decorate/sofa/mint.png`, `screen/decorate/etc/light.png` |
  | 클래식 소파, 노란 소파 | `screen/decorate/sofa/{basic,yellow}.png` |
  | 원목 테이블, 꿀빛 테이블 | `screen/decorate/table/{basic,wood}.png` |
  | 다과 테이블 | 기존 `catalog/table-classic.webp` |
  | 바닥, 러그, 곰돌이 장식 | `screen/decorate/floor/wood-floor.png`, `home/rug.png`, `rug/cloud-rug.png`, `character/pink-bear.png` |
  | 상품 제목 양옆 잎사귀와 출석 보상 배지 | `screen/decorate/home/{leaf,leaf2}.png` |
  | 별 장식, 출석 보상 표시 | `screen/icon/star.png` |

  작은 초록 화분과 따뜻한 조명은 각각 60코인으로 구매할 수 있으며 기본 배치에서 제외됩니다. 기존에 저장해 둔 배치는 유지됩니다. 조명은 소품 탭에서 고를 수 있으며 한 번에 소품 하나를 배치합니다. 기존에 조명과 소품을 함께 배치했다면 저장된 소품을 우선 적용합니다. 장미 화분과 별빛 조명은 기본 이미지를 색상 보정해서 사용하고, 크림·분홍 벽지는 상품 색상으로 줄무늬를 그립니다. `/decorate`에서 가구를 배치합니다. **상점**을 누르면 `/decorate/shop`에서 가구를 구매할 수 있고, 보유 상품의 **미리보기**를 누르면 선택한 가구와 함께 꾸미기 화면이 열립니다.

  꾸미기에서 보유 가구를 누르면 체크 표시와 함께 미리보기에 표시되며, 다시 누르면 배치가 해제됩니다. 책장·어닝·간판은 정해진 위치에 표시됩니다. 미리보기는 어닝·간판이 있는 상단 영역과 책장·벽지·가구가 있는 방 영역으로 나뉩니다. 방 영역과 홈은 같은 종횡비와 배치 기준을 사용하고, 홈에서는 어닝과 간판이 페이지 상단에 표시됩니다. 다른 가구는 미리보기에서 이미지를 눌러 선택한 뒤 드래그하거나 방향키로 옮길 수 있습니다. 선택한 가구의 오른쪽 아래 손잡이를 끌어 크기를 바꾸고, 오른쪽 위 × 버튼으로 배치에서 제거할 수 있습니다. 기본 배치에서 소파는 113%, 테이블은 100%, 캐릭터는 104% 크기로 표시됩니다. 크기 조절의 100%는 각 가구의 기준 크기입니다. 벽지·바닥·배경은 해당 탭을 선택한 뒤 미리보기를 드래그해 조정합니다. 탭을 바꿔도 편집 내용이 유지되며, 미리보기 하단의 **지금 모습 저장하기**를 누르면 전체 변경이 홈에 한 번에 적용됩니다. 미리보기 왼쪽 상단의 **원상복구**는 기본 배치를 미리 보여주며, 저장하면 홈에도 적용됩니다. 기본 배치에는 화분과 조명이 없으며, 보유한 화분과 조명은 꾸미기에서 배치할 수 있습니다. 기존 개발 DB에 `npm run db:migrate`를 적용하면 예전에 무료로 제공된 기본 화분과 조명 중 기본 위치와 크기로 저장된 배치가 한 번 정리됩니다. 구매한 가구와 위치나 크기를 조정한 배치는 유지됩니다.

- 캔버스 그림과 사진은 인증이 필요한 PostgreSQL 데이터로 저장합니다. 브라우저에서 사진을 축소·변환하고 서버는 허용한 이미지 형식을 판별해 메타데이터를 제거합니다. JPEG와 PNG를 지원하고, 그 외 형식은 기기 브라우저가 열 수 있으면 JPEG로 변환합니다.
- 이메일 인증 링크는 24시간, 비밀번호 재설정 링크는 1시간 동안 유효합니다. 발급한 링크는 한 번 사용할 수 있습니다. 재설정하면 기존 세션이 종료됩니다. 관리자 모드는 `npm run db:promote-admin -- 이메일주소`로 지정한 계정의 설정에서 열립니다. 빈 책장·완독·출석·알림 예시는 합성 데이터를 씁니다.
- 독서 기록과 사진은 서비스 워커 캐시에 기록하지 않습니다. 연결이 끊긴 상태에서 저장을 다시 시도할 수 있고, 오프라인에서 새로 이동하면 연결 안내가 표시됩니다.

## 알림과 PWA

로그인한 앱이 화면에 보일 때 활동 시각을 갱신합니다. 마지막 활동에서 3일·7일·14일·30일이 지나면 각 단계에 한 번씩 **구독한 기기**에 알립니다. 작업이 밀렸다면 현재 시점에 해당하는 단계만 처리합니다. 재방문하면 미접속 기간을 다시 계산하고, 세션이 자연 만료돼도 알림 구독은 유지됩니다. 로그아웃, 구독 해제, 비밀번호 재설정 시 해당 구독을 정리합니다. 푸시 서비스가 만료로 응답한 주소도 제거합니다. 발송 결과를 확정할 수 없는 요청의 같은 단계는 중복을 피하기 위해 자동 재발송하지 않습니다.

PWA는 `npm run build`의 결과물에 포함됩니다. 운영 실행은 `npm run start:production`을 사용하며 Express가 빌드 결과와 API를 함께 제공합니다. 운영 환경에서는 HTTPS `APP_ORIGIN`과 별도의 DB 자격 증명이 필요합니다. 공개 가입을 켜려면 로컬 메일함을 해제하고 메일 전송 프로그램을 연결합니다. 푸시를 활성화할 때는 `npm run push:keys`로 만든 VAPID 키를 환경에서 관리합니다. iPhone의 알림은 홈 화면에 추가한 앱에서 검수합니다. 로컬 검증에서는 파일 메일함과 모의 푸시를 사용합니다. [WebKit 홈 화면 웹 앱 안내](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

### Netlify 웹과 Google Play TWA

Play Console의 개인정보처리방침 URL은 Netlify에 반영된 뒤 `https://bookkbookk.netlify.app/privacy.html`을 사용합니다. 페이지 원본은 `frontend/public/privacy.html`입니다. 게시 전 실제 운영 환경의 외부 처리 업체, 보유 기간, 삭제 요청 처리 절차를 확인하고 필요하면 방침을 갱신합니다.

1. Netlify에 저장소를 연결합니다. 루트의 `netlify.toml`이 `npm run build:netlify`와 게시 경로 `frontend/dist`를 설정합니다. Netlify 프로덕션의 빌드 환경변수 `NETLIFY_API_ORIGIN`에 별도로 운영하는 Express의 HTTPS 주소를 입력합니다. 이 값이 비어 있으면 프로덕션 빌드는 실패합니다. Express의 `APP_ORIGIN`에는 최종 Netlify 웹 주소를 설정합니다. 배포 후 같은 웹 주소에서 `/manifest.webmanifest`가 열리고 `/api/ready`가 HTTP 200과 `{"status":"ready"}`를 반환하는지 확인한 뒤, 로그인과 기록 저장을 검수합니다.
2. 저장소 루트에서 아래 명령을 실행합니다. 예시 주소를 실제 웹 주소로 바꾸고, 초기화 중에 표시되는 Android 패키지 ID를 확인합니다. 첫 업로드 전에 고유한 패키지 ID를 정하고 이후 업데이트에서도 동일한 ID와 업로드 키를 사용합니다. 업로드 키와 암호는 안전한 곳에 백업합니다. 생성된 Android 프로젝트는 로컬 `android/`에 저장됩니다.

   ```sh
   npm run twa:init -- --manifest=https://YOUR-SITE.netlify.app/manifest.webmanifest
   npm run twa:build
   ```

3. `android/app-release-bundle.aab`를 Play Console 내부 테스트에 올립니다. Play Console의 **앱 무결성**에서 제공하는 Digital Asset Links JSON을 `frontend/public/.well-known/assetlinks.json`에 저장하고 Netlify에 반영합니다. JSON에는 실제 Android 패키지 ID와 Google Play **앱 서명 키 인증서**의 SHA-256 지문이 들어갑니다.
4. `https://YOUR-SITE.netlify.app/.well-known/assetlinks.json`이 리디렉션 없이 JSON으로 응답하는지 확인합니다. Play 내부 테스트에서 설치한 앱을 열어 주소창이 사라지고 로그인과 기록 저장이 작동하는지 확인합니다.

[Bubblewrap 공식 가이드](https://developer.chrome.com/docs/android/trusted-web-activity/quick-start)

## 검증

```sh
npm run lint
npm run typecheck
npm run build
docker compose --profile test up -d --wait test-db
npm run db:migrate:test
npm test
```

DB 검증은 격리된 로컬 `starter_test`에서만 실행합니다. 브라우저 테스트 중 회원가입과 기록을 저장할 때는 위 테스트 DB를 준비한 뒤 별도 터미널에서 테스트 전용 앱을 엽니다. 기본 개발 앱이 같은 포트에서 실행 중이면 먼저 종료하세요.

```sh
BOOKKU_MAIL_DIRECTORY="$(mktemp -d /tmp/bookku-e2e-mail.XXXXXX)"
printf '테스트 메일함 %s\n' "$BOOKKU_MAIL_DIRECTORY"
DATABASE_URL=postgresql://starter:local-test-only@127.0.0.1:5434/starter_test \
  BOOKKU_MAIL_DIRECTORY="$BOOKKU_MAIL_DIRECTORY" npm run dev:full
```

```sh
E2E_URL=http://127.0.0.1:5173 E2E_AUTH=1 \
  E2E_MAIL_DIRECTORY="/tmp/bookku-e2e-mail.위에서_출력한_경로" npm run test:e2e
```

카카오 취소 흐름의 브라우저 테스트는 앱에 테스트용 카카오 키와 시크릿을 설정하고 `E2E_KAKAO=1 npm run test:e2e -- tests/starter.spec.ts -g "Kakao login"`으로 실행합니다. 카카오 인증 화면은 테스트에서 모의 응답으로 대체합니다.

빌드 결과를 검증할 때는 빌드된 앱 인스턴스에 `E2E_URL`을 맞추고 `E2E_PRODUCTION=1`을 설정합니다. 시스템 Chromium을 사용하려면 `E2E_CHROME`에 실행 경로를 지정합니다. iPhone Safari와 Android Chrome 실기기에서는 책 등록, 그림 도구, 사진 첨부, 모바일 키보드가 열린 상태의 저장, 기록 수정, 홈 화면 추가를 직접 확인합니다.

## 주요 코드

- `frontend/src/routes.tsx`는 화면 경로를, `BookkuLayout.tsx`는 페이지별 제목과 공통 상단 어닝·간판 및 하단 메뉴를 관리합니다. `bookku.css`는 공통 디자인을, `Cafe.tsx`와 `cafe-home.css`는 북카페 홈을 구현합니다. 홈은 `screen/decorate/`와 `screen/nav/`에서 가져온 개별 에셋을 `assets/bookku/room/`에 WebP로 저장해 조합합니다.
- `backend/src/bookku.ts`는 책·기록·첨부·출석·꾸미기 API, `auth.ts`와 `mail.ts`는 인증과 이메일, `push.ts`와 `reminders.ts`는 구독과 미접속 알림입니다.
- `backend/migrations/`는 추가 적용 SQL입니다. `npm run db:create -- 이름`으로 새 마이그레이션을 만들고 `npm run db:migrate`로 적용합니다.

## PM2 상시 실행

기존 사용자 PM2 부팅 서비스가 활성화된 컴퓨터에서는 다음 명령으로 백엔드를 등록합니다. 백엔드는 로컬 3300번 포트를 사용합니다.

```sh
npm run db:migrate
npm run build -w backend
pm2 start ecosystem.config.cjs --only bookkbookk-backend
pm2 save
curl -fsS http://127.0.0.1:3300/api/ready
```

PM2 백엔드가 실행 중이면 프로젝트 루트나 `frontend/`에서 `npm run dev`로 Vite만 켭니다. Vite는 기본으로 PM2 백엔드의 3300번 포트에 연결합니다. 백엔드와 Vite를 함께 띄우는 개발 환경에서는 루트에서 `npm run dev:full`을 사용합니다. 한줄평처럼 새 API와 DB 변경이 포함된 업데이트는 루트에서 `npm run db:migrate && npm run build -w backend && pm2 restart bookkbookk-backend`를 실행해 반영합니다.

### 북끄북끄 전용 Cloudflare Tunnel로 운영 API 연결

북끄북끄의 운영 백엔드는 PM2의 `bookkbookk-production`으로 실행합니다. 로컬 포트는 `5003`, `APP_ORIGIN`은 `https://bookkbookk.netlify.app`입니다. 운영 DB 연결 정보는 루트 `.env`의 `DATABASE_URL` 또는 `backend/.env`에 설정합니다. 이메일 확인과 비밀번호 재설정에는 운영 메일 설정이 필요합니다.

```sh
NODE_ENV=production npm run db:migrate
npm run build
pm2 start ecosystem.config.cjs --only bookkbookk-production
curl -fsS http://127.0.0.1:5003/api/ready
```

로컬 관리 방식으로 북끄북끄 전용 터널 `bookkbookk`를 생성합니다. 이 터널의 UUID와 서버에 저장된 전용 자격 증명 파일 경로를 `~/.cloudflared/bookkbookk.yml`에 지정하고, 아래 `ingress` 목록을 사용합니다.

```yaml
ingress:
  - hostname: api-bookku.usagain.work
    path: "^/api/"
    service: http://127.0.0.1:5003
  - service: http_status:404
```

`api-bookku.usagain.work`의 DNS 경로를 `bookkbookk` 터널로 연결하고 터널을 PM2로 실행합니다.

```sh
pm2 start ecosystem.config.cjs --only bookkbookk-tunnel
pm2 save
```

`https://api-bookku.usagain.work/api/ready`가 HTTP 200을 반환하면 Netlify 운영 빌드에 `NETLIFY_API_ORIGIN=https://api-bookku.usagain.work`를 설정합니다. 새 빌드가 게시된 후 `https://bookkbookk.netlify.app/api/ready`와 이메일 로그인을 확인합니다.

## 버튼 디자인

일반 버튼은 최소 44px, 화면의 주요 행동은 최소 48px입니다. 이전·다음, 도움말, 토스트 닫기 같은 독립 아이콘 버튼은 44×44px을 기준으로 합니다. 모달 닫기 버튼은 기존 바텀시트 디자인인 1.8rem 크기의 연한 베이지 원형 버튼을 공통으로 사용합니다. 두 줄 이상 필요한 문구는 버튼 높이를 늘립니다. 확인 모달의 취소와 확인은 같은 48px 높이로 맞춥니다.

| 유형 | 디자인 | 사용 기준 |
| --- | --- | --- |
| 주요 행동 | 테라코타 그라데이션 `#a94030`, 밝은 글자, 둥근 사각형, 얕은 그림자 | 저장, 등록, 제출, 로그인, 업데이트, 최종 확인 |
| 보조 행동 | 크림색 `#fff5e6`, 갈색 글자와 테두리 | 취소, 뒤로, 검색, 미리보기, 첨부, 로그아웃 |
| 선택 | 작은 글자의 둥근 칩, 선택 시 살구색 `#ffdfce`와 진한 테두리 | 책 상태 필터와 켜고 끄는 항목. 선택 상태는 `aria-pressed`로 전달 |
| 위험 행동 | 빨간 테두리와 글자 `#b91c1c` | 그림 전체 지우기, 삭제 확인처럼 내용을 제거하는 행동 |
| 텍스트 행동 | 투명 배경, 밑줄 | 다시 확인, 탈퇴 안내 같은 문맥 안의 낮은 우선순위 행동 |

React 동작 버튼은 `ui.tsx`의 `Button`과 `variant`를 사용합니다. 화면 이동은 `Link`에 `action-button`을 적용하고 주요 이동에는 `action-primary`를 추가합니다. 기존 `bk-button`은 너비 100%의 주요 버튼, `bk-chip`은 보조·선택 칩으로 같은 디자인 값을 사용합니다. 처리 중에는 중복 실행을 막고 상태를 전달합니다. 키보드 포커스는 외곽선으로 표시합니다.

| 화면 | 조사한 버튼과 적용 기준 |
| --- | --- |
| 북카페 | 오늘도 책 읽기는 사용자 선택 외형을 사용하는 주요 링크. 책받침의 대표책추가 또는 교체 아이콘을 눌러 책 한 권을 고르면 그 자리에 저장되고 창이 닫힙니다. 설정과 책장 넘기기는 아이콘, 빈 책 칸과 책 표지는 일러스트형 선택 영역 |
| 내 책장·책 이야기 | 독서 상태는 선택 칩, 책장 넘기기는 아이콘. 날짜·쪽수 입력란에서 날짜와 쪽수를 자동 저장하고 완독 처리. 감상 추가·기록 편집은 보조. 즐겨찾기는 선택 칩, 사진 확대는 사진 영역 자체 |
| 책 등록·검색·선택 | 책 등록은 주요 버튼, 검색·더 보기·표지 지우기는 보조. 검색 결과와 책 목록은 행 전체로 선택. 독서 상태 선택은 칩 |
| 독서 기록·그림 | 기록 저장·그림 첨부 완료는 주요 버튼. 사진·그림 추가와 파일 불러오기는 보조. 쪽수 조절, 사진 지우기, 그림 편집, 실행 취소·다시 실행은 아이콘. 전체 지우기는 위험 버튼. 감정·도구·색상·스티커는 고유한 선택 UI |
| 카페 꾸미기·상점 | 저장에는 사용자 선택 버튼 외형을 적용. 가구 종류·배치는 이미지 선택 UI. 구매 요청·미리보기·꾸미기로 이동은 보조, 구매 확정은 주요 버튼. 배치 중 제거·크기 조절은 작업 영역의 조작점 |
| 독서 일기 | 기록하러 가기는 주요 링크. 오늘로는 보조 버튼. 월 이동은 아이콘, 날짜는 달력 셀을 사용 |
| 로그인·회원가입·이메일·계정 | 폼 제출은 주요 버튼. 소셜 로그인은 제공자 아이콘과 함께 표시. 로그인 첫 화면의 체험하기와 회원가입, 로그인 모달의 비밀번호 찾기와 회원가입 이동은 밑줄 텍스트. 기타 계정 이동과 로그아웃은 보조, 비밀번호 보기는 아이콘, 탈퇴 안내는 텍스트 |
| 마이페이지·공통 | 마이페이지 메뉴는 행 전체, 하단 메뉴는 내비게이션. 알림·PWA·개발 메뉴에서 실행과 확인은 주요 버튼, 취소·구독 해제는 보조. 모달 닫기와 토스트 닫기는 아이콘 |

달력 셀, 색상표, 가구 조작점처럼 배치나 외형에 의미가 있는 컨트롤은 영역별 크기를 유지합니다.

## 앱 공통 모달

`useFeedback()`의 `showAlert({ title, message })`로 오류를 안내하고, `showSuccess({ title, message })`로 완료를 알립니다. `await askConfirm({ title, message })`가 `true`일 때만 작업을 진행합니다. `message`와 확인 버튼 문구를 바꾸는 `confirmText`는 생략할 수 있습니다.

`npm run dev` 실행 후 `/dev/components`의 알림창, 확인창, 완료창에서 세 모달을 확인할 수 있습니다.

짧은 안내에는 `<Overlay size="small">`로 책 아이콘과 분홍 밑줄이 있는 모달을 표시합니다. 안내 문구는 `description`에, 주요 버튼은 `footer`에 넣고 버튼에 `overlay-small-action` 클래스를 적용합니다. 등록한 책이 없는 계정으로 로그인한 뒤 **기록하기**에서 확인할 수 있습니다.

내용이 긴 화면에는 `<Overlay size="large">`를 사용합니다. 본문이 길면 본문만 스크롤되고, `footer`에 넣은 버튼은 하단에 표시됩니다. 주요 버튼에는 `bk-button overlay-large-action` 클래스를 함께 적용합니다. 로그인 후 내 책장의 빈 칸을 누르면 새 책 등록 모달에서 이 디자인을 확인할 수 있습니다.

### 책 제목·ISBN 검색

[국립중앙도서관 Open API](https://www.nl.go.kr/NL/contents/N31101010000.do)에서 ISBN 서지정보 인증키를 발급받아 서버의 `NLK_ISBN_API_KEY`로 설정하세요. 로컬에서는 루트 `.env`에 추가한 뒤 `npm run db:migrate`와 `npm run dev:full`을 실행합니다. 로그인 후 `내 책장 → 새 책 등록`에서 제목이나 ISBN을 검색하고 판본을 선택하면 등록 폼이 채워집니다. 전체 쪽수가 누락되면 비워둔 채 등록하거나 직접 입력할 수 있습니다. 전체 쪽수 없이 등록한 책도 마지막으로 읽은 쪽과 감상을 기록할 수 있습니다. 표지는 도서관이 제공하는 HTTPS 주소로 표시되며, 표지가 없으면 직접 업로드하거나 기본 표지를 사용할 수 있습니다. 인증키가 없어도 직접 등록할 수 있습니다.
