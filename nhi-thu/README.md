# Dò mạch nhị thứ

Mở một bản vẽ nhị thứ, nhập vị trí cần xem, ứng dụng tô sáng và liệt kê từng đoạn mạch từ nguồn đến vị trí đó, kể cả khi mạch đi qua nhiều tờ. Mạch đang xem, ví dụ mạch cắt của máy cắt, vẽ lại được thành một tờ mới để in và đối chiếu tại tủ.

Toàn bộ ứng dụng nằm trong một file `index.html`. Không cài đặt, không cần máy chủ, không cần mạng.

## An toàn trước khi dùng

Kết quả đọc từ nét vẽ, không phải hiện trạng đấu nối. Bản vẽ có thể đã cũ hoặc khác thực tế. Trước khi thao tác phải đối chiếu tại tủ và đo kiểm tra không còn điện theo quy trình của đơn vị. Không dùng kết quả này thay cho sơ đồ hoàn công, phiếu công tác hoặc phiếu thao tác.

## Cách dùng

1. Mở `index.html` bằng Chrome hoặc Edge. Safari 16 và Firefox 115 trở lên được hỗ trợ khi đóng gói nhưng chưa thử trực tiếp.
2. Bấm "Mở bản vẽ" và chọn file, hoặc kéo thả file vào trang. Chọn được nhiều file một lúc, mỗi file là một hoặc nhiều tờ.
3. Nhập vị trí vào ô phía trên rồi bấm "Dò mạch", hoặc chạm thẳng vào dây trên bản vẽ.
4. Bấm mũi tên để đi từng đoạn. Nếu có nhiều nhánh cấp song song thì chọn từng nhánh.
5. Mạch sang trang khác thì trên bản vẽ có nhãn tím "Sang trang 3". Chạm vào nhãn, hoặc chạm thẳng vào địa chỉ ghi ở đầu dây (ví dụ `Q1.TRIP_8=E02/25.6`), để mở đúng đầu dây ở trang đó. Bấm "Về trang" để quay lại.
6. "Vẽ sơ đồ trích" để gom mạch đang xem vào một tờ mới, xem mục "Sơ đồ trích".
7. "Sao chép các bước" để dán vào Zalo, "Lưu ảnh" để gửi kèm hình.

Lần đầu mở, ứng dụng hiện sẵn một bản vẽ mẫu đã dò đến cuộn cắt YT1. Ba file `ban-ve-mau` trong thư mục `mau/` là cùng bản vẽ đó ở dạng PDF, DXF và ảnh scan để thử. Hai file `so-do-trich-yt1` là sơ đồ trích của mạch cắt đó.

### Cách nhập vị trí

| Cần xem | Nhập |
|---|---|
| Thiết bị, cuộn dây, đèn | `YT1`, `YC`, `86` |
| Chân thiết bị | `K1:A1` |
| Cực hàng kẹp | `X1:7` hoặc `X1 7` |
| Số dây | `133` hoặc `dây 133` |
| Chỉ tìm trong một trang | `K1 trang 2` |
| Địa chỉ ghi trên bản vẽ | `=E02/25.6`, hoặc cả tờ: `=E02/25` |
| Tên tín hiệu ghi trước địa chỉ | `Q1.TRIP_8` |
| Cuộn cắt, cuộn đóng khi chưa biết tên | `mạch cắt`, `mạch đóng` |

### Màu trên bản vẽ

| Màu | Ý nghĩa |
|---|---|
| Đỏ | Đường từ nguồn đến vị trí |
| Xanh | Đường về cực âm hoặc trung tính |
| Tím | Chỗ dây sang trang khác, chạm vào để mở trang đó |
| Vàng | Chỗ suy luận, bản vẽ không thể hiện rõ, cần kiểm tra. Khi chưa lần ra nguồn: phần dây đang nối liền với vị trí |

Với mỗi tiếp điểm, danh sách ghi trạng thái vẽ (thường mở, thường đóng) và điều kiện để có điện đi qua (phải đóng lại, phải giữ nguyên).

## Sơ đồ trích

Gom một mạch nằm rải trên nhiều tờ vào một tờ mới. Ví dụ mạch cắt của máy cắt: lấy nguồn từ đâu, qua áp tô mát (CB), hàng kẹp, khóa chuyển mạch, nút ấn, tiếp điểm rơ le, tiếp điểm phụ, công tắc hành trình, đến cuộn cắt rồi về cực âm.

1. Nhập `mạch cắt`, hoặc tên cuộn như `YT1`. Có nhiều cuộn cắt thì chọn cuộn cần vẽ.
2. Bấm "Vẽ sơ đồ trích".
3. Sửa tiêu đề nếu cần. Chỉ cần mạch chính thì bỏ chọn "Vẽ kèm mạch cuộn" của các rơ le.
4. Chạm vào một thiết bị để mở đúng chỗ đó trên bản vẽ gốc, bấm "Về sơ đồ trích" để quay lại.
5. "Tải PDF" để in, "Tải DXF" để sửa tiếp trong AutoCAD, "Lưu ảnh" để gửi Zalo. Trên trang claude.ai, file DXF nằm trong một file ZIP.

| Trên tờ mới | Ý nghĩa |
|---|---|
| Số trong vòng tròn | Cột. Mỗi nhánh cấp song song là một cột, mạch cuộn của các rơ le nằm ở những cột sau |
| Chữ xám dưới ký hiệu | Chỗ của thiết bị trên bản vẽ gốc |
| Bảng thiết bị | Theo thứ tự mạch đi qua: chân, số dây, điều kiện để mạch thông. Cột "Đối chiếu" để đánh dấu khi kiểm tra tại tủ |
| Ghi chú | Dây nào còn đấu tới chỗ khác mà tờ này không vẽ |
| Màu vàng | Chỗ suy luận, phải kiểm tra trước |
| Dấu `?` ở số chân | Bản vẽ gốc không ghi hoặc máy chưa đọc được, phải xem lại bản gốc |

Sơ đồ trích lấy hoàn toàn từ bản vẽ gốc, nên bản vẽ gốc sai thì sơ đồ sai theo. Tờ gốc là bản scan hoặc ảnh chụp thì trên tờ mới có dòng nhắc so lại từng thiết bị. Không dùng sơ đồ trích thay cho bản vẽ hoàn công.

## Loại file

| File | Dùng được | Ghi chú |
|---|---|---|
| PDF xuất từ phần mềm CAD | Tốt nhất | Đọc trực tiếp nét vẽ và chữ. Chữ phông SHX của AutoCAD nằm trong PDF dưới dạng nét rời cũng đọc được, xem mục "Chữ vẽ bằng nét" |
| DXF | Tốt nhất | Mỗi layout là một tờ |
| PDF scan | Được, kém chính xác hơn | Nên scan 300 dpi trở lên. Phải so lại tên và số với bản gốc |
| Ảnh chụp JPG, PNG | Được, kém chính xác hơn | Tự nắn ảnh méo, tự xoay theo chiều chữ. Xem mục dưới |
| DWG | Không đọc trực tiếp | Trong AutoCAD gõ `DXFOUT`, hoặc in bằng máy in `DWG To PDF.pc3` |

## Chụp bản vẽ bằng điện thoại

- Chụp thẳng góc, lấy đủ khung bản vẽ, đủ sáng, không có bóng tay. Trải phẳng giấy, vì nếp gấp và giấy cong không nắn được.
- Bản vẽ A3 cần ảnh rộng từ 3000 điểm ảnh. Gửi qua Zalo thì gửi dạng file để ảnh không bị nén.
- Trang bị xoay sai chiều: mở trình đơn, chọn "Xoay trang này". Các chỗ đã sửa tay trên trang được giữ nguyên. Hay gặp ở tờ hàng kẹp có nhãn viết dọc mà lại chụp nằm ngang hông.

## Mạch sang trang khác

Ứng dụng nối các trang theo cách đọc bản vẽ nhị thứ, xét bằng chứng chắc trước:

| Thứ tự | Quy tắc | Ví dụ |
|---|---|---|
| 1 | Hai đầu dây ở hai tờ chỉ qua lại nhau | Tờ 1 ghi `101/2.1`, tờ 2 ghi `101/1.8` |
| 2 | Hai đầu dây ở hai tờ mang cùng một chữ, không ghi số tờ | Chữ `A` trong khung mũi tên hoặc vòng tròn |
| 3 | Chỉ tờ này ghi, tờ kia không ghi lại: sang tờ đó tìm cùng số dây, cùng cực, rồi đến đầu dây hở nằm đúng ô được chỉ | Tờ 1 ghi `SH.2`, tờ 2 có dây `101` |
| 4 | Cùng một cực hàng kẹp hoặc cùng một chân thiết bị vẽ ở hai tờ | `X1:7` |
| 5 | Cùng số dây, cùng tên điện thế | `133`, `+110VDC` |
| 6 | Đầu dây ghi địa chỉ đầu kia, hoặc hai đầu dây hở cùng tên | `X2:5`, `TRIP` |

Cực dương không bao giờ được nối với cực âm, kể cả khi trùng tên cực. Hai dây có số khác nhau thì không nối, trừ khi hai tờ chỉ qua lại nhau đúng ô, lúc đó được đánh dấu vàng. Chỗ nào không đủ bằng chứng cũng được đánh dấu vàng kèm lý do.

Trên bản scan và ảnh chụp, chữ bị đọc sai một ký tự được đoán lại khi khớp kiểu ghi chung của bộ bản vẽ và tờ kia còn một chỗ chỉ ngược lại chưa có cặp. Chỗ nối theo chữ đoán lại luôn được đánh dấu vàng.

Các kiểu ghi đã thử: `/2.1`, `2.1`, `2/A1`, `2-A1`, `101/2.1`, `101 (2.1)`, `SH.2`, `SHEET 2 (A1)`, `TO SHEET 2`, `Đến tờ 2`, `Xem trang 2, ô A1`, `=D01+R01/2.1`, `Q1.TRIP_8=E02/25.6`, `Q1.TRIP_8 =E02/25.6`, `=E02/25.6`, `NT-02/A1`, số tờ trong khung mũi tên hoặc vòng tròn, viết hai dòng, viết trên dây. Số tờ lấy ở khung tên, không lấy theo thứ tự trang trong file, nên file có thêm bìa và mục lục vẫn nối đúng. Mở nhiều file cùng lúc mà file nào cũng đánh số tờ từ 1 thì các trang chỉ được nối trong cùng một file.

### Địa chỉ có tên nhóm bản vẽ

Bộ bản vẽ nhiều ngăn lộ thường chia nhóm (`=E01`, `=E02`), số tờ đánh lại từ đầu trong từng nhóm. Địa chỉ `Q1.TRIP_8=E02/25.6` được đọc như sau:

| Phần | Ý nghĩa |
|---|---|
| `Q1.TRIP_8` | Tên tín hiệu, giống nhau ở hai đầu dây |
| `=E02` | Nhóm bản vẽ (ngăn lộ, tủ) |
| `25` | Số tờ trong nhóm đó |
| `6` | Cột trên lề tờ bản vẽ |

Ứng dụng tìm tờ 25 của nhóm `=E02`, rồi đến đầu dây có cùng tên tín hiệu ở cột 6. Tên nhóm và số tờ lấy ở khung tên; khung tên không ghi rõ thì suy ra từ các địa chỉ hai đầu chỉ qua lại nhau. Hai ngăn vẽ giống hệt nhau, trùng cả số dây lẫn hàng kẹp, không bị nối lẫn vào nhau.

Tờ được chỉ tới không có trong file thì ứng dụng báo rõ thiếu tờ nào, ví dụ "tờ =E02/31 không có trong file này". Khi đó mở lại và chọn cùng lúc các file có tờ đó.

### Chữ vẽ bằng nét

Nhiều PDF in từ phần mềm CAD không chứa chữ mà chỉ có các nét vẽ ra hình chữ. Ứng dụng tự nhận các nét này, đọc thành chữ rồi mới dò mạch, nên vòng của số 0, 6, 8 không còn bị hiểu là cực đấu dây. Ký tự nào không đọc chắc được ghi là `□`. Ký tự đã gặp được nhớ theo từng bản vẽ, lần sau mở lại không phải đọc lại.

### Xem lại và sửa chỗ nối trang

Mở trình đơn, chọn "Chỗ chuyển trang" để xem mọi chỗ, chỗ chưa nối được xếp lên đầu.

| Tình huống | Cách làm |
|---|---|
| Bản vẽ có kiểu ghi riêng, ứng dụng chưa hiểu | Bấm "Chỉ thêm một chỗ", chạm vào chữ ở đầu dây, nhập số tờ. Các chữ ghi cùng kiểu được hiểu theo |
| Hiểu sai chữ, ví dụ tỷ số biến dòng `100/5` | Chạm vào chữ, bấm "Chỉ sang tờ khác", chọn "Không chỉ sang tờ nào" |
| Nối nhầm dây | Chạm vào nhãn tím, bấm "Nối sai, bỏ chỗ này" |
| Đúng trang nhưng chưa rõ đầu dây nào | Bấm "Nối tay" rồi chạm vào đầu dây ở trang kia |
| Số tờ ở khung tên bị đọc sai hoặc không có | Bấm "Số tờ của trang", nhập số tờ cho từng trang, ví dụ `25` hoặc `=E02/25` |

Thử trước với một mạch đã biết chắc. Đi hết các chỗ chuyển trang của mạch đó, đúng cả thì mới dùng cho mạch khác trong cùng bộ bản vẽ.

## Nhiều tủ dùng trùng số dây

Bộ bản vẽ nhiều ngăn lộ thường lặp lại cùng sơ đồ với cùng số dây. Bộ bản vẽ có tên nhóm (`=E01`, `=E02`) thì mỗi nhóm là một cụm. Không có tên nhóm thì ứng dụng tự chia trang thành cụm, mỗi cụm là một tủ. Số dây trùng nhau chỉ được nối trong cùng một cụm. Nếu chia chưa đúng, mở trình đơn, chọn "Cụm trang theo tủ" và ghi trang của từng tủ, mỗi tủ một dòng:

```
1-3
4-6
7-9
```

Trang không ghi ở dòng nào là trang dùng chung.

## Khi dò chưa đúng

Mở trình đơn, chọn "Xem các mạch đã nhận ra". Mỗi mạch nối liền có một màu, nhìn là thấy chỗ đứt hoặc chỗ nối nhầm. Sau đó dùng "Sửa nhận dạng" để nối dây, cắt dây, đặt tên hoặc chỉ định nguồn. Mạch đứt khi sang trang thì xem mục "Mạch sang trang khác" ở trên. Phần sửa được nhớ theo từng bản vẽ, xuất được ra file để dùng trên máy khác.

## Độ chính xác đã đo

Đo trên 9 bộ bản vẽ mạch điều khiển công khai (100 trang, theo ký hiệu IEC của châu Âu), riêng dòng số dây có thêm 1 bộ 7 trang. Chưa đo trên bản vẽ của nhà máy nào.

| Nội dung | Kết quả |
|---|---|
| Nối dây đúng, file PDF từ phần mềm | 1872/1889 (99,1%) |
| Phần tử hai cực đúng đầu nối, file PDF từ phần mềm | 716/723 (99,0%) |
| Gõ tên tìm đúng vị trí, file PDF từ phần mềm | 93,4% của 516 vị trí |
| Số dây gắn đúng dây, file PDF từ phần mềm | 363/387 (93,8%) |
| Nối đúng cặp mũi tên sang trang khác, file PDF từ phần mềm | 178/181 (98,3%), 4 bộ có mũi tên chỉ trang |
| Đọc đúng nhãn trên bản scan giả lập 300 dpi, nghiêng và có nhiễu | 583/662 (88,1%), 5 trang |
| Đọc đúng nhãn trên ảnh chụp giả lập rộng 4000 điểm ảnh, méo phối cảnh 3% | 475/533 (89,1%), 4 trang |
| Đọc đúng nhãn trên ảnh chụp giả lập rộng 2048 điểm ảnh, méo phối cảnh 3% | 448/533 (84,1%), 4 trang |

Riêng phần sang trang còn được thử trên một bộ 3 tờ tự vẽ, mỗi lần một kiểu ghi, mạch phải đi đủ mọi nhánh qua các tờ mới tính là đạt:

| Loại file | Số kiểu đạt |
|---|---|
| File CAD | 130/132. Hai kiểu chưa đạt là `101-2/1` và `2;1` |
| Bản scan giả lập 200 dpi | 69/72. Ba kiểu chưa đạt dùng dấu `#`, `*`, `[ ]` mà bộ đọc ảnh không có |

Địa chỉ có tên nhóm bản vẽ (`Q1.TRIP_8=E02/25.6`) được đo trên các bộ 12 tờ, 3 nhóm, tự tạo bằng máy tính, mỗi bộ khoảng 90 địa chỉ, có chỗ trùng số dây và trùng hàng kẹp giữa các nhóm. Tính là đúng khi dẫn tới đúng đầu dây bên kia:

| Loại file | Dẫn đúng | Dẫn sai |
|---|---|---|
| PDF chữ thật | 630/630 | 0 |
| PDF chữ vẽ bằng nét, phông kiểu `simplex.shx` | 630/630 | 0 |
| PDF chữ vẽ bằng nét, phông kiểu ISO 3098 | 630/630 | 0 |
| DXF, chữ thật và chữ đã bị phá thành nét | 366/366 mỗi loại | 0 |
| Bản scan giả lập 300 dpi, 5 kiểu ghi, 4 kiểu chữ | 627/628 | 0 |
| Bản scan giả lập 200 dpi | 90/90 | 0 |

Thử thêm trường hợp chỉ mở từ 2 đến 5 tờ bất kỳ trong bộ, với file CAD: 5988/5992 chỗ có đủ hai tờ được nối đúng. Khi tờ đích không được mở, có 9 chỗ bị nối tạm sang tờ khác, đều có đánh dấu vàng. Nên mở cả bộ cùng lúc.

Sơ đồ trích được đo bằng các mạch cắt ngẫu nhiên do máy tính tạo và có đáp án sẵn, mỗi mạch từ 8 đến 58 thiết bị nằm trên 1 đến 6 tờ. Chạy đúng như người dùng làm: mở file, gõ `mạch cắt`, bấm "Vẽ sơ đồ trích". Chỉ tính là đúng khi đủ thiết bị, đúng số chân, đúng chỗ nối và không thừa gì:

| Loại file | Đúng hoàn toàn | Trong đó mạch chưa từng dùng để chỉnh ứng dụng |
|---|---|---|
| PDF chữ vẽ bằng nét | 208/208 | 60/60 |
| Bản scan giả lập 300 dpi | 35/35 | 12/12 |
| Bản scan giả lập 200 dpi | 21/21 | 8/8 |

Các mạch này chỉ dùng ký hiệu mà ứng dụng đã biết, nên bản vẽ thật có thể cho kết quả thấp hơn. Các bộ bản vẽ công khai không có đáp án cho phần này, mới kiểm tra được là vẽ xong không lỗi ở cả 1719 vị trí.

Bộ 60 tờ chữ vẽ bằng nét mở xong trong khoảng 4 giây, bộ 200 tờ trong khoảng 10 giây trên máy tính thử.

Ảnh scan và ảnh chụp ở trên được tạo bằng máy tính từ file PDF, chưa phải ảnh chụp thật.

## Giới hạn đã biết

- Mạch bên trong rơ le số, PLC không có trên bản vẽ. Khi đường mạch đi qua các thiết bị này, phần bên trong được ghi là phỏng đoán.
- Ký hiệu vẽ riêng của từng hãng có thể không nhận ra, khi đó đường mạch bị đứt tại ký hiệu và cần nối tay.
- Dây vẽ liền phía sau tiếp điểm làm tiếp điểm bị bỏ qua.
- Trên bản scan, chữ đè lên nét vẽ, hai nhãn đè lên nhau hoặc các chữ cái dính liền nhau hay bị đọc sai.
- Các tủ có sơ đồ khác nhau nhưng dùng trùng số dây không tự chia cụm được, phải khai báo trong "Cụm trang theo tủ".
- Nhãn chỉ có chữ (ví dụ TRIP) chỉ được nối khi có mặt ở đúng hai đầu dây hở, và luôn đánh dấu vàng. Tên chân (BO1, COM2) và số dây có một hoặc hai chữ số không tự nối, cần nối tay.
- Mũi tên sang trang không ghi chữ gì thì ứng dụng không biết trang đích, cần nối tay.
- Địa chỉ bị đọc thiếu một ký tự: thiếu ở tên tín hiệu hoặc số cột thì vẫn dẫn được, thiếu ở tên nhóm hoặc số tờ thì không, phải bấm "Chỉ thêm một chỗ".
- Chữ vẽ bằng nét theo phông lạ có thể đọc sai vài ký tự, nhất là chữ tiếng Việt có dấu. Tên và số trên mạch cần so lại với bản gốc.
- Hai tủ có hàng kẹp trùng tên (cùng là X1): ứng dụng so số dây và cực tính ở các cực chung để biết là một hay hai hàng kẹp. Không có số dây để so thì chỗ nối được đánh dấu vàng.
- Danh sách hiện tối đa 12 nhánh cấp song song. Sơ đồ trích thì vẽ đủ mọi nhánh.
- Sơ đồ trích vẽ kèm mạch cuộn của tối đa 8 rơ le. Rơ le khác chỉ ghi cuộn nằm ở tờ nào.
- Sơ đồ trích từ bản scan có thể sót số chân. Thiếu một trong hai số thì tờ mới ghi dấu `?`, thiếu cả hai thì ô Chân để trống, nên vẫn phải so lại với bản gốc.

## Bảo mật

- Bản vẽ được đọc ngay trong trình duyệt, không gửi đi đâu. Trang có quy tắc CSP chặn kết nối tới máy chủ khác.
- Bản vẽ đã mở được lưu trong trình duyệt của máy đó để mở lại nhanh. Dùng máy chung thì xóa trong trình đơn khi xong việc.
- Kho mã này là kho công khai. Không đưa bản vẽ thật lên đây. Thư mục `ban-ve/` đã được loại khỏi git.

## Dành cho người sửa mã

```
npm ci
npm run build                  # tạo lại index.html
npm test                       # kiểm thử phần nhận dạng và dò mạch
node test/trinh-duyet.mjs      # thử trên Chromium thật, cần Playwright, chạy sau khi build
```

| Thư mục | Nội dung |
|---|---|
| `src/core/` | Đọc PDF, DXF, ảnh scan; nhận dạng dây và ký hiệu; đặt tên; dò đường. Không phụ thuộc trình duyệt |
| `src/app/` | Giao diện |
| `test/` | Kiểm thử và bộ tạo bản vẽ mẫu |
| `mau/` | Bản vẽ mẫu, số liệu tự đặt |

Giấy phép các thư viện đi kèm nằm trong `GIAY-PHEP-THU-VIEN.txt`.
