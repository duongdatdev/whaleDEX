# Hợp đồng BalanceManager phía web

WhaleDEX dùng adapter chỉ dành cho DeepBookV3 trên Sui Testnet. DeepBook cần `BalanceManager` cho order, deposit và withdrawal; Swap trực tiếp từ ví là luồng riêng. Tham khảo [DeepBook contract](https://docs.sui.io/onchain-finance/deepbook/deepbookv3/contract-information/balance-manager) và [TypeScript SDK](https://docs.sui.io/onchain-finance/deepbook/deepbookv3-sdk/balance-manager).

## API phía client

- `buildCreateBalanceManagerTransaction(client, owner)` tạo transaction create-and-share, đặt `owner` làm sender. Ví người dùng phải ký và execute; helper không nhận signer/private key.
- Sau khi chain xác nhận, `extractCreatedBalanceManagerId(client, result)` chỉ nhận diện object BalanceManager mới tạo từ transaction effects và xác minh package Testnet. Lưu ID rồi gọi `verifyBalanceManager(client, owner, id)` trước khi sử dụng.
- `buildRegisterBalanceManagerTransaction(client, owner, id)` tạo transaction đăng ký manager vào DeepBook registry. `findOwnedBalanceManagers(client, owner)` chỉ trả các ID trong registry đã xác minh deployment, type, shared state và Move `owner()`.
- Luôn gọi `verifyBalanceManager` cho ID chỉ định. Object có type hợp lệ nhưng khác Move owner không được chấp nhận. Capability tương lai phải được kiểm tra bằng `verifyBalanceManagerCapability`, gồm package/type Testnet, owner và manager ID.
- `prepareBalanceManagerDeposit(client, owner, managerId, coinKey, amount)` nhận `bigint` raw base units cho SUI, DBUSDC hoặc DEEP được allowlist; kiểm tra coin balance và gas reserve, dùng SDK `coinWithBalance`, rồi mô phỏng transaction sẽ gửi cho ví ký.
- `prepareBalanceManagerWithdrawal(...)` kiểm tra số dư manager và gas, mô phỏng withdrawal, đồng thời cố định recipient là ví đã xác minh. UI không chọn địa chỉ nhận khác.
- `readBalanceManagerPortfolio(...)` xác minh lại manager rồi trả available raw `bigint`, locked SUI/DBUSDC pool balance và settled balance của pool account. Wallet balance đọc riêng; locked/settled không được cộng vào available.

## Quy tắc UI

1. Đọc lại manager khi account hoặc network đổi. Registry có thể chưa liệt kê manager mới tạo; ID lấy từ transaction effects là fallback. Sai network hoặc package SDK không khớp phải fail closed.
2. Không tin manager ID từ local storage/API nếu chưa xác minh type và Move owner on-chain.
3. Chữ ký luôn nằm trong ví Sui của người dùng. API không tạo, ký hoặc gửi transaction thay người dùng.
4. Xác minh và simulation là điều kiện trước khi bật giao dịch. Lỗi phải chặn ký, giữ thông báo để retry; không làm hỏng luồng Swap từ ví.
5. Review deposit/withdraw cần cho biết manager, coin/amount, recipient, Testnet và gas mô phỏng. Tách rõ awaiting-signature, submitted, confirmed, failed, rejected và unknown; kết quả unknown giữ digest và chặn submit trùng cho đến khi tra cứu.

## Trạng thái hiện tại và bằng chứng

Adapter có builders cho create/register, discovery, verification, deposit/withdrawal và portfolio read. UI hiện đọc manager đã đăng ký nhưng **chưa tạo/đăng ký manager khi không tìm thấy**. Unit/component tests dùng fixture kiểm tra package, owner, balance, simulation, account switch và rejection; chúng không phải bằng chứng giao dịch on-chain.

Chưa có deposit/withdrawal được ký và xác nhận bằng ví Testnet thật trong hồ sơ nghiệm thu. Vì vậy WHA-11/WHA-13/WHA-14 vẫn In Progress cho đến khi có setup, digest/Explorer, đối chiếu số dư trước/sau và peer review. Xem [tài liệu tài khoản phụ](../features/subaccounts.md), [adapter](../../apps/web/src/lib/balance-manager.ts), [adapter tests](../../apps/web/src/lib/balance-manager.test.ts), [UI](../../apps/web/src/components/balance-manager-panel.tsx), [UI tests](../../apps/web/src/components/balance-manager-panel.test.tsx).
