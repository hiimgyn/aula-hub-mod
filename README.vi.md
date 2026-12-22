# AULA Hub Mod

[English](README.md) | **Tiếng Việt**

Giao diện mới cho **Aula Hub** (phần mềm của chuột/bàn phím AULA): bố cục hiện đại, chủ đề sáng/tối tùy biến hoàn toàn, hình nền, phông chữ tiếng Việt.

> [!IMPORTANT]
> - **Không chính thức**, không liên kết với AULA.
> - **Chỉ thay đổi giao diện**: không đụng tới driver, firmware hay cách app giao tiếp với thiết bị. Mọi cài đặt thiết bị vẫn do chính Aula Hub thực hiện.
> - Làm và kiểm tra trên **Aula Hub 1.1.22**, **2.9.5**, **2.9.7** và **2.9.13**. Các bản Aula Hub khác **có thể không được hỗ trợ**: nếu app cập nhật làm giao diện lỗi, hãy gỡ mod hoặc cài lại Aula Hub.
> - Dùng cho **mục đích cá nhân**, phi thương mại. Xem [LICENSE](LICENSE).

## So sánh giao diện

| Gốc (Aula Hub 2.9.5) | Có mod |
|---|---|
| ![Chọn thiết bị — gốc](docs/screenshots/stock-checkDevice.png) | ![Trang chủ — mod](docs/screenshots/mod-mouse-modHome.png) |
| **Chọn thiết bị**: chỉ có thẻ thiết bị | **Trang chủ**: thiết bị, thiết bị khác, truy cập nhanh, trạng thái kết nối/pin |
| ![Key Mapping — gốc](docs/screenshots/stock-mouse-keySet.png) | ![Key Mapping — mod](docs/screenshots/mod-mouse-keySet.png) |
| **Gán phím**: danh sách dài một cột | **Gán phím**: đường nối tới từng nút trên mô hình 3D, ô tìm lệnh, lưới lệnh |
| ![DPI — gốc](docs/screenshots/stock-mouse-dpiSet.png) | ![DPI — mod](docs/screenshots/mod-mouse-dpiSet.png) |
| **DPI**: mỗi mức một thanh trượt mảnh, polling rate dạng menu | **DPI**: mỗi mức một cột equalizer, núm xoay polling rate, dòng cảm giác thực tế |
| ![Parameter — gốc](docs/screenshots/stock-mouse-metaSet.png) | ![Parameter — mod](docs/screenshots/mod-mouse-metaSet.png) |
| **Thông số**: các dải nút bấm | **Thông số**: núm xoay, xoay cảm biến bằng ảnh chuột, LOD và hiệu ứng đèn trực quan |
| ![Shortcut — gốc](docs/screenshots/stock-mouse-macroSet.png) | ![Shortcut — mod](docs/screenshots/mod-mouse-macroSet.png) |
| **Lệnh tắt**: chỉ có tên M1…M5 | **Lệnh tắt**: thẻ macro xem trước phím, số thao tác và thời lượng |
| ![Cài đặt — gốc](docs/screenshots/stock-setting.png) | ![Cài đặt — mod](docs/screenshots/mod-setting.png) |
| **Cài đặt** gốc | **Cài đặt** của mod: chủ đề, preset, màu, hình nền, phông chữ, sao lưu |

### Chủ đề sáng

| Trang chủ | Thông số | Cài đặt |
|---|---|---|
| ![](docs/screenshots/mod-light-modHome.png) | ![](docs/screenshots/mod-light-metaSet.png) | ![](docs/screenshots/mod-light-setting.png) |

## Tính năng

- **Khung app mới**: thanh bên với thiết bị, các trang và hồ sơ onboard; tiêu đề trang; trang chủ có truy cập nhanh và vòng trạng thái thiết bị (pin, đang sạc, kết nối).
- **Chủ đề Tối / Sáng / Theo Windows**: mỗi chủ đề có bộ màu và hình nền riêng, tùy chỉnh toàn bộ. Nút mặt trời/mặt trăng trên thanh tiêu đề đổi chủ đề, có hiệu ứng chuyển dạng vòng tròn.
- **Preset màu** (Midnight Blue, Neon Violet, Toxic Green, Crimson, Amber, Cyan, Sakura, Mono), mỗi preset có cả bản sáng và tối; lưu preset của riêng bạn.
- **Hình nền**: skin của app, màu trơn, dải màu, hoặc ảnh / GIF / video của bạn (chỉnh độ tối, mờ, bão hòa).
- **Phông chữ tiếng Việt đi kèm**: Be Vietnam Pro, Inter, Nunito, Montserrat, không cần mạng.
- **Bo góc, cỡ chữ tối thiểu, độ trong, độ mờ của khung và hiệu ứng phát sáng** (phát sáng và hình nền lưu riêng cho từng chủ đề).
- **Trang thiết bị dễ dùng hơn**: gán phím với mô hình 3D, SSHS, núm xoay cho thông số, thẻ macro có phím xem trước; hỗ trợ bàn phím (VD: AG75 Ultra).
- **Trang DPI**: mỗi mức DPI là một cột kiểu equalizer (kéo để chỉnh, bấm để chọn, hai mức bằng nhau không còn đè lên nhau), núm xoay polling rate, và dòng "1 inch ≈ X% màn hình".
- **Các trang mới của Aula Hub 2.9.5** cũng được làm lại: Control Hub, Auto Switch, Cloud Community, Plugin market và các tab Cài đặt mới.
- **Sao lưu**: xuất/nhập file `.json`, copy mã cấu hình.
- Tự theo **ngôn ngữ của app** (Tiếng Việt / English).
- Style được nạp trong `<head>` nên app không bị nháy giao diện gốc khi mở.

## Cài đặt

1. Tải `AulaHubMod-Setup.exe` ở [Releases](https://github.com/hiimgyn/aula-hub-mod/releases/latest) (hoặc tự build, xem bên dưới).
2. Chạy file, công cụ sẽ tự tìm thư mục cài Aula Hub (không thấy thì bấm **Đổi thư mục**).
3. Bấm **Cài mod** (hoặc **Cập nhật mod** nếu đã cài). Aula Hub sẽ được đóng lại trong lúc cài.
4. Mở Aula Hub. Tùy chỉnh ở **Cài đặt → Theme Skin → AULA Mod**.

**Cập nhật**: mod tự kiểm tra [Releases](https://github.com/hiimgyn/aula-hub-mod/releases) (tối đa 12 giờ một lần, chỉ gửi một yêu cầu đọc tới `api.github.com`). Khi có bản mới, thanh bên và phần AULA Mod hiện nút **Bản mới vX.Y.Z**: bấm để mở trang tải, rồi chạy `AulaHubMod-Setup.exe` mới và bấm **Cập nhật mod**. Mod không tự cài ngầm vì thư mục Aula Hub cần quyền quản trị.

**Gỡ mod**: chạy lại `AulaHubMod-Setup.exe` và bấm **Gỡ mod**, hoặc tắt nhanh bằng công tắc trong phần AULA Mod.

### Trình cài đặt làm gì

- Sao lưu `resources\app.asar` gốc thành `app.asar.aula-mod-backup` (lần cài đầu).
- Thêm vào `app.asar` các file `aula-mod.css`, `aula-mod.js`, phông chữ, cùng một khối có đánh dấu ở cuối `dist-electron/preload.mjs` để nạp chúng vào cửa sổ app. Không sửa file nào khác.
- Không mất khi Aula Hub tự vá trong app (hot update, từ 2.9.7): bản vá thay các trang của app nhưng không đụng tới preload, nên mod vẫn chạy. Cài lại/cập nhật hẳn Aula Hub thì mod vẫn mất: chạy lại installer.
- Sau khi ghi, kiểm tra lại toàn bộ file còn lại của app vẫn **giống hệt từng byte** so với bản gốc.
- Không cài nếu bản Aula Hub bật kiểm tra toàn vẹn `app.asar` (mod sẽ làm app không chạy).

## Build từ mã nguồn

Chỉ cần Windows (dùng `csc.exe` có sẵn của .NET Framework 4):

```powershell
powershell -NoProfile -File build.ps1                    # bản dev, không kiểm tra cập nhật
powershell -NoProfile -File build.ps1 -Version v1.2.3    # gắn số phiên bản
# -> dist\AulaHubMod-Setup.exe
```

**Phát hành**: đẩy một tag `v*` (VD: `git tag v1.2.3 && git push origin v1.2.3`). GitHub Actions (`.github/workflows/release.yml`) sẽ build và tạo Release kèm `AulaHubMod-Setup.exe`. Các bản mod đã cài sẽ thấy thông báo cập nhật.

| Thư mục | Nội dung |
|---|---|
| `src/aula-mod.css`, `src/aula-mod.js` | Toàn bộ giao diện của mod |
| `src/fonts/` | Phông chữ đi kèm (`.woff2`) và giấy phép OFL |
| `installer/` | Trình cài đặt (C#, WinForms) |
| `docs/screenshots/` | Ảnh so sánh trong README |

## Giấy phép

Sử dụng cá nhân, phi thương mại; chỉ thay đổi giao diện; không cam kết hỗ trợ các bản Aula Hub mới hơn. Chi tiết xem [LICENSE](LICENSE).
Phông chữ đi kèm dùng giấy phép SIL Open Font License 1.1 (`src/fonts/licenses/`).

"AULA" và "Aula Hub" là thương hiệu của chủ sở hữu tương ứng. Nếu có vấn đề về bản quyền hoặc cần gỡ bỏ, vui lòng liên hệ qua [GitHub Issues](https://github.com/hiimgyn/aula-hub-mod/issues) hoặc hiimgyn@gmail.com.
