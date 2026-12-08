# Bank Monopoli (Cloudflare Workers + D1)

```
public/            index.html, style.css (tampilan), theme.js (pilihan tema),
                   app.js (logika), cf.js (penghubung data)
src/               Worker: API (api.js), siaran perubahan (hub.js), titik masuk (worker.js)
schema.sql         tabel D1
original.html      salinan versi claude.ai sebelum diubah (tidak ikut di-deploy)
```

## Publish

Repo ini terhubung ke Cloudflare Workers: setiap push ke `main` otomatis ter-deploy
(deploy command `npx wrangler deploy`, build command kosong).

Sekali saja di awal:

1. Buat database D1 `bank-monopoli`, pasang `database_id`-nya di `wrangler.toml`.
2. Jalankan `schema.sql` (dan `data-lama.sql` untuk data lama) di Console D1.
3. Di Settings project, tambah **Secret** `BANK_KEY` (kode bank, buat yang panjang).
   Harus bertipe Secret; variabel teks biasa akan hilang saat deploy berikutnya.

Deploy manual dari laptop: `npx wrangler@4 deploy`

## Coba di laptop

```bash
echo 'BANK_KEY=bank-lokal-123' > .dev.vars
npx wrangler@4 d1 execute bank-monopoli --local --file schema.sql
npx wrangler@4 dev
```

## Data dan riwayat

- Semua room, transaksi, aset, dan PIN disimpan di D1. Deploy ulang tidak menghapusnya.
- `data-lama.sql` berisi pindahan dari claude.ai (data per 8 Desember 2026): "Room contoh" (58 transaksi)
  dan "Sini" (6 transaksi). PIN bank dan PIN pemain tetap sama; pemain cukup masuk sekali lagi.
  File ini memuat hash PIN, jadi jangan dibagikan (sudah masuk `.gitignore`).
- Untuk menyimpan riwayat game yang selesai, pakai **Akhiri permainan**.
  **Hapus room** menghapus data room itu permanen.
- Backup: `npx wrangler@4 d1 export bank-monopoli --remote --output backup.sql`

## Cara main

1. Game master buka halaman, tekan **Saya bank**, isi kode bank, lalu buat room.
2. Bagikan QR dari tab **PIN**. Pemain memilih nama dan memasukkan PIN (tidak perlu menunggu bank).
3. Setiap pemain lewat START, bank menekan **Gaji** di kartunya. Putaran pemain itu bertambah satu.
4. Layar perangkat bank sebaiknya tetap menyala dan terbuka: transaksi pemain diproses di sana.

## Yang perlu diketahui

- Slot pemain terikat ke browser. Jika ganti HP atau hapus data browser, bank menekan **Lepas ikatan**.
- Nama room, saldo, dan transaksi bisa dibaca siapa pun yang tahu alamat situs. PIN tidak.
- Perubahan dikirim langsung ke semua perangkat lewat WebSocket (Durable Object, ada di paket gratis).
  Tidak ada permintaan berulang; bila sambungan putus, halaman sementara kembali mengecek berkala.
- Putaran tiap pemain dihitung dari gaji yang diterimanya (gaji yang dikoreksi tidak dihitung).
- Riwayat penjara dicatat sejak versi ini; kejadian sebelumnya tidak ada catatannya.
