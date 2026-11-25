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
| `SESSION_COOKIE_NAME`, `TRUST_PROXY_HOPS` | 세션 쿠키 이름과 신뢰하는 역방향 프록시 수. 프록시가 전달 헤더를 덮어쓸 때만 신뢰 범위를 설정 |
| `BOOKKU_MAIL_DIRECTORY` | 개발 전용 파일 메일함. 예시 경로는 백엔드 작업 디렉터리 기준 `../.bookku-mail` |
| `BOOKKU_SENDMAIL_PATH`, `BOOKKU_MAIL_FROM` | 메일 전송을 위한 sendmail 호환 프로그램의 절대 경로와 발신 주소. 운영에서 파일 메일함 대신 사용 |
| `PUSH_ENABLED`, `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web Push 활성화와 VAPID 설정. 기본은 비활성화 |
| `PUSH_REMINDERS_ENABLED` | 15분 주기의 미접속 알림 작업. 기본은 비활성화. 실제 발송에는 Web Push 설정도 필요 |

## 화면과 데이터

- 앱 기본 글꼴은 강원특별자치도교육청의 강원교육모두체입니다. 앱의 기본 글씨는 Bold(700)를 사용합니다. 글꼴은 [눈누에서 제공하는 웹폰트](https://noonnu.cc/font_page/802)로 불러오며, 웹폰트에 연결할 수 없으면 시스템 글꼴을 사용합니다. 사용 조건은 [강원교육 서체 안내](https://www.gwe.go.kr/main/content.do?key=m2307211207715)에서 확인할 수 있습니다.
- 하단 메뉴는 북카페, 내 책장, 기록하기, 꾸미기, 내 기록입니다. 홈과 하단 메뉴에서 책 선택 모달을 열 수 있고, 등록한 책이 없으면 첫 책 등록으로 이어집니다. 책을 고르면 글을 쓰고 그림을 그릴 수 있는 독서 감상 페이지로 이동하며, 이 페이지에서 하단 메뉴를 사용할 수 있습니다.
- 책 상세에서 **독서 감상 남기기**를 열면 생각 노트에 글을 쓰고 사진과 그림을 덧붙이거나 기분을 고를 수 있습니다. 책 정보 카드에서 전체 쪽수를 확인하고, **오늘 마지막으로 읽은 쪽**에 숫자를 입력하거나 **− / +** 버튼으로 조절할 수 있습니다. 작성한 내용은 **독서 일기 저장하기**로 저장합니다.
- 홈 책장 윗단에는 직접 고른 대표 책 3권, 아랫단에는 나머지 책이 최근 기록 순으로 한 번에 3권씩 표시됩니다. 표지를 누르면 책 상세가 열립니다. 홈 오른쪽 위의 톱니바퀴 아이콘을 누르면 마이페이지가 열립니다. 마이페이지에서 프로필과 앱 설정을 확인하고, **내 계정**에서 표시 이름과 비밀번호를 변경하거나 로그아웃할 수 있습니다.
- 한 기록에 마지막으로 읽은 쪽, 글, 그림, 사진, 감정 스티커를 자유롭게 조합할 수 있습니다. 같은 책의 앞뒤 기록 사이에서 쪽수를 수정하면 이후에 새로 읽은 쪽수도 재계산합니다. 현재 버전의 진행률은 책 한 권당 한 번의 읽기 흐름을 지원합니다.
- 내 기록에서 날짜별 독서 기록과 전체 일기를 볼 수 있습니다. 월별 읽은 쪽수와 출석을 확인하고, 받은 선물을 미리 보거나 북카페에 배치할 수 있습니다.
- 출석 날짜는 `Asia/Seoul` 기준입니다. 새로 1쪽 이상 읽으면 출석을 표시하고, 그날 처음 인정될 때 10코인을 지급합니다. 기록을 고쳐도 이미 받은 코인과 가구는 유지되며 같은 날에 재지급하지 않습니다. 이미 보유한 가구는 미리보기 후 적용할 수 있습니다.
- 꾸미기 상점과 내 가구 미리보기는 같은 상품 이미지를 사용합니다. `screen/decorate/`의 원본은 상품과 화면 요소에 쓰입니다. 기존 개발 DB에서 새 상품을 표시하려면 루트에서 `npm run db:migrate`를 실행한 뒤 상점을 새로고침하세요. 추가 상품별 원본 경로는 `backend/migrations/0009_expand_furniture_catalog.sql`과 `backend/migrations/0010_add_garden_signboard.sql`에 기록되어 있습니다. `character/`의 분홍 곰은 기본 곰돌이 장식이며 나머지 7종은 캐릭터 탭의 별도 상품입니다.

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

  조명은 소품 탭에서 고를 수 있으며 한 번에 소품 하나를 배치합니다. 기존에 조명과 소품을 함께 배치했다면 저장된 소품을 우선 적용합니다. 장미 화분과 별빛 조명은 기본 이미지를 색상 보정해서 사용하고, 크림·분홍 벽지는 상품 색상으로 줄무늬를 그립니다. `/decorate`에서 가구를 배치합니다. **상점**을 누르면 `/decorate/shop`에서 가구를 구매할 수 있고, 보유 상품의 **미리보기**를 누르면 선택한 가구와 함께 꾸미기 화면이 열립니다.

  꾸미기에서 보유 가구를 누르면 체크 표시와 함께 미리보기에 표시되며, 다시 누르면 배치가 해제됩니다. 책장·어닝·간판은 정해진 위치에 표시됩니다. 다른 가구는 미리보기에서 이미지를 눌러 선택한 뒤 드래그하거나 방향키로 옮길 수 있습니다. 선택한 가구의 +/− 버튼으로 크기를 바꾸고, 오른쪽 위 × 버튼으로 배치에서 제거할 수 있습니다. 벽지·바닥·배경은 해당 탭을 선택한 뒤 미리보기를 드래그해 조정합니다. 탭을 바꿔도 편집 내용이 유지되며, **지금 모습 저장하기**를 누르면 전체 변경이 홈에 한 번에 적용됩니다. 기존 개발 DB는 `npm run db:migrate`로 배치 상태 저장에 필요한 컬럼을 추가합니다.

- 캔버스 그림과 사진은 인증이 필요한 PostgreSQL 데이터로 저장합니다. 브라우저에서 사진을 축소·변환하고 서버는 허용한 이미지 형식을 판별해 메타데이터를 제거합니다. JPEG와 PNG를 지원하고, 그 외 형식은 기기 브라우저가 열 수 있으면 JPEG로 변환합니다.
- 이메일 인증 링크는 24시간, 비밀번호 재설정 링크는 1시간 동안 유효합니다. 발급한 링크는 한 번 사용할 수 있습니다. 재설정하면 기존 세션이 종료됩니다. 관리자 모드는 `npm run db:promote-admin -- 이메일주소`로 지정한 계정의 설정에서 열립니다. 빈 책장·완독·출석·알림 예시는 합성 데이터를 씁니다.
- 독서 기록과 사진은 서비스 워커 캐시에 기록하지 않습니다. 연결이 끊긴 상태에서 저장을 다시 시도할 수 있고, 오프라인에서 새로 이동하면 연결 안내가 표시됩니다.

## 알림과 PWA

로그인한 앱이 화면에 보일 때 활동 시각을 갱신합니다. 마지막 활동에서 3일·7일·14일·30일이 지나면 각 단계에 한 번씩 **구독한 기기**에 알립니다. 작업이 밀렸다면 현재 시점에 해당하는 단계만 처리합니다. 재방문하면 미접속 기간을 다시 계산하고, 세션이 자연 만료돼도 알림 구독은 유지됩니다. 로그아웃, 구독 해제, 비밀번호 재설정 시 해당 구독을 정리합니다. 푸시 서비스가 만료로 응답한 주소도 제거합니다. 발송 결과를 확정할 수 없는 요청의 같은 단계는 중복을 피하기 위해 자동 재발송하지 않습니다.

PWA는 `npm run build`의 결과물에 포함됩니다. 운영 실행은 `npm run start:production`을 사용하며 Express가 빌드 결과와 API를 함께 제공합니다. 운영 환경에서는 HTTPS `APP_ORIGIN`과 별도의 DB 자격 증명이 필요합니다. 공개 가입을 켜려면 로컬 메일함을 해제하고 메일 전송 프로그램을 연결합니다. 푸시를 활성화할 때는 `npm run push:keys`로 만든 VAPID 키를 환경에서 관리합니다. iPhone의 알림은 홈 화면에 추가한 앱에서 검수합니다. 로컬 검증에서는 파일 메일함과 모의 푸시를 사용합니다. [WebKit 홈 화면 웹 앱 안내](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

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

빌드 결과를 검증할 때는 빌드된 앱 인스턴스에 `E2E_URL`을 맞추고 `E2E_PRODUCTION=1`을 설정합니다. 시스템 Chromium을 사용하려면 `E2E_CHROME`에 실행 경로를 지정합니다. iPhone Safari와 Android Chrome 실기기에서는 책 등록, 그림 도구, 사진 첨부, 모바일 키보드가 열린 상태의 저장, 기록 수정, 홈 화면 추가를 직접 확인합니다.

## 주요 코드

- `frontend/src/routes.tsx`는 화면 경로를, `BookkuLayout.tsx`는 페이지별 제목과 공통 상단 어닝·간판 및 하단 메뉴를 관리합니다. `bookku.css`는 공통 디자인을, `Cafe.tsx`와 `cafe-home.css`는 북카페 홈을 구현합니다. 홈은 `screen/decorate/`와 `screen/nav/`에서 가져온 개별 에셋을 `assets/bookku/room/`에 WebP로 저장해 조합합니다.
- `backend/src/bookku.ts`는 책·기록·첨부·출석·꾸미기 API, `auth.ts`와 `mail.ts`는 인증과 이메일, `push.ts`와 `reminders.ts`는 구독과 미접속 알림입니다.
- `backend/migrations/`는 추가 적용 SQL입니다. `npm run db:create -- 이름`으로 새 마이그레이션을 만들고 `npm run db:migrate`로 적용합니다.

## PM2 상시 실행

기존 사용자 PM2 부팅 서비스가 활성화된 컴퓨터에서는 다음 명령으로 백엔드를 등록합니다. 백엔드는 로컬 3300번 포트를 사용합니다.

```sh
npm run build -w backend
pm2 start ecosystem.config.cjs --only bookkbookk-backend
pm2 save
curl -fsS http://127.0.0.1:3300/api/ready
```

PM2 백엔드가 실행 중이면 프로젝트 루트나 `frontend/`에서 `npm run dev`로 Vite만 켭니다. Vite는 기본으로 PM2 백엔드의 3300번 포트에 연결합니다. 백엔드와 Vite를 함께 띄우는 개발 환경에서는 루트에서 `npm run dev:full`을 사용합니다. 백엔드 코드를 변경한 뒤에는 `npm run build -w backend`와 `pm2 restart bookkbookk-backend`를 실행합니다.

## 앱 공통 모달

`useFeedback()`의 `showAlert({ title, message })`로 오류를 안내하고, `showSuccess({ title, message })`로 완료를 알립니다. `await askConfirm({ title, message })`가 `true`일 때만 작업을 진행합니다. `message`와 확인 버튼 문구를 바꾸는 `confirmText`는 생략할 수 있습니다.

`npm run dev` 실행 후 `/dev/components`의 알림창, 확인창, 완료창에서 세 모달을 확인할 수 있습니다.

짧은 안내에는 `<Overlay size="small">`로 책 아이콘과 분홍 밑줄이 있는 모달을 표시합니다. 안내 문구는 `description`에, 주요 버튼은 `footer`에 넣고 버튼에 `overlay-small-action` 클래스를 적용합니다. 등록한 책이 없는 계정으로 로그인한 뒤 **기록하기**에서 확인할 수 있습니다.

내용이 긴 화면에는 `<Overlay size="large">`를 사용합니다. 본문이 길면 본문만 스크롤되고, `footer`에 넣은 버튼은 하단에 표시됩니다. 주요 버튼에는 `bk-button overlay-large-action` 클래스를 함께 적용합니다. 로그인 후 내 책장의 빈 칸을 누르면 새 책 등록 모달에서 이 디자인을 확인할 수 있습니다.

### 책 제목·ISBN 검색

[국립중앙도서관 Open API](https://www.nl.go.kr/NL/contents/N31101010000.do)에서 ISBN 서지정보 인증키를 발급받아 서버의 `NLK_ISBN_API_KEY`로 설정하세요. 로컬에서는 루트 `.env`에 추가한 뒤 `npm run db:migrate`와 `npm run dev:full`을 실행합니다. 로그인 후 `내 책장 → 새 책 등록`에서 제목이나 ISBN을 검색하고 판본을 선택하면 등록 폼이 채워집니다. 쪽수가 누락되면 직접 입력하세요. 표지는 도서관이 제공하는 HTTPS 주소로 표시되며, 표지가 없으면 직접 업로드하거나 기본 표지를 사용할 수 있습니다. 인증키가 없어도 직접 등록할 수 있습니다.
