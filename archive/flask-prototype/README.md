# Oryn

Oryn memeriksa apakah dua respons API memenuhi satu ekspektasi. Agen mengusulkan kondisi. Setelah developer mengonfirmasinya, Python memeriksa setiap objek dan menunjukkan JSON Pointer ke nilai yang gagal.

[Buka preview landing mandiri](Oryn-preview.html). Preview mencakup stylesheet dan logo. Tombol demo mengarah ke server lokal. Perbarui preview dengan <code>node scripts/preview.mjs</code> setelah mengubah frontend.

## Jalankan di Windows

Di folder proyek ini, jalankan:

```powershell
.\start.ps1
```

Buka **http://127.0.0.1:8080/**. Launcher memilih virtual environment proyek, lalu Anaconda pengguna, lalu Python pada PATH. Instalasi Anaconda pada workstation ini sudah memiliki Flask. Frontend memakai ES modules dan CSS statis. Tidak ada instalasi npm atau build frontend.

**Coba contoh.** Klik **Try live example → Interpret rule**. Dengan provider aktif, periksa proposal lalu klik **Confirm & run**. Jika provider belum tersedia, pilih **Review saved example rule** untuk mencoba evaluator dengan kondisi Task #42 yang sudah diterbitkan. Mode ini diberi label di UI dan tidak menghasilkan bukti eksekusi model. Untuk JSON milik sendiri ketika provider offline, gunakan **Choose rule manually**, pilih field, operator dan literal, lalu review dan konfirmasi. Ganti `false` dengan `true`, ulangi, dan perhatikan perubahan putusan.

**Bawa data sendiri.** **Use my responses** membuka dua editor kosong. Untuk contoh pesanan, masukkan `[{"id":7,"status":"paid"}]` dan `[{"id":9,"status":"pending"}]`. Masukkan `Every order must have status equal to "paid".` Setelah provider mengusulkan `equals` untuk `status`, jalankan dan periksa `/0/status`.

## Setup pada mesin baru

Gunakan Python 3.11+ dan Node untuk tes frontend. Core lokal diuji dengan Anaconda Python 3.14.6 dan Node 24.14.1. Pada PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\start.ps1
```

Untuk evaluator dan UI tanpa SDK, instal `requirements.lock` saja. Paket web core dipin lengkap di sana. `requirements.txt` menambahkan versi SDK dan server WSGI. Dependency transitif SDK belum dibekukan karena registry tidak dapat dijangkau dari lingkungan verifikasi ini.

## Mengaktifkan interpretasi model

1. Jalankan `.\.venv\Scripts\openminion setup --list-providers`. Pilih provider dengan dukungan tool calling dan model yang dapat diakses. Portal bersifat opsional.
2. Jalankan `.\.venv\Scripts\openminion setup` di mesin pemilik. Pilih provider dan model, lalu konfigurasi kredensial melalui fasilitas provider di server. Cek model dengan `openminion doctor --check-turn --json` pada konfigurasi yang sama. Panggilan provider dapat memakai kuota.
3. Tetapkan `$env:ORYN_AGENT_CONFIG` ke path absolut konfigurasi privat yang dibuat SDK, misalnya `$env:ORYN_AGENT_CONFIG = Join-Path $env:USERPROFILE '.openminion\agents.json'`. Mulai ulang server. `.env.example` mendokumentasikan opsi proses. Aplikasi membaca environment server. File contoh tidak dimuat otomatis.
4. Operator dapat menjalankan `python scripts/live_check.py` untuk satu interpretasi riil. Untuk pengukuran 10 permintaan, gunakan `--samples 10`. Gunakan `--base https://HOST` untuk target deploy. Skrip memeriksa rule kanonik sebelum mengirim fixture ke evaluator. Output mencatat request ID, tool, waktu dan putusan.
5. Gunakan profil SDK khusus dengan tool tambahan dan MCP dinonaktifkan, scope read-only dan konfigurasi tanpa ekspor tracing. Periksa kebijakan retensi provider yang dipilih sebelum memakai data pengguna. Simpan secret di environment atau konfigurasi privat server.

SDK dipin ke `openminion==0.1.24`, publikasi commit `a52088443c67a47c8fbf660f47ec6f748b3247f3`. Adapter memakai `openminion.Agent`, `@tool(min_scope="READ_ONLY", idempotent=True)`, `config_path`, `session_id` dan `Agent.run`. SDK mendokumentasikan sesi yang persisten. Setiap permintaan di Oryn mendapat proses, direktori kerja, `OPENMINION_HOME` dan `OPENMINION_DATA_ROOT` sementara; parent membersihkan direktori saat selesai atau timeout. Format izin dan retensi efektif pada provider nyata perlu diverifikasi saat onboarding. [Dokumentasi SDK](https://pypi.org/project/openminion/0.1.24/)

## Kontrak layanan

| Route | Input dan respons |
| --- | --- |
| GET / dan /app | Landing dan workspace. Query `example=tasks` memuat contoh, `mode=paste` mulai kosong. |
| GET /api/demo/tasks/before dan /after | Fixture JSON dengan ID 41 dan 42. |
| GET /healthz dan /readyz | Proses aktif, lalu pemeriksaan paket SDK dan file konfigurasi. Readiness tidak memanggil model. |
| POST /api/interpret | `expectation`, `fields: [{name,types}]`, `revision`, opsional `confirmedField`. Hasil `rule` atau `clarify` disertai request ID dan revisi. |
| POST /api/run | Dua array, rule terkonfirmasi dan revisi. Menghasilkan verdict, hitungan, maksimal 20 bukti per sisi dan jumlah sisanya. |

Contoh payload run:

```json
{"before":[{"id":42,"completed":true}],"after":[{"id":42,"completed":false}],"rule":{"op":"equals","field":"completed","value":true},"revision":1}
```

Operator yang diterima adalah `exists`, `type` (atribut `type`), dan `equals` (atribut `value`). Array kosong menghasilkan Inconclusive. Equality membedakan boolean, number, string dan null. Batas per editor 128 KiB, 500 item dan 100 nama field gabungan. Formatter mempertahankan token angka. Error memuat `code`, `message` dan `requestId`. Kode HTTP mencakup 400, 413, 422, 429, 503, dan 504. Retry mempertahankan draft di memori tab.

## Tes dan hasil

```powershell
.\test.ps1
```

Tes browser opsional memakai Playwright Python. Dengan server aktif, jalankan <code>python -m pip install playwright</code>, <code>python -m playwright install chromium</code>, lalu <code>python tests/render_smoke.py</code>. Suite ini memakai proposal fixture khusus tes, memanggil evaluator aktual, dan memeriksa empat viewport serta recovery.

Lintas platform: `python -m unittest discover -s tests -v` dan `node --test tests/frontend.mjs`. Lihat [laporan pengujian](VERIFICATION.md) untuk bukti aktual, keterbatasan dan bahan rekaman.

## Deploy dan rollback

Build frontend sudah berupa source statis siap saji. Untuk container:

```sh
docker build -t oryn:release .
docker run --rm -p 8080:8080 --mount type=bind,src=/absolute/private/agents.json,dst=/run/secrets/agents.json,readonly -e ORYN_AGENT_CONFIG=/run/secrets/agents.json oryn:release
```

Provision credential provider melalui secret manager host. Pasang satu instance di belakang reverse proxy HTTPS. Mount `ORYN_QUOTA_DB` pada volume writable yang bertahan antar-restart. Default 6 interpretasi per menit per alamat koneksi dan 100 per hari UTC untuk seluruh layanan. Di belakang proxy, klien dapat berbagi kuota alamat proxy. Tetapkan budget moneter/token pada provider juga karena satu sesi SDK dapat menggunakan beberapa turn. Jangan aktifkan request-body logging pada proxy.

Saat merilis, catat Git SHA, image digest, provider/model dan URL. Uji `/healthz`, `/readyz`, skrip live check, kedua jalur masuk di browser privat dan laporan Markdown. Rollback dengan redeploy image digest sebelumnya dan config provider yang kompatibel. File konfigurasi dan kuota berada di luar image. Belum ada deployment atau SHA publik dari sesi ini.

## Referensi desain

Landing mengikuti urutan hero terpusat, dua jalur masuk, preview produk lebar dan pengulangan CTA pada [Hoppscotch](https://hoppscotch.com/). Workspace mengambil pola input dan respons pada [dokumentasi REST](https://docs.hoppscotch.io/documentation/features/rest-api-testing). Warna mint, coral, isi contoh, skala huruf, batas 760 px dan perilaku editor mengikuti PRD Oryn. Font memakai Inter dan IBM Plex Mono jika terpasang dengan fallback sistem.
