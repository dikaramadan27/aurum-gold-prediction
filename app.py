"""AURUM: Flask API untuk data Gold Futures (GC=F) dan model LSTM.
# Modul backend AURUM untuk pengambilan data dan API.
Catatan: nilai prediksi bersifat eksperimental/edukatif, bukan saran investasi.
"""
from __future__ import annotations

import os
import threading
import time
from io import BytesIO
from typing import Any

import numpy as np
import pandas as pd
import yfinance as yf
from flask import Flask, jsonify, render_template, request, send_file
from sklearn.metrics import mean_absolute_error, mean_absolute_percentage_error, mean_squared_error, r2_score
from sklearn.preprocessing import MinMaxScaler
from pandas.tseries.offsets import BDay

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
import tensorflow as tf

app = Flask(__name__)
app.config["JSON_SORT_KEYS"] = False

TICKER = "GC=F"  # Gold Futures di Yahoo Finance
LOOKBACK = 60
ALLOWED_PERIODS = {"1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "max"}
ALLOWED_INTERVALS = {"1d", "1wk", "1mo"}
CACHE_TTL_SECONDS = 30 * 60
_MODEL_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_CACHE_LOCK = threading.Lock()


def load_prices(period: str = "1y", interval: str = "1d") -> pd.DataFrame:
    """Ambil OHLCV dari Yahoo Finance via yfinance dan normalkan nama kolom."""
    if period not in ALLOWED_PERIODS:
        raise ValueError(f"Periode '{period}' tidak didukung.")
    if interval not in ALLOWED_INTERVALS:
        raise ValueError(f"Interval '{interval}' tidak didukung.")

    try:
        frame = yf.Ticker(TICKER).history(
            period=period,
            interval=interval,
            auto_adjust=False,
            actions=False,
            raise_errors=True,
        )
    except Exception as exc:
        raise RuntimeError(
            "Tidak berhasil mengambil data dari Yahoo Finance. Periksa koneksi internet, "
            "lalu coba lagi."
        ) from exc

    if frame is None or frame.empty or "Close" not in frame.columns:
        raise RuntimeError(
            "Data Gold Futures (GC=F) belum tersedia dari Yahoo Finance untuk periode tersebut."
        )

    frame = frame.copy()
    if isinstance(frame.columns, pd.MultiIndex):
        frame.columns = frame.columns.get_level_values(0)
    frame.index = pd.to_datetime(frame.index)
    if frame.index.tz is not None:
        frame.index = frame.index.tz_localize(None)
    frame = frame[~frame.index.duplicated(keep="last")].sort_index()

    for col in ("Open", "High", "Low", "Close", "Volume"):
        if col not in frame.columns:
            frame[col] = np.nan if col != "Volume" else 0
    frame = frame[["Open", "High", "Low", "Close", "Volume"]]
    frame = frame.replace([np.inf, -np.inf], np.nan).dropna(subset=["Close"])
    if frame.empty:
        raise RuntimeError("Tidak ada baris harga valid untuk ditampilkan.")
    return frame


def json_history(frame: pd.DataFrame) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for dt, row in frame.iterrows():
        def val(column: str) -> float | None:
            value = row.get(column)
            return float(value) if pd.notna(value) else None

        volume = val("Volume")
        rows.append({
            "date": pd.Timestamp(dt).strftime("%Y-%m-%d"),
            "open": val("Open"),
            "high": val("High"),
            "low": val("Low"),
            "close": val("Close"),
            "volume": int(volume) if volume is not None else 0,
        })
    return rows


def train_lstm(period: str) -> dict[str, Any]:
    """Latih LSTM untuk memprediksi satu langkah harga Close berikutnya."""
    frame = load_prices(period=period, interval="1d")
    close = frame["Close"].astype("float32").to_numpy().reshape(-1, 1)
    if len(close) < LOOKBACK + 40:
        raise RuntimeError(
            f"Data hanya memiliki {len(close)} baris. Gunakan periode minimal 1 tahun "
            "agar pelatihan dan evaluasi LSTM memiliki cukup data."
        )

    split_at = int(len(close) * 0.8)
    split_at = max(LOOKBACK + 1, min(split_at, len(close) - 1))
    # Fit scaler hanya pada train split agar statistik data uji tidak bocor ke preprocessing.
    scaler = MinMaxScaler(feature_range=(0, 1))
    scaler.fit(close[:split_at])
    scaled = scaler.transform(close).astype("float32")

    train_x, train_y = [], []
    for target_index in range(LOOKBACK, split_at):
        train_x.append(scaled[target_index - LOOKBACK:target_index, 0])
        train_y.append(scaled[target_index, 0])

    test_x, test_y = [], []
    for target_index in range(split_at, len(scaled)):
        test_x.append(scaled[target_index - LOOKBACK:target_index, 0])
        test_y.append(scaled[target_index, 0])

    if not train_x or not test_x:
        raise RuntimeError("Data belum cukup untuk membagi data latih dan data uji.")

    X_train = np.asarray(train_x, dtype="float32").reshape(-1, LOOKBACK, 1)
    y_train = np.asarray(train_y, dtype="float32")
    X_test = np.asarray(test_x, dtype="float32").reshape(-1, LOOKBACK, 1)
    y_test = np.asarray(test_y, dtype="float32").reshape(-1, 1)

    # Seed membantu reproduksibilitas, namun hasil dapat berbeda antar perangkat/versi TensorFlow.
    tf.keras.utils.set_random_seed(42)
    model = tf.keras.Sequential([
        tf.keras.layers.Input(shape=(LOOKBACK, 1)),
        tf.keras.layers.LSTM(32, return_sequences=True),
        tf.keras.layers.Dropout(0.15),
        tf.keras.layers.LSTM(16),
        tf.keras.layers.Dense(1),
    ])
    model.compile(optimizer=tf.keras.optimizers.Adam(learning_rate=0.001), loss="mean_squared_error")
    model.fit(
        X_train,
        y_train,
        epochs=12,
        batch_size=32,
        shuffle=False,
        verbose=0,
        callbacks=[tf.keras.callbacks.EarlyStopping(monitor="loss", patience=3, restore_best_weights=True)],
    )

    pred_scaled = model.predict(X_test, verbose=0)
    actual = scaler.inverse_transform(y_test).reshape(-1)
    predicted = scaler.inverse_transform(pred_scaled).reshape(-1)

    mae = float(mean_absolute_error(actual, predicted))
    rmse = float(np.sqrt(mean_squared_error(actual, predicted)))
    mape = float(mean_absolute_percentage_error(actual, predicted) * 100)
    r2 = float(r2_score(actual, predicted)) if len(actual) > 1 else 0.0

    next_window = scaled[-LOOKBACK:].reshape(1, LOOKBACK, 1)
    next_scaled = model.predict(next_window, verbose=0)
    next_price = float(scaler.inverse_transform(next_scaled)[0, 0])
    last_date = pd.Timestamp(frame.index[-1])
    forecast_date = (last_date + BDay(1)).strftime("%Y-%m-%d")

    # Ambil bagian terakhir dari data uji agar grafik tetap ringan dan responsif.
    start = max(0, len(actual) - 120)
    test_dates = [pd.Timestamp(d).strftime("%Y-%m-%d") for d in frame.index[split_at:][start:]]
    actual_tail = actual[start:]
    predicted_tail = predicted[start:]

    return {
        "ticker": TICKER,
        "period": period,
        "trained_at": time.time(),
        "forecast": {"date": forecast_date, "price": next_price},
        "metrics": {"mae": mae, "rmse": rmse, "mape": mape, "r2": r2},
        "test_series": {
            "dates": test_dates,
            "actual": [float(v) for v in actual_tail],
            "predicted": [float(v) for v in predicted_tail],
        },
        "data_points": int(len(frame)),
        "training_points": int(len(train_x)),
        "test_points": int(len(test_x)),
        "last_data_date": pd.Timestamp(frame.index[-1]).strftime("%Y-%m-%d"),
    }


def get_model_result(period: str) -> dict[str, Any]:
    with _CACHE_LOCK:
        cached = _MODEL_CACHE.get(period)
        if cached and time.time() - cached[0] < CACHE_TTL_SECONDS:
            return cached[1]

    # Train outside lock? A single-process Flask development server avoids duplicate requests
    # by retaining a short critical section around training.
    with _CACHE_LOCK:
        cached = _MODEL_CACHE.get(period)
        if cached and time.time() - cached[0] < CACHE_TTL_SECONDS:
            return cached[1]
        result = train_lstm(period)
        _MODEL_CACHE[period] = (time.time(), result)
        return result


def error_response(exc: Exception, status: int = 500):
    return jsonify({"error": str(exc)}), status


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/api/history")
def api_history():
    period = request.args.get("period", "1y")
    interval = request.args.get("interval", "1d")
    try:
        frame = load_prices(period, interval)
        rows = json_history(frame)
        return jsonify({
            "ticker": TICKER,
            "period": period,
            "interval": interval,
            "count": len(rows),
            "data": rows,
        })
    except ValueError as exc:
        return error_response(exc, 400)
    except Exception as exc:
        return error_response(exc, 503)


@app.get("/api/download")
def api_download():
    period = request.args.get("period", "1y")
    interval = request.args.get("interval", "1d")
    try:
        frame = load_prices(period, interval)
        output = frame.copy()
        output.index.name = "Date"
        buffer = BytesIO(output.to_csv().encode("utf-8"))
        buffer.seek(0)
        return send_file(
            buffer,
            mimetype="text/csv",
            as_attachment=True,
            download_name=f"gold_futures_{period}_{interval}.csv",
        )
    except ValueError as exc:
        return error_response(exc, 400)
    except Exception as exc:
        return error_response(exc, 503)


@app.get("/api/predict")
def api_predict():
    period = request.args.get("period", "5y")
    try:
        result = get_model_result(period)
        return jsonify(result)
    except ValueError as exc:
        return error_response(exc, 400)
    except Exception as exc:
        return error_response(exc, 503)


@app.get("/api/evaluation")
def api_evaluation():
    period = request.args.get("period", "5y")
    try:
        result = get_model_result(period)
        return jsonify({
            "ticker": result["ticker"],
            "period": result["period"],
            "metrics": result["metrics"],
            "test_series": result["test_series"],
            "data_points": result["data_points"],
            "training_points": result["training_points"],
            "test_points": result["test_points"],
            "last_data_date": result["last_data_date"],
        })
    except ValueError as exc:
        return error_response(exc, 400)
    except Exception as exc:
        return error_response(exc, 503)


if __name__ == "__main__":
    # Gunakan server WSGI (mis. gunicorn) untuk deployment; Flask debug hanya untuk lokal.
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", "5000")), debug=True)
