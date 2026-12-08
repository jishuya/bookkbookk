# 상점 상품 백업

`0055_archive_shop_furniture.sql`은 기존 상품의 판매 상태만 변경합니다. 상품 이름, 가격, 구매 내역과 카페 배치는 DB에 보관됩니다. 보유 상품을 그리는 데 필요한 이미지는 기존 경로에 있습니다.

`shop-wallpaper-previews/`에는 판매 종료된 벽지의 상점 전용 미리보기 11종이 있습니다. 벽지를 복원할 때 해당 WebP를 `screen/decorate/background/shop/`으로 복사하세요.

상품을 다시 진열하려면 새 마이그레이션에서 복원할 상품 ID의 `shop_archived`를 `false`로 변경하세요. 새 상품은 기본적으로 판매 가능 상태로 등록됩니다.
