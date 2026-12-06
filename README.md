# Ladang Roh — Simulator Farming Wuxia

Sebuah game platformer farming berbasis HTML5: Anda seorang cultivator pemula di pegunungan.
Bajak petak, tanam tanaman roh, siram, panen, dan bangun ladangmu sampai tiga meterai terbangun.

## Main

Buka `index.html` di browser, atau jalankan server statis:

```bash
cd ladang-roh
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

Tidak ada build, dependency, atau pembangunan — vanilla JavaScript + Canvas 2D.

## Cara bermain

1. **Bajak** petak rumput dengan tombol alat Bajakan (1) atau klik/E saat berdiri di atasnya.
2. **Tanam** benih dengan salah satu slot benih (3–6). Benih dibeli di Toko Tengkulak (B) dengan Batu Roh.
3. **Siram** tanaman dengan Gala (2). Tanaman yang kering tumbuh jauh lebih lambat.
4. **Panen** dengan Ciprat (7) saat buah matang. Panen langsung mengubah hasil menjadi **Batu Roh**.
5. Kumpulkan Batu Roh untuk membeli benih yang lebih langka: Rumput Pedang, Teratai Roh,
   Buah Sembilan, dan Melati Kendi.
6. Bangunkan tiga meterai dengan memanen 3 tanaman masing-masing:
   **Rumput Pedang (3)**, **Teratai Roh (3)**, dan **Buah Sembilan (3)**.
   Saat ketiganya terbangun, ladang masuk ke tahap akhir dan permainan selesai.

Selain bertani, Anda bisa bertarung dengan serangga yang menjaga ladang (J).

## Kontrol

| Input | Aksi |
| --- | --- |
| A / D atau ← / → | Berjalan |
| SPACE | Lompat |
| J | Menyentuh / menyerang |
| E | Pakai alat di petak |
| 1–7 | Alat dan benih |
| B | Buka/tutup toko |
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
