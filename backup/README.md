# 상점 상품 백업

`0055_archive_shop_furniture.sql`에서 기존 상품의 판매 상태를 변경했고, `0056_restore_selected_shop_furniture.sql`에서 52개를 다시 판매하도록 설정했습니다. `0057_remove_retired_shop_furniture.sql`은 기본 아이템과 소품을 보존하고 판매가 종료된 나머지 상품을 정리합니다.

`shop-wallpaper-previews/`에는 이전 상점 전용 벽지 미리보기 11종을 보관합니다. 현재 판매하는 벽지는 `frontend/src/assets/bookku/decorate/catalog/`의 컨셉별 폴더에 있습니다.
