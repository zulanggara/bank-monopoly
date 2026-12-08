# Bank Monopoli (Cloudflare Pages + D1)

```
public/            halaman (index.html) dan penghubung data (cf.js)
functions/api/     API di Pages Functions
schema.sql         tabel D1
original.html      salinan versi claude.ai sebelum diubah (tidak ikut di-deploy)
```

## Publish pertama kali

Jalankan di folder ini. Upload drag-and-drop di dashboard tidak bisa dipakai karena Functions tidak ikut.

```bash
npx wrangler@4 login
npx wrangler@4 d1 create bank-monopoli
# salin database_id yang muncul ke wrangler.toml
npx wrangler@4 d1 execute bank-monopoli --remote --file schema.sql
npx wrangler@4 d1 execute bank-monopoli --remote --file data-lama.sql   # room & riwayat lama
npx wrangler@4 pages project create bank-monopoli --production-branch main
npx wrangler@4 pages secret put BANK_KEY      # kode bank, buat yang panjang
npx wrangler@4 pages deploy --branch main
```

Update berikutnya cukup `npx wrangler@4 pages deploy --branch main`.

## Coba di laptop

```bash
echo 'BANK_KEY=bank-lokal-123' > .dev.vars
npx wrangler@4 d1 execute bank-monopoli --local --file schema.sql
npx wrangler@4 pages dev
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
2. Bagikan QR dari tab **PIN**. Pemain memilih nama dan memasukkan PIN.
3. Layar perangkat bank harus tetap menyala dan terbuka: transaksi pemain diproses di sana.

## Yang perlu diketahui

- Slot pemain terikat ke browser. Jika ganti HP atau hapus data browser, bank menekan **Lepas ikatan**.
- Nama room, saldo, dan transaksi bisa dibaca siapa pun yang tahu alamat situs. PIN tidak.
- Pembaruan masuk tiap ±1,5 detik. Paket gratis memberi 100.000 request per hari,
  kira-kira 6 jam permainan dengan 7 perangkat terbuka.
