// Modul frontend untuk dashboard AURUM.
(() => {
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const charts = {};
  const state = { history: null, historyKey: '', prediction: null, evaluation: null };
  const money = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

  function formatDate(value, options = { day: '2-digit', month: 'short', year: 'numeric' }) {
    if (!value) return '—';
    const [y, m, d] = value.slice(0, 10).split('-').map(Number);
    return new Intl.DateTimeFormat('id-ID', options).format(new Date(y, m - 1, d));
  }

  function message(text, type = 'error') {
    const box = $('#global-message');
    box.textContent = text;
    box.className = `message ${type}`;
    box.hidden = false;
    if (type !== 'error') window.setTimeout(() => { box.hidden = true; }, 6500);
  }

  function clearMessage() {
    const box = $('#global-message');
    box.hidden = true;
    box.textContent = '';
  }

  async function api(url) {
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    const type = response.headers.get('content-type') || '';
    const body = type.includes('application/json') ? await response.json() : {};
    if (!response.ok) throw new Error(body.error || `Permintaan gagal (${response.status}).`);
    return body;
  }

  function navigate(name) {
    const labels = { beranda: 'Beranda', data: 'Data Harga Emas', prediksi: 'Prediksi Harga', evaluasi: 'Evaluasi Model' };
    $$('.screen').forEach((section) => {
      const active = section.id === `screen-${name}`;
      section.hidden = !active;
      section.classList.toggle('active', active);
    });
    $$('.nav-link').forEach((button) => button.classList.toggle('active', button.dataset.screen === name));
    $('#page-title').textContent = labels[name] || 'AURUM';
    clearMessage();
    if (name === 'data') loadHistory();
    if (name === 'evaluasi' && !state.evaluation) loadEvaluation();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function makeChart(id, labels, datasets, yTitle = 'Harga (USD/oz)') {
    if (typeof Chart === 'undefined') {
      message('Grafik belum dapat dimuat. Periksa koneksi internet untuk mengambil Chart.js.');
      return;
    }
    const canvas = document.getElementById(id);
    if (!canvas) return;
    if (charts[id]) {
      charts[id].data.labels = labels;
      charts[id].data.datasets = datasets;
      charts[id].update();
      return;
    }
    charts[id] = new Chart(canvas, {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 260 },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: datasets.length > 1, position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 8, boxHeight: 3, color: '#738095', font: { family: 'DM Sans', size: 10 } } },
          tooltip: { callbacks: { label: (context) => `${context.dataset.label || 'Harga'}: $${money.format(context.parsed.y)} / oz` } }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#8490a0', maxTicksLimit: 7, maxRotation: 0, font: { size: 9 } }, border: { color: '#dfe4ea' } },
          y: { title: { display: true, text: yTitle, color: '#738095', font: { size: 9 } }, grid: { color: '#edf0f3' }, ticks: { color: '#8490a0', maxTicksLimit: 6, font: { size: 9 }, callback: (v) => number.format(v) }, border: { display: false } }
        }
      }
    });
  }

  function singleDataset(values, label = 'Harga penutupan') {
    return [{ label, data: values, borderColor: '#c99d19', backgroundColor: 'rgba(201,157,25,.10)', borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, fill: true, tension: .22 }];
  }

  function renderDashboard(data) {
    const rows = data.data || [];
    if (!rows.length) return;
    const last = rows[rows.length - 1];
    const previous = rows.length > 1 ? rows[rows.length - 2] : null;
    $('#latest-price').textContent = `$${money.format(last.close)} / oz`;
    $('#latest-date').textContent = formatDate(last.date, { day: '2-digit', month: 'short', year: 'numeric' });
    $('#dashboard-date').textContent = `Data terakhir ${formatDate(last.date)}`;
    $('#dashboard-date').classList.add('good');
    if (previous && previous.close) {
      const delta = last.close - previous.close;
      const percent = delta / previous.close * 100;
      const sign = delta >= 0 ? '+' : '';
      $('#daily-change').textContent = `${sign}${number.format(percent)}% (${sign}$${money.format(delta)})`;
      $('#daily-change').style.color = delta >= 0 ? '#168258' : '#a33b3b';
    }
    const tail = rows.slice(-180);
    makeChart('dashboard-chart', tail.map((row) => formatDate(row.date, { month: 'short', year: '2-digit' })), singleDataset(tail.map((row) => row.close)));
  }

  function renderHistory(data) {
    const rows = data.data || [];
    $('#history-status').textContent = `${rows.length} baris · ${data.interval}`;
    $('#history-status').classList.add('good');
    $('#row-count').textContent = `${rows.length} baris data · ${data.ticker} · periode ${data.period}`;
    const tail = rows.slice(-260);
    makeChart('history-chart', tail.map((row) => formatDate(row.date, { month: 'short', year: '2-digit' })), singleDataset(tail.map((row) => row.close)));
    const displayRows = [...rows].reverse().slice(0, 15);
    $('#history-rows').innerHTML = displayRows.map((row) => `
      <tr><td>${formatDate(row.date, { day: '2-digit', month: 'short', year: 'numeric' })}</td>
      <td>${row.open == null ? '—' : money.format(row.open)}</td><td>${row.high == null ? '—' : money.format(row.high)}</td>
      <td>${row.low == null ? '—' : money.format(row.low)}</td><td><strong>${row.close == null ? '—' : money.format(row.close)}</strong></td>
      <td>${row.volume == null ? '—' : new Intl.NumberFormat('id-ID').format(row.volume)}</td></tr>`).join('');
  }

  async function loadHistory(force = false) {
    const period = $('#history-period').value;
    const interval = $('#history-interval').value;
    const key = `${period}:${interval}`;
    if (!force && state.history && state.historyKey === key) {
      renderHistory(state.history);
      return;
    }
    const button = $('#refresh-history');
    if (button) { button.disabled = true; button.textContent = 'Memuat…'; }
    $('#history-status').textContent = 'Mengambil data…';
    try {
      const data = await api(`/api/history?period=${encodeURIComponent(period)}&interval=${encodeURIComponent(interval)}`);
      state.history = data;
      state.historyKey = key;
      renderHistory(data);
      renderDashboard(data);
      clearMessage();
    } catch (error) {
      $('#history-status').textContent = 'Data belum tersedia';
      message(error.message);
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Muat data'; }
    }
  }

  function renderModelCharts(result) {
    const series = result.test_series;
    const labels = [...series.dates.map((date) => formatDate(date, { month: 'short', year: '2-digit' }))];
    const actual = [...series.actual];
    const predicted = [...series.predicted];
    if (result.forecast) {
      labels.push(`${formatDate(result.forecast.date, { day: '2-digit', month: 'short' })}*`);
      actual.push(null);
      predicted.push(result.forecast.price);
    }
    const datasets = [
      { label: 'Aktual', data: actual, borderColor: '#174a88', backgroundColor: 'transparent', borderWidth: 2, pointRadius: 0, pointHoverRadius: 3, spanGaps: false, tension: .18 },
      { label: 'Prediksi', data: predicted, borderColor: '#c99d19', backgroundColor: 'transparent', borderWidth: 2, pointRadius: (ctx) => ctx.dataIndex === predicted.length - 1 && result.forecast ? 4 : 0, pointBackgroundColor: '#c99d19', pointHoverRadius: 3, tension: .18 }
    ];
    makeChart('prediction-chart', labels, datasets);
    makeChart('evaluation-chart', series.dates.map((date) => formatDate(date, { month: 'short', year: '2-digit' })), datasets.slice(0, 2));
  }

  async function runPrediction() {
    const button = $('#run-prediction');
    const period = $('#model-period').value;
    button.disabled = true;
    button.innerHTML = '<span class="button-icon">…</span>Melatih LSTM…';
    $('#prediction-badge').textContent = 'Sedang diproses';
    $('#prediction-badge').classList.remove('success');
    try {
      const result = await api(`/api/predict?period=${encodeURIComponent(period)}`);
      state.prediction = result;
      $('#forecast-value').innerHTML = `$${money.format(result.forecast.price)}<small>USD/oz</small>`;
      $('#forecast-date').textContent = `Estimasi hari perdagangan berikutnya: ${formatDate(result.forecast.date)}`;
      $('#forecast-subtitle').textContent = `${result.ticker} · data terakhir ${formatDate(result.last_data_date)} · ${result.data_points} baris`;
      $('#prediction-badge').textContent = 'Prediksi selesai';
      $('#prediction-badge').classList.add('success');
      renderModelCharts(result);
      clearMessage();
    } catch (error) {
      $('#prediction-badge').textContent = 'Prediksi gagal';
      message(error.message);
    } finally {
      button.disabled = false;
      button.innerHTML = '<span class="button-icon">↗</span>Jalankan Prediksi';
    }
  }

  async function loadEvaluation(force = false) {
    if (state.evaluation && !force) {
      renderEvaluation(state.evaluation);
      return;
    }
    const button = $('#refresh-evaluation');
    button.disabled = true;
    button.textContent = 'Menghitung…';
    try {
      // Jika prediksi periode yang sama sudah tersedia, API server memakai cache model.
      const period = $('#model-period').value;
      const result = await api(`/api/evaluation?period=${encodeURIComponent(period)}`);
      state.evaluation = result;
      renderEvaluation(result);
      clearMessage();
    } catch (error) {
      message(error.message);
    } finally {
      button.disabled = false;
      button.textContent = 'Muat Evaluasi';
    }
  }

  function renderEvaluation(result) {
    const m = result.metrics;
    $('#metric-mae').textContent = number.format(m.mae);
    $('#metric-rmse').textContent = number.format(m.rmse);
    $('#metric-mape').textContent = `${number.format(m.mape)}%`;
    $('#metric-r2').textContent = number.format(m.r2);
    $('#evaluation-caption').textContent = `${result.ticker} · ${result.test_points} titik data uji · data terakhir ${formatDate(result.last_data_date)}`;
    renderModelCharts({ ...result, forecast: null });
  }

  $$('.nav-link').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.screen)));
  $$('[data-goto]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.goto)));
  $('#refresh-history').addEventListener('click', () => loadHistory(true));
  $('#history-period').addEventListener('change', () => loadHistory(true));
  $('#history-interval').addEventListener('change', () => loadHistory(true));
  $('#download-csv').addEventListener('click', () => {
    const period = $('#history-period').value;
    const interval = $('#history-interval').value;
    window.location.href = `/api/download?period=${encodeURIComponent(period)}&interval=${encodeURIComponent(interval)}`;
  });
  $('#run-prediction').addEventListener('click', runPrediction);
  $('#refresh-evaluation').addEventListener('click', () => loadEvaluation(true));

  // Ambil data ringkas saat dashboard dibuka. Tidak ada data sintetis yang disamarkan sebagai harga aktual.
  loadHistory(false);
})();
