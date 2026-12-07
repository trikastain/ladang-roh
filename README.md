# Ladang Roh — Simulator Farming Wuxia

Sebuah game platformer farming berbasis HTML5: Anda seorang cultivator pemula di pegunungan.
Bajak petak, tanam salah satu dari 32 tanaman (20 tanaman roh dan 12 herbal), pupuk, siram,
panen, dan bangun ladangmu sampai tiga meterai terbangun. Empat musim mengubah apa yang bisa kamu tanam.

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
2. **Tanam** benih dengan slot cepat (3–6), atau buka Toko Tengkulak (B) di mana saja untuk memilih dari 32 jenis. Klik benih yang sudah dimiliki untuk memakainya; beli yang belum.
3. **Siram** tanaman dengan Gangguan (2). Tanaman yang kering tumbuh jauh lebih lambat.
4. **Pupuk** tanaman yang sedang tumbuh: pilih pupuk dengan tombol 8 lalu Q untuk ganti jenis, dan tekan E di petak. Setiap tanaman hanya bisa dipupuk sekali. Pupuk mempercepat tumbuh dan/atau menambah hasil panen.
5. **Panen** dengan alat Panen (tombol 7) saat tanaman matang. Panen langsung mengubah hasil menjadi **Batu Roh**. Herbal baru dicatat di koleksi setelah panen pertama.
6. **Racun Hama** (X) membasmi semua hama yang sedang menyerang ladang. Dibeli di tab Pupuk & Obat.
7. Kumpulkan Batu Roh untuk membeli benih, pupuk, dan peningkatan. Setiap tanaman hanya bisa ditanam di musimnya; lihat tabel musim di bawah.
8. Bangunkan tiga meterai dengan memanen 3 tanaman masing-masing:
   **Rumput Pedang (Semi)**, **Teratai Roh (Panen)**, dan **Buah Sembilan (Gugur)**.
   Musim berganti otomatis setiap 2 menit; indikator musim ada di pojok kanan atas.
   Saat ketiganya terbangun, ladang masuk ke tahap akhir dan permainan selesai.

Selain bertani, Anda bisa bertarung dengan serangga yang menjaga ladang (J).

## Toko Tengkulak

Toko punya empat tab:

- **Benih**: 20 tanaman roh.
- **Herbal**: 12 tanaman herbal. Nama asli tersembunyi sampai dipanen sekali.
- **Pupuk & Obat**: pupuk dan Racun Hama.
- **Peralatan**: peningkatan permanen, sekali beli dan berlaku di semua permainan.

### Pupuk

| Pupuk | Harga | Tumbuh | Hasil |
| --- | --- | --- | --- |
| Kompos Daun | 60 | +25% | — |
| Pupuk Kandang | 110 | +15% | +10% |
| NPK Super | 180 | +50% | — |
| Kompos Herbal | 200 | +30% | +25% |
| Pupuk Bioaktif Roh | 420 | +60% | +40% |

### Peningkatan permanen

| Peningkatan | Harga | Efek |
| --- | --- | --- |
| Gayung Roh | 400 | Menyiram 3 petak sekaligus |
| Orang-orangan Sawah | 350 | Hama datang setengah lebih jarang |
| Lumbung Roh | 500 | Hasil panen Batu Roh +15% |
| Penyiram Otomatis | 900 | Semua tanaman tersiram tiap 25 detik |

### Racun Hama

Harga 40 Batu Roh per botol. Tekan X saat bermain untuk membasmi semua hama di ladang.

## Musim dan tanaman

Siklus musim berlangsung otomatis (2 menit per musim). Tanaman hanya bisa ditanam
pada musimnya; pemilihan benih ada di toko (B).

| Musim | Tanaman roh | Tanaman herbal |
| --- | --- | --- |
| Semi | Rumput Pedang, Bawang Abi, Teh Roh, Mawar Awan, Jamur Sinar | Jahe Roh, Kunyit Giok, Kumis Kucing |
| Panen | Teratai Roh, Jagung Peri, Semangka Mas, Tomat Perak, Melati Panas | Temulawak Emas, Sereh Angin, Pegagan Hijau |
| Gugur | Buah Sembilan, Padi Emas, Pinang Manis, Cengkeh, Kamboja Gugur | Kencur Kabut, Sambiloto Pahit, Lengkuas Api |
| Dingin | Melati Kendi, Terong Beku, Kopi Salju, Ganggang Salju, Mutiara Salju | Brotowali Biru, Meniran Salju, Sirih Embun |

Tiga meterai dibuka dengan 3 panen masing-masing Rumput Pedang, Teratai Roh, dan
Buah Sembilan. Tipe lain hadir sebagai varietas ekonomi/eksplorasi.

## Kontrol

| Input | Aksi |
| --- | --- |
| A / D atau ← / → | Berjalan |
| SPACE | Lompat |
| J | Menyentuh / menyerang |
| E | Pakai alat di petak |
| 1–8 | Alat, benih cepat, dan pupuk (8) |
| Q | Ganti jenis pupuk yang dipakai |
| X | Pakai Racun Hama |
| B | Buka/tutup toko (benih, herbal, pupuk, peralatan) |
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
