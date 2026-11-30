# AURUM - Analisis dan Prediksi Harga Emas

AURUM adalah aplikasi web untuk menampilkan data historis Gold Futures (GC=F) dan melakukan prediksi harga menggunakan model Long Short-Term Memory (LSTM).

## Fitur

- Dashboard ringkasan harga emas
- Data historis Gold Futures dari Yahoo Finance
- Filter periode dan interval data
- Download data dalam format CSV
- Prediksi harga hari perdagangan berikutnya
- Evaluasi model menggunakan MAE, RMSE, MAPE, dan R²
- Grafik harga aktual dan prediksi

## Teknologi

- Python
- Flask
- Pandas dan NumPy
- TensorFlow/Keras
- Scikit-learn
- yfinance
- HTML, CSS, JavaScript
- Chart.js

## Cara Menjalankan di Windows

1. Pastikan Python sudah terpasang.
2. Buat dan aktifkan virtual environment:

   ```bash
   python -m venv .venv
   .venv\\Scripts\\activate
   ```

3. Install dependency:

   ```bash
   pip install -r requirements.txt
   ```

4. Jalankan aplikasi:

   ```bash
   python app.py
   ```

5. Buka browser pada alamat:

   ```text
   http://127.0.0.1:5000
   ```

## Cara Menjalankan di Linux/macOS

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

Kemudian buka `http://127.0.0.1:5000`.

## Pembagian Tugas Kelompok

- Anggota 1: Backend Flask, API, dan pengambilan data
- Anggota 2: Model LSTM dan evaluasi prediksi
- Anggota 3: Frontend dashboard, grafik, dan UI/UX
- Anggota 4: Testing, dokumentasi, dan laporan

## Branch Kolaborasi

- `feature/backend-api`
- `feature/lstm-evaluation`
- `feature/frontend-dashboard`
- `feature/testing-documentation`

## Catatan

Data dan hasil prediksi digunakan untuk keperluan edukasi/penelitian, bukan sebagai saran investasi. Data harga diambil dari Yahoo Finance sehingga memerlukan koneksi internet.

## Hasil Pengujian

- Halaman Beranda: berhasil ditampilkan
- Data Harga Emas: berhasil mengambil data dari Yahoo Finance
- Prediksi LSTM: berhasil dijalankan
- Evaluasi Model: berhasil menampilkan MAE, RMSE, MAPE, dan R²
- Download CSV: berhasil digunakan
