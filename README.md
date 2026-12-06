# Ladang Roh — Simulator Farming Wuxia

Sebuah game platformer farming berbasis HTML5: Anda seorang cultivator pemula di pegunungan.
Bajak petak, tanam salah satu dari 20 tanaman roh musiman, siram, panen, dan bangun ladangmu
sampai tiga meterai terbangun. Empat musim mengubah apa yang bisa kamu tanam.

## Main

Buka `index.html` di browser, atau jalankan server statis:

```bash
cd wuxia-farmer
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

Tidak ada build, dependency, atau pembangunan — vanilla JavaScript + Canvas 2D.

## Cara bermain

1. **Bajak** petak rumput dengan tombol alat Bajakan (1) atau klik/E saat berdiri di atasnya.
2. **Tanam** benih dengan slot cepat (3–6), atau buka Toko Tengkulak (B) di mana saja untuk memilih dari 20 jenis. Klik benih yang sudah dimiliki untuk memakainya; beli yang belum.
3. **Siram** tanaman dengan Gala (2). Tanaman yang kering tumbuh jauh lebih lambat.
4. **Panen** dengan Ciprat (7) saat buah matang. Panen langsung mengubah hasil menjadi **Batu Roh**.
5. Kumpulkan Batu Roh untuk membeli benih lain. Setiap tanaman hanya bisa ditanam di musimnya; lihat tabel musim di bawah.
6. Bangunkan tiga meterai dengan memanen 3 tanaman masing-masing:
   **Rumput Pedang (Semi)**, **Teratai Roh (Panen)**, dan **Buah Sembilan (Gugur)**.
   Musim berganti otomatis setiap 2 menit; indikator musim ada di pojok kanan atas.
   Saat ketiganya terbangun, ladang masuk ke tahap akhir dan permainan selesai.

Selain bertani, Anda bisa bertarung dengan serangga yang menjaga ladang (J).

## Musim dan 20 tanaman

Siklus musim berlangsung otomatis (2 menit per musim). Tanaman hanya bisa ditanam
pada musimnya; pemilihan benih ada di toko (B).

| Musim | Tanaman |
| --- | --- |
| Semi | Rumput Pedang, Bawang Abi, Teh Roh, Mawar Awan, Jamur Sinar |
| Panen | Teratai Roh, Jagung Peri, Semangka Mas, Tomat Perak, Melati Panas |
| Gugur | Buah Sembilan, Padi Emas, Pinang Manis, Cengkeh, Kamboja Gugur |
| Dingin | Melati Kendi, Terong Beku, Kopi Salju, Ganggang Salju, Mutiara Salju |

Tiga meterai dibuka dengan 3 panen masing-masing Rumput Pedang, Teratai Roh, dan
Buah Sembilan. Tipe lain hadir sebagai varietas ekonomi/eksplorasi.

## Kontrol

| Input | Aksi |
| --- | --- |
| A / D atau ← / → | Berjalan |
| SPACE | Lompat |
| J | Menyentuh / menyerang |
| E | Pakai alat di petak |
| 1–7 | Alat & benih cepat (B untuk semua 20 jenis) |
| B | Buka/tutup toko benih (20 jenis, semua musim) |
| Esc | Pause |
| M | Bunyi on/off |

## Struktur proyek

```
index.html      markup dan layar (title, toko, kemenangan, pause)
style.css       tampilan UI layar
game.js        seluruh logika permainan (renderer, sim, toko, kantor meterai)
assets/
  img/          latar belakang
  sprites/      lembar karakter (SpriteCanvas, CC0)
  audio/        efek suara dan musik
```

## Kredit aset

- **Karakter:** "Moss swordsman" sprite sheet dari [SpriteCanvas](https://spritecanvas.com/free-sprite-sheets/) — CC0 1.0.
- **Latar:** gambar geografis dari Wikimedia Commons (lisensi CC0).
- **Audio:** sfxbrew.
- **Kode, naskah, dan tata letak:** proyek ini.

Game ini dibuat untuk pendampingan belajar pengembangan game HTML5.
