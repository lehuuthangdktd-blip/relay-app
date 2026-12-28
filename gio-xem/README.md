# Giờ Xem

Ứng dụng Android giới hạn thời gian xem tivi và điện thoại. Có hai file cài, dùng chung một mã nguồn:

| File | Cài trên | Việc làm |
|---|---|---|
| `dist/gio-xem.apk` | Tivi, điện thoại của con | Đếm giờ xem trong ngày. Còn 5 phút thì nhắc, hết giờ thì dừng video và phủ kín màn hình dòng chữ "Đã hết thời gian xem", "Tập trung học tập để tạo giá trị cho bản thân" |
| `dist/gio-xem-ba-me.apk` | Điện thoại ba mẹ | Nhận thông báo, xem đã dùng bao nhiêu phút, cho thêm giờ, khóa ngay, đổi quy định từ xa |

Bản ba mẹ không có quyền khóa máy và quyền Hỗ trợ tiếp cận. Không cài `gio-xem.apk` trên máy có ứng dụng ngân hàng, vì nhiều ngân hàng khuyến cáo tắt quyền Hỗ trợ tiếp cận của ứng dụng khác.

Yêu cầu: Android 7.0 trở lên, tivi chạy Android TV hoặc Google TV. Không chạy trên tivi Samsung (Tizen), LG (webOS) và iPhone.

## Cài đặt

### Tivi

1. Chép `gio-xem.apk` qua USB, hoặc dùng ứng dụng Send Files to TV để gửi từ điện thoại. Mở file, cho phép cài từ nguồn không xác định.
2. Mở Giờ Xem, chọn "Tivi cần giới hạn giờ xem", đặt mã PIN.
3. Bật Hỗ trợ tiếp cận cho Giờ Xem. Một quyền này đủ cho cả khóa màn hình và khóa Cài đặt bằng PIN. Đường đi:
   - Google TV: Cài đặt, Hệ thống, Hỗ trợ tiếp cận (có máy ghi là Trợ năng), "Giờ Xem: khóa màn hình", bật.
   - Android TV đời trước: Cài đặt, Tùy chọn thiết bị (Device Preferences), rồi như trên.

Nếu tivi không có mục này, cấp quyền khóa màn hình bằng máy tính:

    adb shell appops set com.gioxem SYSTEM_ALERT_WINDOW allow

### Điện thoại ba mẹ

1. Cài `gio-xem-ba-me.apk`, cho phép thông báo và cho phép chạy nền.
2. Bấm "Thêm thiết bị", nhập mã 12 ký tự đang hiện trong Cài đặt của Giờ Xem trên tivi hoặc máy của con.

### Điện thoại của con

1. Cài `gio-xem.apk`, chọn "Máy của con, cần giới hạn giờ xem", đặt mã PIN.
2. Bấm lần lượt các nút đang hiện ở mục 1 và mục 2: "Cấp quyền khóa màn hình", "Cho phép chạy nền", "Không che cuộc gọi đến", "Bật khóa Cài đặt bằng PIN", "Bật chống gỡ ứng dụng". Trong trang Hỗ trợ tiếp cận, không bật phím tắt cho Giờ Xem, vì con có thể dùng phím tắt để tắt lớp khóa.
3. Máy báo "Chế độ cài đặt bị hạn chế" (Android 13 trở lên): đóng thông báo, vào Cài đặt máy, Ứng dụng, Giờ Xem, bấm dấu ba chấm, chọn "Cho phép các chế độ cài đặt bị hạn chế", rồi quay lại bật.
4. Xiaomi, Oppo, Vivo: bật thêm "Tự khởi chạy" cho Giờ Xem trong cài đặt pin.

### Play Protect chặn cài

Ở Việt Nam, Play Protect có thể chặn hẳn `gio-xem.apk` khi mở từ trình duyệt hoặc trình quản lý tệp, vì ứng dụng dùng Hỗ trợ tiếp cận. Khi đó: mở CH Play, bấm ảnh đại diện, Play Protect, bánh răng, tắt quét ứng dụng, cài Giờ Xem, rồi bật quét lại ngay.

## Cách hoạt động

- Mặc định: thứ 2 đến thứ 6 là 60 phút, thứ 7 và Chủ nhật là 120 phút. Có thể đặt thêm khung giờ được xem.
- Chỉ tính giờ khi màn hình bật. Sang ngày mới tính lại từ đầu. Chỉnh đồng hồ trên máy không xóa được giờ đã xem khi máy có mạng.
- Hai máy liên lạc qua máy chủ thông báo miễn phí [ntfy.sh](https://ntfy.sh). Nội dung được mã hóa AES-GCM bằng khóa suy ra từ mã ghép nối. Ai có mã này thì điều khiển được, nên giữ kín. Ứng dụng không gửi kèm kiểu máy và phiên bản Android. Máy chủ thấy địa chỉ IP, giờ gửi và nội dung đã mã hóa.
- Mất mạng vẫn đếm và khóa bình thường, thông báo được gửi bù khi có mạng lại trong ngày. Sang ngày mới thì không báo hết giờ của hôm trước nữa.
- ntfy.sh cho gửi miễn phí 250 tin mỗi ngày trên mỗi địa chỉ mạng (đo ngày 28/12/2026). Hết hạn mức thì thông báo đến trễ, máy vẫn khóa bình thường.
- Trên điện thoại của con: không che màn hình khi có cuộc gọi đến hoặc đang gọi bằng sim. Gọi qua ứng dụng như Zalo được thêm tối đa 10 phút sau khi hết giờ, vì Android không phân biệt được với game có nói chuyện. Nút "Gọi điện" mở bàn phím gọi trong 60 giây. Trong lúc gọi vẫn tính giờ.

## Chống tắt và chống gỡ

- Khi bật Hỗ trợ tiếp cận, mở Cài đặt máy hoặc hộp thoại gỡ ứng dụng sẽ bị hỏi PIN. Nhập đúng thì dùng được trong 5 phút hoặc đến khi tắt màn hình.
- "Chống gỡ ứng dụng" (chỉ điện thoại) dùng tính năng quản trị thiết bị của Android, không xin quyền quản trị nào khác. Muốn gỡ Giờ Xem thì vào Cài đặt của ba mẹ, bấm "Cho phép gỡ ứng dụng" trước.
- Một lớp bảo vệ bị tắt mà không nhập PIN thì điện thoại ba mẹ nhận thông báo "bảo vệ vừa bị tắt".
- Bật "Chống gỡ ứng dụng" thì Android khóa luôn nút "Buộc dừng" và ẩn nút "Dừng" trong bảng thông báo (Android 13 trở lên).
- Bị tắt ngang thì ứng dụng tự chạy lại sau một đến hai phút. Khi đó Hỗ trợ tiếp cận có thể bị ngắt, ba mẹ nhận được thông báo, và phải tắt đi bật lại quyền này hoặc khởi động lại máy.

Vẫn vượt qua được bằng: khởi động máy vào chế độ an toàn (safe mode), khôi phục cài đặt gốc, hoặc dùng máy tính qua adb.

## Build

    ./gradlew testConDebugUnitTest assembleRelease

Kết quả nằm trong `app/build/outputs/apk/con/release` và `app/build/outputs/apk/bame/release`.

Muốn ký APK cần `keystore.properties` và `gio-xem.jks` trong thư mục này. Hai file này không nằm trong repo. Bản cập nhật phải ký cùng khóa, nếu không phải gỡ ứng dụng cũ mới cài được.
