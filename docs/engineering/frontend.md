# Kỹ thuật frontend

`apps/web` dùng Next.js App Router, React và TypeScript strict. Route page thường là server component; các luồng tương tác dùng client components và thư viện trong `src/lib`. Web import contract đã build từ `@whaledex/shared`, không import code API.

## Route và client

- `/trade` đọc `searchParams.market`, chỉ nhận key có trong `MARKETS`, mặc định `SUI_DBUSDC`; phần desk ở `trade-page-client.tsx`.
- `/swap` parse query bằng `marketIdSchema`, mặc định `SUI_DBUSDC`.
- `/markets` redirect `/trade#markets`; `/[section]` là dynamic segment một phần và redirect cùng đích. Không có route hiện hành `/trade/[poolKey]`.
- `/assets`, `/orders`, `/help` là các route cụ thể. `/outcomes/...`, `/alerts`, `/admin` và nhiều `*-demo` components là khu vực phụ/demo, không phải DEX spot protocol.

`dapp-kit-react` quản lý ví Sui. `sui-client.ts`, `deepbook.ts`, `deepbook-orders.ts` và `balance-manager.ts` thực hiện reads, build/mô phỏng giao dịch. App không gửi private key tới API. Account read, application, demo và market Next route handlers là proxy/facade từng phạm vi, không phải toàn bộ request browser đi trực tiếp Fastify.

## Số lượng và trạng thái

Amount được nhập dạng chuỗi, `parseUnits` chuyển thành `bigint` theo decimals và chặn vượt u64; không dùng float để xây transaction. Quotes có owner/market/expiry; đổi account hoặc hết hạn buộc lấy quote mới. Errors hiển thị cùng loading/empty/stale/unavailable/rejected/unknown state; transaction unknown không tự retry.

## UI và accessibility

Giao diện hiện dùng Dark Mode và Be Vietnam Pro/JetBrains Mono theo `layout.tsx` + CSS variables ở `globals.css`. Token runtime hiện khác giá trị minh họa trong phiên bản cũ của `DESIGN.md`; dùng globals làm hiện trạng và ghi mục tiêu riêng. CSS có focus-visible 2px, control tối thiểu 46px và media/reduced-motion rules; giữ semantics HTML, accessible names, keyboard flow, tương phản và thông báo trạng thái khi thay UI. Không coi checklist thiết kế là bằng chứng mọi route đã đạt WCAG.

Thành phần/assets coin trong `apps/web/public/coins` hiện chỉ có ETH/BTC svg; icon giao dịch Sui cần dùng symbol/fallback phù hợp, không gán nhầm các asset này thành biểu tượng token Sui.
