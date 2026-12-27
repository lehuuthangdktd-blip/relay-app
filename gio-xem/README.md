# Giờ Xem

Ứng dụng Android giới hạn thời gian xem tivi và điện thoại. Một file APK dùng cho cả hai loại máy:

- **Tivi hoặc máy của con**: đếm giờ xem trong ngày. Còn 5 phút thì nhắc, hết giờ thì dừng video và phủ kín màn hình dòng chữ "Đã hết thời gian xem", "Tập trung học tập để tạo giá trị cho bản thân".
- **Điện thoại ba mẹ**: nhận thông báo, xem đã dùng bao nhiêu phút, cho thêm giờ, khóa ngay, đổi quy định từ xa.

Yêu cầu: Android 7.0 trở lên, tivi chạy Android TV hoặc Google TV. Không chạy trên tivi Samsung (Tizen), LG (webOS) và iPhone.

## Cài đặt

File cài: `dist/gio-xem.apk`

1. **Tivi**: chép APK qua USB, hoặc dùng ứng dụng Send Files to TV để gửi từ điện thoại. Mở file, cho phép cài từ nguồn không xác định.
2. Mở Giờ Xem trên tivi, chọn "Tivi cần giới hạn giờ xem", đặt mã PIN.
3. Trong Cài đặt, mục 1, cấp quyền khóa màn hình. Tivi không có mục "Hiển thị trên ứng dụng khác" thì dùng "Trợ năng".
4. **Điện thoại ba mẹ**: cài cùng file APK, chọn "Điện thoại của ba mẹ", cho phép thông báo và cho phép chạy nền.
5. Bấm "Thêm thiết bị", nhập mã 12 ký tự đang hiện trên tivi.

Điện thoại của con cài giống tivi. Trên Xiaomi, Oppo, Vivo cần bật thêm "Tự khởi chạy" cho Giờ Xem trong cài đặt pin.

Nếu tivi không có cả hai mục quyền, cấp bằng máy tính:

    adb shell appops set com.gioxem SYSTEM_ALERT_WINDOW allow

## Cách hoạt động

- Mặc định: thứ 2 đến thứ 6 là 60 phút, thứ 7 và Chủ nhật là 120 phút. Có thể đặt thêm khung giờ được xem.
- Chỉ tính giờ khi màn hình bật. Sang ngày mới tính lại từ đầu. Chỉnh đồng hồ trên máy không xóa được giờ đã xem khi máy có mạng.
- Hai máy liên lạc qua máy chủ thông báo miễn phí [ntfy.sh](https://ntfy.sh). Nội dung được mã hóa AES-GCM bằng khóa suy ra từ mã ghép nối. Ai có mã này thì điều khiển được, nên giữ kín.
- Mất mạng vẫn đếm và khóa bình thường, thông báo được gửi bù khi có mạng lại.
- Trên điện thoại của con: không che màn hình khi có cuộc gọi, nút "Gọi điện" mở bàn phím gọi trong 60 giây.

## Giới hạn cần biết

Trẻ biết vào Cài đặt của máy vẫn có thể tắt quyền hoặc gỡ ứng dụng. Nếu quyền bị tắt, thông báo hết giờ sẽ ghi rõ là máy không khóa được. Nếu ứng dụng bị gỡ thì điện thoại không nhận được gì nữa.

## Build

    ./gradlew testDebugUnitTest assembleRelease

Muốn ký APK cần `keystore.properties` và `gio-xem.jks` trong thư mục này. Hai file này không nằm trong repo. Bản cập nhật phải ký cùng khóa, nếu không phải gỡ ứng dụng cũ mới cài được.
