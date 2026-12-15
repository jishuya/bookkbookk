# PWA 스타터 작업 지침

## 프로젝트 구조

- `frontend/`에는 React, Vite, TypeScript, Tailwind CSS, React Router 코드가 있습니다. `frontend/src/Cafe.tsx`는 북카페 홈을 구현하고 `frontend/vite.config.ts`는 개발 API 프록시를 설정합니다.
- `frontend/src/RecordPage.tsx`의 `BookStoryPage`는 책별 기록 조회(`/books/:id`), `RecordPage`는 기록 추가·수정(`/record/:bookId`)을 담당합니다. 기록 카드와 수정·삭제 메뉴는 `frontend/src/Books.tsx`에 있습니다.
- `backend/`에는 Express와 TypeScript 코드가 있습니다. `backend/src/app.ts`에서 `GET /api/health`와 `GET /api/ready`를 제공하며 `backend/src/config.ts`에서 API 포트를 검증합니다.
- 루트는 npm workspaces, 단일 잠금 파일, ESLint와 공통 환경변수 예제를 관리합니다.
- 새 프로젝트 설정과 복사는 `npm run starter:init`으로 합니다.
- PostgreSQL 개발·테스트 환경은 `compose.yaml`, SQL 마이그레이션은 `backend/migrations/`에 있습니다.
- Web Push 구독 API와 발송은 `backend/src/push.ts`에서 관리하며 기본값은 비활성화입니다.
- 공개 앱 설정은 `frontend/src/config/app.json`, 디자인 값은 `frontend/src/styles.css`, 경로와 메뉴는 `frontend/src/routes.tsx`에서 관리합니다.
- 재사용 UI는 `frontend/src/ui.tsx`에, 개발용 상태 예제는 `frontend/src/Examples.tsx`에 있습니다.
- `frontend/src/api.ts`는 공통 API 요청과 오류를 처리합니다. API 미들웨어는 `backend/src/app.ts`, 검증은 `npm test`로 실행합니다.
- `frontend/src/feedback.tsx`는 토스트와 확인 요청을 관리하며 `frontend/src/Overlay.tsx`를 공유합니다.
- 서비스 워커는 `frontend/worker/sw.js`, Manifest와 워커 빌드 설정은 `frontend/pwa.ts`에 있습니다.
- 서버 인증과 계정 API는 `backend/src/auth.ts`, 상태 복원은 `frontend/src/auth.tsx`에서 관리합니다.
- 현재 구현 범위는 1~22단계입니다.

## 명령

Node.js 22.13 이상인 22.x와 npm 10.9.x를 사용합니다. 기준 npm 버전은 10.9.3입니다.

1. 루트에서 `cp .env.example .env`와 `npm ci`를 실행합니다.
2. `docker compose up -d --wait db`와 `npm run db:migrate`로 개발 DB를 준비하고 `npm run dev`를 실행합니다.
3. `npm run lint`, `npm run typecheck`, `npm run build`로 정적 검사를 하고 `npm test`, `npm run test:e2e`로 핵심 흐름을 확인합니다.
4. DB 검증은 전용 `starter_test`에서만 실행합니다. 운영에서 `npm run start:production`을 사용합니다.

## 작업 규칙

- 사용자가 요청한 단계만 구현합니다. 기존 코드를 먼저 확인하고 공통 기능을 재사용하며 불필요한 추상화를 피합니다.
- 시작 전에 구현 범위와 완료 조건을 짧게 알립니다. 종료 때 변경 사항, 실행 방법, 실제 검증 결과를 보고합니다. 실행하지 못한 검증은 이유와 수동 확인 방법을 적습니다.
- 환경변수와 사용 방법은 README와 `.env.example`에 반영합니다. 구조나 명령이 바뀌면 이 문서도 갱신합니다.
- 호환되는 안정 버전을 사용하고 의존성 변경 시 잠금 파일을 갱신합니다.
- 실제 외부 배포와 메시지 발송을 하지 않습니다. 비밀키와 실제 사용자 데이터를 저장소에 넣지 않습니다.
