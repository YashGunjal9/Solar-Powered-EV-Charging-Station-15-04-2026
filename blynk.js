/**
 * blynk.js — Real-time Blynk Cloud integration
 * Device ID: 2067026
 *
 * ─── SETUP (one-time) ───────────────────────────────────────────
 *  1. Open your Blynk Console → Devices → your device → Device Info
 *  2. Copy the "Auth Token" (looks like: xxxxxxxxxxxxxxxxxxxxxxxxxxxx)
 *  3. Paste it below as BLYNK_TOKEN
 *  4. Map your virtual pins below in PIN_MAP to match your dashboard
 * ────────────────────────────────────────────────────────────────
 *
 * Virtual Pin mapping (edit to match YOUR Blynk datastreams):
 *   V0  → Solar power output (kW)
 *   V1  → Battery charge level (%)
 *   V2  → Grid power draw (kW)
 *   V3  → Solar percentage of total energy (%)
 *   V4  → Active chargers count
 *   V5  → Station SoC / EV charge level (%)
 *   V6  → Total kWh charged today
 *   V7  → CO₂ saved today (kg)
 *   V8  → Total sessions today
 *   V9  → Station status (1=online, 0=offline)
 *
 * If your pins differ, just update PIN_MAP below.
 */

const Blynk = (() => {

  /* ── CONFIG — paste your token here ── */
  const BLYNK_TOKEN  = 'tegrEqANf2-eLbpQ9_ThRjmKiE_K9on6';   // ← replace this
  const BLYNK_SERVER = 'https://blynk.cloud';
  const POLL_MS      = 5000;   // refresh every 5 seconds

  /* ── Virtual pin → field mapping ── */
  const PIN_MAP = {
    V0: 'solarKw',        // Solar power output kW
    V1: 'batteryPct',     // Battery %
    V2: 'gridKw',         // Grid kW
    V3: 'solarPct',       // Solar share %
    V4: 'activeChargers', // Active charger count
    V5: 'evChargePct',    // EV battery SoC %
    V6: 'kwhToday',       // Total kWh today
    V7: 'co2Today',       // CO₂ saved kg today
    V8: 'sessionsToday',  // Sessions today
    V9: 'stationOnline',  // Station online flag
  };

  /* ── State ── */
  let _latestData  = {};
  let _pollTimer   = null;
  let _isConnected = false;
  let _listeners   = [];
  let _tokenValid  = false;

  /* ── Helpers ── */
  function _isConfigured() {
    return BLYNK_TOKEN && BLYNK_TOKEN.length > 10;
  }

  function _num(v, fallback) {
    var n = parseFloat(v);
    return isNaN(n) ? fallback : n;
  }

  /* ── Core fetch: GET /external/api/getAll ── */
  async function _fetchAll() {
    if (!_isConfigured()) return null;
    try {
      var url = BLYNK_SERVER + '/external/api/getAll?token=' + BLYNK_TOKEN;
      var res = await fetch(url);
      if (!res.ok) {
        _isConnected = false;
        _tokenValid  = res.status !== 400;
        _updateStatusBadge();
        return null;
      }
      var raw = await res.json();
      /* raw looks like: { "v0": "4.2", "v1": "87", "v3": "78", ... } */
      var mapped = {};
      Object.keys(PIN_MAP).forEach(function(pin) {
        var key   = pin.toLowerCase();
        var field = PIN_MAP[pin];
        if (raw[key] !== undefined) mapped[field] = raw[key];
      });
      _latestData  = mapped;
      _isConnected = true;
      _tokenValid  = true;
      _updateStatusBadge();
      _notifyListeners(mapped);
      return mapped;
    } catch (err) {
      _isConnected = false;
      _updateStatusBadge();
      return null;
    }
  }

  /* ── GET single pin ── */
  async function _fetchPin(pin) {
    if (!_isConfigured()) return null;
    try {
      var url = BLYNK_SERVER + '/external/api/get?token=' + BLYNK_TOKEN + '&pin=' + pin;
      var res = await fetch(url);
      if (!res.ok) return null;
      return await res.text();
    } catch (e) {
      return null;
    }
  }

  /* ── Listener pub/sub ── */
  function _notifyListeners(data) {
    _listeners.forEach(function(fn) { try { fn(data); } catch(e) {} });
  }

  /* ── Status badge in UI ── */
  function _updateStatusBadge() {
    var badge = document.getElementById('blynk-status');
    if (!badge) return;
    if (!_isConfigured()) {
      badge.textContent = '⚠ Blynk: token not set';
      badge.style.background = 'rgba(251,191,36,0.15)';
      badge.style.color = '#fbbf24';
    } else if (_isConnected) {
      badge.textContent = '● Live · Blynk';
      badge.style.background = 'rgba(74,222,128,0.12)';
      badge.style.color = '#4ade80';
    } else {
      badge.textContent = '○ Blynk offline';
      badge.style.background = 'rgba(248,113,113,0.12)';
      badge.style.color = '#f87171';
    }
  }

  /* ── Build liveMetrics-compatible object ── */
  function _toLiveMetrics(d) {
    return {
      solarKw:        _num(d.solarKw,        4.2),
      gridKw:         _num(d.gridKw,         0.3),
      batteryPct:     _num(d.batteryPct,     80),
      activeChargers: _num(d.activeChargers, 10),
      solarPct:       _num(d.solarPct,       82),
      evChargePct:    _num(d.evChargePct,    75),
      kwhToday:       _num(d.kwhToday,       28.7),
      co2Today:       _num(d.co2Today,       9.4),
      sessionsToday:  _num(d.sessionsToday,  18420),
      stationOnline:  _num(d.stationOnline,  1),
      timestamp:      new Date().toISOString(),
    };
  }

  /* ── Public API ── */

  /** Start polling — calls all registered listeners every POLL_MS */
  async function startPolling() {
    if (_pollTimer) return; // already running
    await _fetchAll();       // immediate first fetch
    _pollTimer = setInterval(_fetchAll, POLL_MS);
  }

  /** Stop polling */
  function stopPolling() {
    if (_pollTimer) { clearInterval(_pollTimer); _pollTimer = null; }
  }

  /** Register a callback: fn(data) called on every poll */
  function onData(fn) {
    _listeners.push(fn);
    /* If we already have data, call immediately */
    if (Object.keys(_latestData).length > 0) fn(_latestData);
  }

  /** Get latest cached data as a liveMetrics object */
  function getLatest() {
    return _toLiveMetrics(_latestData);
  }

  /** Drop-in replacement for API.live.getMetrics() */
  async function getLiveMetrics() {
    var fresh = await _fetchAll();
    return { ok: true, data: _toLiveMetrics(fresh || _latestData) };
  }

  /** Drop-in replacement for API.network.getStats() */
  async function getNetworkStats() {
    var d = _toLiveMetrics(_latestData);
    return {
      ok: true,
      data: {
        totalStations:  248,
        sessionsToday:  d.sessionsToday,
        co2SavedTons:   +(d.co2Today / 1000 * 248).toFixed(1),
        activeChargers: d.activeChargers,
        solarKw:        d.solarKw,
        solarPct:       d.solarPct,
        batteryPct:     d.batteryPct,
      }
    };
  }

  /** Inject the live data panel into the hero EV card */
  function initLivePanel() {
    /* Update the hero EV card with real Blynk data */
    onData(function(d) {
      var metrics = _toLiveMetrics(d);

      /* Ring arc — EV SoC */
      var pct = metrics.evChargePct;
      var arc = document.getElementById('ring-arc');
      if (arc) arc.setAttribute('stroke-dashoffset', Math.round(251 * (1 - pct / 100)));
      var pctEl = document.getElementById('live-pct');
      if (pctEl) pctEl.textContent = pct + '%';

      /* kW rate */
      var kwEl = document.getElementById('live-kw');
      if (kwEl) kwEl.textContent = metrics.solarKw.toFixed(1) + ' kW';

      /* Solar % */
      var solEl = document.getElementById('live-solar');
      if (solEl) solEl.textContent = '☀ ' + metrics.solarPct + '%';

      /* Battery as ETA proxy */
      var etaEl = document.getElementById('live-eta');
      if (etaEl) {
        var minLeft = Math.round((100 - pct) * 0.8);
        etaEl.textContent = '~' + minLeft + ' min';
      }

      /* Hero stats */
      var sesEl = document.getElementById('h-sessions');
      if (sesEl) sesEl.textContent = Math.round(metrics.sessionsToday).toLocaleString();

      var co2El = document.getElementById('h-co2');
      if (co2El) co2El.textContent = (metrics.co2Today * 10).toFixed(1);

      /* Solar bar in booking sidebar */
      _updateSolarBars(metrics);

      /* Live panel widget */
      _updateLiveWidget(metrics);
    });
  }

  function _updateSolarBars(m) {
    /* Update any solar bar fills on the page */
    var gridPct = 100 - m.solarPct;
    document.querySelectorAll('.solar-pct-fill').forEach(function(el) {
      el.style.width = m.solarPct + '%';
    });
    document.querySelectorAll('.grid-pct-fill').forEach(function(el) {
      el.style.width = gridPct + '%';
    });
    document.querySelectorAll('.solar-pct-val').forEach(function(el) {
      el.textContent = m.solarPct + '%';
    });
    document.querySelectorAll('.battery-pct-val').forEach(function(el) {
      el.textContent = m.batteryPct + '%';
    });
  }

  function _updateLiveWidget(m) {
    var panel = document.getElementById('blynk-live-panel');
    if (!panel) return;

    var solarColor = m.solarPct >= 80 ? '#4ade80' : m.solarPct >= 60 ? '#fbbf24' : '#f87171';

    panel.innerHTML =
      '<div class="blynk-panel-title">Live · Station Data <span id="blynk-status" class="blynk-badge"></span></div>'
      + '<div class="blynk-metrics">'
      + _metric('☀', 'Solar', m.solarKw.toFixed(1) + ' kW', '#fbbf24')
      + _metric('🔋', 'Battery', m.batteryPct + '%', '#60a5fa')
      + _metric('⚡', 'Grid', m.gridKw.toFixed(1) + ' kW', '#6b7280')
      + _metric('🌱', 'Solar share', m.solarPct + '%', solarColor)
      + _metric('🔌', 'Chargers', m.activeChargers + ' active', '#4ade80')
      + _metric('📊', 'kWh today', m.kwhToday.toFixed(1), '#4ade80')
      + '</div>'
      + '<div class="blynk-bars">'
      + _bar('Solar', m.solarPct, '#fbbf24')
      + _bar('Battery', m.batteryPct, '#60a5fa')
      + '</div>'
      + '<div class="blynk-updated">Updated ' + new Date().toLocaleTimeString('en-IN', {hour:'2-digit',minute:'2-digit',second:'2-digit'}) + '</div>';

    _updateStatusBadge();
  }

  function _metric(icon, label, value, color) {
    return '<div class="blynk-metric">'
      + '<div class="blynk-metric-icon">' + icon + '</div>'
      + '<div class="blynk-metric-val" style="color:' + color + '">' + value + '</div>'
      + '<div class="blynk-metric-lbl">' + label + '</div>'
      + '</div>';
  }

  function _bar(label, pct, color) {
    return '<div class="blynk-bar-row">'
      + '<span class="blynk-bar-lbl">' + label + '</span>'
      + '<div class="blynk-bar-track"><div class="blynk-bar-fill" style="width:' + pct + '%;background:' + color + '"></div></div>'
      + '<span class="blynk-bar-pct">' + pct + '%</span>'
      + '</div>';
  }

  return {
    startPolling,
    stopPolling,
    onData,
    getLatest,
    getLiveMetrics,
    getNetworkStats,
    initLivePanel,
    isConfigured: _isConfigured,
    POLL_MS,
  };

})();

window.Blynk = Blynk;
