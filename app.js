(function () {
  'use strict';

  var STORAGE_KEY = 'cyclebloom_data_v1';
  var DAY_MS = 24 * 60 * 60 * 1000;
  var WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  var MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

  // ---------- storage ----------
  function loadData() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore corrupt data */ }
    return { periodDays: [], logs: {}, settings: { avgCycleLen: 28, avgPeriodLen: 5 } };
  }

  function saveData() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  var state = loadData();
  if (!state.settings) state.settings = { avgCycleLen: 28, avgPeriodLen: 5 };
  if (!state.periodDays) state.periodDays = [];
  if (!state.logs) state.logs = {};

  // ---------- date helpers ----------
  function fmt(date) {
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, '0');
    var d = String(date.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function parseDate(str) {
    var parts = str.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function addDays(date, n) {
    var d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
  }

  function daysBetween(a, b) {
    var da = new Date(a.getFullYear(), a.getMonth(), a.getDate());
    var db = new Date(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((db - da) / DAY_MS);
  }

  function todayStr() { return fmt(new Date()); }

  // ---------- derive period groups from periodDays ----------
  function getPeriodGroups() {
    var days = state.periodDays.slice().sort();
    var groups = [];
    var current = null;
    days.forEach(function (dStr) {
      var d = parseDate(dStr);
      if (current && daysBetween(parseDate(current.end), d) === 1) {
        current.end = dStr;
        current.days.push(dStr);
      } else {
        current = { start: dStr, end: dStr, days: [dStr] };
        groups.push(current);
      }
    });
    return groups;
  }

  function getCycleStats() {
    var groups = getPeriodGroups();
    var cycleLens = [];
    for (var i = 1; i < groups.length; i++) {
      cycleLens.push(daysBetween(parseDate(groups[i - 1].start), parseDate(groups[i].start)));
    }
    var periodLens = groups.map(function (g) { return g.days.length; });

    var avgCycle = cycleLens.length ? Math.round(cycleLens.reduce(function (a, b) { return a + b; }, 0) / cycleLens.length) : state.settings.avgCycleLen;
    var avgPeriod = periodLens.length ? Math.round(periodLens.reduce(function (a, b) { return a + b; }, 0) / periodLens.length) : state.settings.avgPeriodLen;

    return { groups: groups, cycleLens: cycleLens, periodLens: periodLens, avgCycle: avgCycle, avgPeriod: avgPeriod };
  }

  function getPredictions() {
    var stats = getCycleStats();
    var groups = stats.groups;
    if (!groups.length) return null;
    var last = groups[groups.length - 1];
    var lastStart = parseDate(last.start);
    var nextStart = addDays(lastStart, stats.avgCycle);
    var nextPeriodDays = [];
    for (var i = 0; i < stats.avgPeriod; i++) nextPeriodDays.push(fmt(addDays(nextStart, i)));

    var ovulation = addDays(nextStart, -14);
    var fertileStart = addDays(ovulation, -5);
    var fertileEnd = addDays(ovulation, 1);

    return {
      lastStart: lastStart,
      nextStart: nextStart,
      nextPeriodDays: nextPeriodDays,
      ovulation: fmt(ovulation),
      fertileStart: fmt(fertileStart),
      fertileEnd: fmt(fertileEnd),
      avgCycle: stats.avgCycle,
      avgPeriod: stats.avgPeriod
    };
  }

  // ---------- status card ----------
  function renderStatus() {
    var pred = getPredictions();
    var dayNumEl = document.getElementById('cycleDayNum');
    var phaseEl = document.getElementById('statusPhase');
    var subEl = document.getElementById('statusSub');

    if (!pred) {
      dayNumEl.textContent = '—';
      phaseEl.textContent = 'Отметь начало месячных, чтобы начать отслеживание';
      subEl.textContent = '';
      return;
    }

    var today = new Date();
    var todayKey = fmt(today);
    var cycleDay = daysBetween(pred.lastStart, today) + 1;
    dayNumEl.textContent = cycleDay > 0 ? cycleDay : '—';

    var inPeriod = state.periodDays.indexOf(todayKey) !== -1;
    var inFertile = todayKey >= pred.fertileStart && todayKey <= pred.fertileEnd;
    var isOvulation = todayKey === pred.ovulation;

    var phase, sub;
    if (inPeriod) {
      phase = '🩸 Менструация';
      sub = 'День ' + cycleDay + ' цикла';
    } else if (isOvulation) {
      phase = '🌟 День овуляции';
      sub = 'Наивысшая вероятность зачатия';
    } else if (inFertile) {
      phase = '💧 Фертильное окно';
      sub = 'Повышенная вероятность зачатия';
    } else if (todayKey < pred.ovulation) {
      phase = '🌱 Фолликулярная фаза';
      sub = 'До овуляции ~' + daysBetween(today, parseDate(pred.ovulation)) + ' дн.';
    } else {
      phase = '🌙 Лютеиновая фаза';
      var toNext = daysBetween(today, pred.nextStart);
      sub = toNext >= 0 ? ('До следующих месячных ~' + toNext + ' дн.') : 'Месячные могут начаться со дня на день';
    }

    phaseEl.textContent = phase;
    subEl.textContent = sub;
  }

  // ---------- calendar ----------
  var calYear, calMonth;
  (function initCalDate() {
    var now = new Date();
    calYear = now.getFullYear();
    calMonth = now.getMonth();
  })();

  function renderCalendar() {
    var titleEl = document.getElementById('calTitle');
    titleEl.textContent = MONTHS[calMonth] + ' ' + calYear;

    var weekdaysEl = document.getElementById('calWeekdays');
    weekdaysEl.innerHTML = WEEKDAYS.map(function (w) { return '<div>' + w + '</div>'; }).join('');

    var grid = document.getElementById('calGrid');
    grid.innerHTML = '';

    var pred = getPredictions();
    var firstOfMonth = new Date(calYear, calMonth, 1);
    var startOffset = (firstOfMonth.getDay() + 6) % 7; // Monday=0
    var daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    var todayKey = todayStr();

    for (var i = 0; i < startOffset; i++) {
      var empty = document.createElement('div');
      empty.className = 'cal-day empty';
      grid.appendChild(empty);
    }

    for (var day = 1; day <= daysInMonth; day++) {
      var d = new Date(calYear, calMonth, day);
      var key = fmt(d);
      var cell = document.createElement('div');
      cell.className = 'cal-day';
      cell.textContent = day;
      cell.dataset.date = key;

      if (state.periodDays.indexOf(key) !== -1) {
        cell.classList.add('period');
      } else if (pred && pred.nextPeriodDays.indexOf(key) !== -1) {
        cell.classList.add('predicted');
      } else if (pred && key === pred.ovulation) {
        cell.classList.add('ovulation');
      } else if (pred && key >= pred.fertileStart && key <= pred.fertileEnd) {
        cell.classList.add('fertile');
      }

      if (key === todayKey) cell.classList.add('today');
      if (state.logs[key]) cell.classList.add('has-note');

      cell.addEventListener('click', function () {
        openDayModal(this.dataset.date);
      });

      grid.appendChild(cell);
    }
  }

  document.getElementById('prevMonth').addEventListener('click', function () {
    calMonth--;
    if (calMonth < 0) { calMonth = 11; calYear--; }
    renderCalendar();
  });

  document.getElementById('nextMonth').addEventListener('click', function () {
    calMonth++;
    if (calMonth > 11) { calMonth = 0; calYear++; }
    renderCalendar();
  });

  // ---------- day detail modal ----------
  function openDayModal(dateKey) {
    var d = parseDate(dateKey);
    var title = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    document.getElementById('dayModalTitle').textContent = title;

    var isPeriod = state.periodDays.indexOf(dateKey) !== -1;
    var log = state.logs[dateKey];

    var body = document.getElementById('dayModalBody');
    var html = '';
    html += '<button class="btn-primary" id="togglePeriodDay" style="width:100%;margin-bottom:12px;background:' + (isPeriod ? '#f3f3f3' : '') + ';color:' + (isPeriod ? '#333' : '') + '">' +
      (isPeriod ? '✕ Убрать отметку месячных' : '🩸 Отметить как день месячных') + '</button>';

    if (log) {
      html += '<div class="day-detail-row"><span>Настроение</span><span>' + (log.mood || '—') + '</span></div>';
      html += '<div class="day-detail-row"><span>Симптомы</span><span>' + (log.symptoms && log.symptoms.length ? log.symptoms.join(', ') : '—') + '</span></div>';
      html += '<div class="day-detail-row"><span>Выделения</span><span>' + (log.flow || '—') + '</span></div>';
      if (log.note) html += '<div class="day-detail-row"><span>Заметка</span><span>' + escapeHtml(log.note) + '</span></div>';
      html += '<button class="btn-secondary" id="editDayLog" style="width:100%;margin-top:12px">✏️ Редактировать запись</button>';
    } else {
      html += '<button class="btn-secondary" id="editDayLog" style="width:100%">📝 Добавить симптомы / настроение</button>';
    }

    body.innerHTML = html;

    document.getElementById('togglePeriodDay').addEventListener('click', function () {
      var idx = state.periodDays.indexOf(dateKey);
      if (idx === -1) state.periodDays.push(dateKey);
      else state.periodDays.splice(idx, 1);
      saveData();
      renderAll();
      closeModal('dayModal');
    });

    document.getElementById('editDayLog').addEventListener('click', function () {
      closeModal('dayModal');
      openSymptomModal(dateKey);
    });

    openModal('dayModal');
  }

  function escapeHtml(str) {
    var div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ---------- symptom modal ----------
  var selectedMood = null;
  var selectedSymptoms = [];
  var selectedFlow = null;

  function openSymptomModal(dateKey) {
    dateKey = dateKey || todayStr();
    document.getElementById('symptomDate').value = dateKey;

    var log = state.logs[dateKey] || {};
    selectedMood = log.mood || null;
    selectedSymptoms = (log.symptoms || []).slice();
    selectedFlow = log.flow || null;
    document.getElementById('symptomNote').value = log.note || '';

    refreshChipSelection('moodChips', function (v) { return v === selectedMood; });
    refreshChipSelection('symptomChips', function (v) { return selectedSymptoms.indexOf(v) !== -1; });
    refreshChipSelection('flowChips', function (v) { return v === selectedFlow; });

    openModal('symptomModal');
  }

  function refreshChipSelection(containerId, isSelected) {
    var chips = document.getElementById(containerId).querySelectorAll('.chip');
    chips.forEach(function (chip) {
      chip.classList.toggle('selected', isSelected(chip.dataset.value));
    });
  }

  document.getElementById('moodChips').addEventListener('click', function (e) {
    if (!e.target.classList.contains('chip')) return;
    selectedMood = selectedMood === e.target.dataset.value ? null : e.target.dataset.value;
    refreshChipSelection('moodChips', function (v) { return v === selectedMood; });
  });

  document.getElementById('symptomChips').addEventListener('click', function (e) {
    if (!e.target.classList.contains('chip')) return;
    var v = e.target.dataset.value;
    var idx = selectedSymptoms.indexOf(v);
    if (idx === -1) selectedSymptoms.push(v); else selectedSymptoms.splice(idx, 1);
    refreshChipSelection('symptomChips', function (val) { return selectedSymptoms.indexOf(val) !== -1; });
  });

  document.getElementById('flowChips').addEventListener('click', function (e) {
    if (!e.target.classList.contains('chip')) return;
    selectedFlow = selectedFlow === e.target.dataset.value ? null : e.target.dataset.value;
    refreshChipSelection('flowChips', function (v) { return v === selectedFlow; });
  });

  document.getElementById('saveSymptom').addEventListener('click', function () {
    var dateKey = document.getElementById('symptomDate').value || todayStr();
    var note = document.getElementById('symptomNote').value.trim();

    if (!selectedMood && !selectedSymptoms.length && !selectedFlow && !note) {
      delete state.logs[dateKey];
    } else {
      state.logs[dateKey] = {
        mood: selectedMood,
        symptoms: selectedSymptoms,
        flow: selectedFlow,
        note: note
      };
    }
    saveData();
    renderAll();
    closeModal('symptomModal');
  });

  document.getElementById('cancelSymptom').addEventListener('click', function () { closeModal('symptomModal'); });
  document.getElementById('closeSymptomModal').addEventListener('click', function () { closeModal('symptomModal'); });

  document.getElementById('logSymptomBtn').addEventListener('click', function () { openSymptomModal(todayStr()); });

  document.getElementById('logPeriodBtn').addEventListener('click', function () {
    var key = todayStr();
    if (state.periodDays.indexOf(key) === -1) state.periodDays.push(key);
    saveData();
    renderAll();
  });

  // ---------- settings modal ----------
  document.getElementById('settingsBtn').addEventListener('click', function () {
    document.getElementById('cycleLenInput').value = state.settings.avgCycleLen;
    document.getElementById('periodLenInput').value = state.settings.avgPeriodLen;
    openModal('settingsModal');
  });

  document.getElementById('closeSettingsModal').addEventListener('click', function () { closeModal('settingsModal'); });

  document.getElementById('saveSettings').addEventListener('click', function () {
    var cl = parseInt(document.getElementById('cycleLenInput').value, 10);
    var pl = parseInt(document.getElementById('periodLenInput').value, 10);
    if (cl >= 15 && cl <= 45) state.settings.avgCycleLen = cl;
    if (pl >= 1 && pl <= 15) state.settings.avgPeriodLen = pl;
    saveData();
    renderAll();
    closeModal('settingsModal');
  });

  document.getElementById('resetDataBtn').addEventListener('click', function () {
    if (confirm('Удалить все сохранённые данные? Это действие необратимо.')) {
      state = { periodDays: [], logs: {}, settings: { avgCycleLen: 28, avgPeriodLen: 5 } };
      saveData();
      renderAll();
      closeModal('settingsModal');
    }
  });

  // ---------- day modal close ----------
  document.getElementById('closeDayModal').addEventListener('click', function () { closeModal('dayModal'); });
  document.getElementById('closeDayModalBtn').addEventListener('click', function () { closeModal('dayModal'); });

  // ---------- modal helpers ----------
  function openModal(id) { document.getElementById(id).classList.add('open'); }
  function closeModal(id) { document.getElementById(id).classList.remove('open'); }

  document.querySelectorAll('.modal-overlay').forEach(function (overlay) {
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) overlay.classList.remove('open');
    });
  });

  // ---------- stats & history ----------
  function renderStats() {
    var stats = getCycleStats();
    document.getElementById('avgCycleLen').textContent = stats.cycleLens.length ? stats.avgCycle + ' дн.' : '—';
    document.getElementById('avgPeriodLen').textContent = stats.periodLens.length ? stats.avgPeriod + ' дн.' : '—';
    document.getElementById('cyclesTracked').textContent = stats.groups.length;
    drawChart(stats);
  }

  function drawChart(stats) {
    var canvas = document.getElementById('cycleChart');
    var ctx = canvas.getContext('2d');
    var dpr = window.devicePixelRatio || 1;
    var cssWidth = canvas.parentElement.clientWidth;
    var cssHeight = 130;
    canvas.width = cssWidth * dpr;
    canvas.height = cssHeight * dpr;
    canvas.style.width = cssWidth + 'px';
    canvas.style.height = cssHeight + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    var lens = stats.cycleLens.slice(-8);
    if (!lens.length) {
      ctx.fillStyle = '#b8a6bf';
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Появится после второго отслеженного цикла', cssWidth / 2, cssHeight / 2);
      return;
    }

    var padding = { top: 16, bottom: 24, left: 8, right: 8 };
    var plotW = cssWidth - padding.left - padding.right;
    var plotH = cssHeight - padding.top - padding.bottom;
    var maxVal = Math.max.apply(null, lens.concat([stats.avgCycle])) + 4;
    var minVal = Math.max(0, Math.min.apply(null, lens.concat([stats.avgCycle])) - 4);
    var barGap = 10;
    var barW = (plotW - barGap * (lens.length - 1)) / lens.length;

    // average line
    var avgY = padding.top + plotH - ((stats.avgCycle - minVal) / (maxVal - minVal)) * plotH;
    ctx.strokeStyle = '#c9b8ff';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padding.left, avgY);
    ctx.lineTo(cssWidth - padding.right, avgY);
    ctx.stroke();
    ctx.setLineDash([]);

    lens.forEach(function (val, i) {
      var x = padding.left + i * (barW + barGap);
      var barH = ((val - minVal) / (maxVal - minVal)) * plotH;
      var y = padding.top + plotH - barH;

      var grad = ctx.createLinearGradient(0, y, 0, y + barH);
      grad.addColorStop(0, '#ff9fc7');
      grad.addColorStop(1, '#ec4899');
      ctx.fillStyle = grad;

      var r = Math.min(4, barW / 2);
      roundRectTop(ctx, x, y, barW, barH, r);
      ctx.fill();

      ctx.fillStyle = '#7a6a80';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(val), x + barW / 2, cssHeight - padding.bottom + 14);
    });
  }

  function roundRectTop(ctx, x, y, w, h, r) {
    if (h <= 0) { return; }
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  }

  function renderHistory() {
    var stats = getCycleStats();
    var listEl = document.getElementById('historyList');
    if (!stats.groups.length) {
      listEl.innerHTML = '<p class="empty-state">Пока нет записей. Отметь начало месячных, чтобы начать отслеживание.</p>';
      return;
    }
    var reversed = stats.groups.slice().reverse();
    listEl.innerHTML = reversed.map(function (g, i) {
      var idxFromStart = stats.groups.length - i;
      var startD = parseDate(g.start);
      var dateStr = startD.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
      var len = g.days.length;
      return '<div class="history-item">' +
        '<div><div class="hi-main">Цикл ' + idxFromStart + ' — ' + dateStr + '</div>' +
        '<div class="hi-sub">Месячные: ' + len + ' дн.' + '</div></div>' +
        '</div>';
    }).join('');
  }

  // ---------- render all ----------
  function renderAll() {
    renderStatus();
    renderCalendar();
    renderStats();
    renderHistory();
  }

  window.addEventListener('resize', function () { renderStats(); });

  renderAll();
})();
