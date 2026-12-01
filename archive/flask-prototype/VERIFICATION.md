# Verifikasi dan bahan rekaman

**23 tes otomatis lulus** pada workspace dan pada salinan source bersih di direktori sementara dengan runtime yang sama. Terdiri dari 20 tes Python dan 3 tes JavaScript. Pemeriksaan Ruff dan parser JavaScript lulus. Preview landing yang dibangun ulang dari salinan bersih identik byte per byte. Instalasi SDK dari registry dan verifikasi visual browser masih terpisah.

Kontras yang dihitung dari lima pasangan token utama adalah 17,00:1 untuk teks utama/canvas, 8,09:1 untuk teks sekunder/panel aktif, 11,10:1 untuk teks tombol/mint, 8,42:1 untuk coral/panel dan 11,05:1 untuk amber/panel.

## Building Blocks Tested

| Area | Hasil sesi lokal |
| --- | --- |
| Fixture dan endpoint | Test client Flask membaca array Before dan After aktual dari route yang juga dipanggil UI. |
| Run Task #42 | Regression detected, Before 2/2 dan After 1/2. Bukti After /1/completed, id 42, expected true, actual false. Sesudah perbaikan, Expectation preserved. |
| Evaluator | Tiga operator, lima putusan, strict type, field hilang, ID berulang, JSON Pointer, array kosong, panjang berbeda dan truncation diuji. |
| Data pesanan | Tes rule status equals "paid" mendeteksi pending di kandidat. Interpretasi bahasa alami untuk data ini masih memerlukan provider. |
| Validasi | JSON rusak, duplicate key ter-escape, struktur nested, top-level salah, 501 item, jumlah field dan ukuran melampaui batas diuji. |
| Recovery | Ketiadaan konfigurasi menghasilkan 503. Tes mensimulasikan timeout, malformed worker output, dan kuota dengan retryAfter. |
| Latensi evaluator | 100 pengulangan di Python 3.14.6, 500 item per sisi, semua gagal. Median 1,225 ms dan maksimum 2,296 ms. Mengukur validasi serta evaluasi Python, di luar HTTP dan model. |
| Callback adapter | Lima tes dengan dispatcher khusus pengujian memeriksa tiga bentuk rule, satu callback per putaran, klarifikasi, konfirmasi field absen dan penolakan literal kompleks. |
| SDK dan provider | Adapter dan skrip live check tersedia. Paket SDK absen, lookup DNS PyPI/GitHub gagal dari proses lokal dan belum ada konfigurasi provider. Nol inferensi terukur. |
| Visual | Referensi landing publik diperiksa. CSS menentukan breakpoint 760 px, hero 64/68 dan 38/42, grid editor dan fokus keyboard. Browser dalam sesi ini mengalami timeout ke localhost. Inspeksi visual hasil render di empat lebar, zoom 200% dan uji clipboard browser tetap terbuka. |
| Release | Flask mencapai status listening secara lokal. Publikasi HTTPS, clean install dependensi online, video model live dan sesi dengan lima pengguna belum dijalankan. |

## What We Learned

1. Menguji aplikasi dengan SDK/provider belum dikonfigurasi menghasilkan 503 dan request ID. Status proses tetap sehat. Memisahkan health, config readiness dan satu smoke test model mencegah status proses dianggap bukti bahwa model melakukan tool call.
2. Saat pengujian timeout dan retry, Windows menolak pembersihan database sementara karena context manager SQLite masih memegang file. Menutup koneksi secara eksplisit memperbaiki kasus tersebut dan tes kuota lulus. Ini temuan pada integrasi Oryn.
3. Dua aspek SDK untuk dibuktikan pada provider nyata adalah jumlah tool callback per turn dan retensi sesi setelah run. Adapter menerima tepat satu callback dan membuang direktori kerja sementara. Belum ada hasil eksperimen SDK yang mendukung klaim tentang reliabilitas atau latensi provider.

## Bahan rekaman 2 menit

| Waktu | Aksi dan narasi |
| --- | --- |
| 0:00–0:15 | Buka landing. Tunjukkan pertanyaan tentang HTTP 200 dan klik Try live example. |
| 0:15–0:45 | Perlihatkan dua respons 200 yang benar-benar dimuat. Baca ekspektasi, klik Interpret rule dengan provider aktif, lalu jelaskan hasil tool equals. |
| 0:45–1:10 | Klik Confirm & run. Buka bukti /1/completed, tunjukkan Task 42 dan Copy report. |
| 1:10–1:35 | Ganti false pada After menjadi true. Perlihatkan hasil stale, interpretasikan ulang dan verifikasi 2/2 pada kedua sisi. |
| 1:35–2:00 | Tunjukkan request ID, durasi yang terukur, versi SDK, nama model dan perintah reproduksi. Sertakan URL hanya sesudah smoke test publik berhasil. |

## Pemeriksaan sebelum submission

Uji provider dengan fixture, ekspektasi ambigu, kondisi ganda dan field yang hilang. Catat model, versi SDK, request ID, tool, durasi, ekspektasi dan observasi. Jalankan skrip 10 sampel hanya dengan kuota yang disetujui. Pastikan trace, log proxy, dan file di luar direktori sementara bersih dari marker sintetis. Lakukan uji 360, 390, 768 dan 1440 px, keyboard, retry, penolakan clipboard, penggantian draft serta refresh. Untuk uji kegunaan catat waktu dan titik kebingungan lima partisipan secara individual. Target 4/5 dalam 60 detik masih merupakan target.
