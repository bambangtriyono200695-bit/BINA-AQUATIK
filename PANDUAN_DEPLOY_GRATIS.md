# Panduan Online Gratis 100% — Bina Aquatik SC

Aplikasi **Bina Aquatik SC** tidak memerlukan server berbayar. Anda dapat mempublikasikannya **gratis tanpa kartu kredit** menggunakan **Vercel** atau **Netlify**.

## Langkah 1: Kirim Aplikasi ke GitHub
1. Klik tombol **GitHub** di chat AI Studio ini.
2. Login ke akun GitHub Anda (jika belum punya, daftar gratis di https://github.com).
3. Buat repositori baru (misalnya `bina-aquatik-sc`) lalu kirim kode aplikasi ke sana.

## Langkah 2: Online-kan Gratis di Vercel (Paling Mudah)
1. Buka https://vercel.com lalu klik **Sign Up** → pilih **Continue with GitHub** (gratis, tanpa kartu kredit).
2. Klik **Add New → Project**.
3. Pilih repositori `bina-aquatik-sc` lalu klik **Import**.
4. Konfigurasi sudah otomatis terbaca dari file `vercel.json` (`Build: npm run build`, `Output: dist`). Langsung klik **Deploy**.
5. Tunggu sekitar 1–2 menit. Anda akan langsung mendapatkan **link publik gratis**, misalnya:
   `https://bina-aquatik-sc.vercel.app`

## Langkah 3: Aktifkan Login Google di Domain Gratis
Agar tombol **Masuk Google** berjalan di link baru tersebut:
1. Buka Firebase Console: `https://console.firebase.google.com/project/jovial-set-44flp/authentication/settings`
2. Pada bagian **Authorized domains**, klik **Add domain**.
3. Masukkan domain hasil Vercel Anda (tanpa `https://`), contoh: `bina-aquatik-sc.vercel.app`.
4. Klik **Add**.

## Selesai!
Bagikan link `https://bina-aquatik-sc.vercel.app` ke grup WhatsApp orang tua.
- Orang tua bisa langsung membuka halaman **Portal Orang Tua** dan mengecek catatan PB, sisa pertemuan kelas Pemula, rapor evaluasi, jadwal, event, serta pengumuman **tanpa perlu login & tanpa melewati AI Studio**.
- Admin (`bambangtriyono200695@gmail.com`) tinggal klik **Masuk Google** untuk mengelola seluruh data klub.
