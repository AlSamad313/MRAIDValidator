(function () {
  const fileInput = document.getElementById('fileInput');
  const dropzone = document.getElementById('dropzone');
  const uploadSection = document.getElementById('uploadSection');
  const resultsSection = document.getElementById('resultsSection');
  const fileNameEl = document.getElementById('fileName');
  const summaryCards = document.getElementById('summaryCards');
  const resultsList = document.getElementById('resultsList');
  const resetBtn = document.getElementById('resetBtn');
  const filterBtns = document.querySelectorAll('.filter-btn');

  // ── File input ────────────────────────────────────────────────────────────
  fileInput.addEventListener('change', function () {
    if (fileInput.files && fileInput.files[0]) handleFile(fileInput.files[0]);
  });

  // ── Drag and drop ─────────────────────────────────────────────────────────
  dropzone.addEventListener('dragover', function (e) {
    e.preventDefault();
    dropzone.classList.add('drag-over');
  });
  dropzone.addEventListener('dragleave', function () {
    dropzone.classList.remove('drag-over');
  });
  dropzone.addEventListener('drop', function (e) {
    e.preventDefault();
    dropzone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file && /\.html?$/i.test(file.name)) {
      handleFile(file);
    } else {
      alert('Please drop an HTML or HTM file.');
    }
  });

  // ── Reset ─────────────────────────────────────────────────────────────────
  resetBtn.addEventListener('click', function () {
    resultsSection.classList.add('hidden');
    uploadSection.classList.remove('hidden');
    fileInput.value = '';
  });

  // ── Filter buttons ────────────────────────────────────────────────────────
  filterBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      filterBtns.forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      const filter = btn.dataset.filter;
      document.querySelectorAll('.result-item').forEach(function (item) {
        if (filter === 'all' || item.dataset.severity === filter) {
          item.classList.remove('hidden');
        } else {
          item.classList.add('hidden');
        }
      });
    });
  });

  // ── Handle file ───────────────────────────────────────────────────────────
  function handleFile(file) {
    const reader = new FileReader();
    reader.onload = function (e) {
      const source = e.target.result;
      const results = validateMRAID(source);
      renderResults(file.name, results);
    };
    reader.readAsText(file);
  }

  // ── Render results ────────────────────────────────────────────────────────
  function renderResults(name, results) {
    fileNameEl.textContent = name;

    const errors = results.filter(function (r) { return r.severity === 'error'; }).length;
    const warnings = results.filter(function (r) { return r.severity === 'warning'; }).length;
    const passed = results.filter(function (r) { return r.severity === 'pass'; }).length;
    const total = results.length;
    const score = total > 0 ? Math.round((passed / total) * 100) : 0;

    summaryCards.innerHTML = [
      card('errors', 'Errors', errors),
      card('warnings', 'Warnings', warnings),
      card('passed', 'Passed', passed),
      card('score', 'Score', score + '%'),
    ].join('');

    if (results.length === 0) {
      resultsList.innerHTML = '<li class="empty-state">No checks were run.</li>';
    } else {
      // Sort: errors first, then warnings, then passes
      const sorted = results.slice().sort(function (a, b) {
        const order = { error: 0, warning: 1, pass: 2 };
        return order[a.severity] - order[b.severity];
      });
      resultsList.innerHTML = sorted.map(renderItem).join('');
    }

    // Reset filter to "all"
    filterBtns.forEach(function (b) { b.classList.remove('active'); });
    document.querySelector('[data-filter="all"]').classList.add('active');

    uploadSection.classList.add('hidden');
    resultsSection.classList.remove('hidden');
  }

  function card(type, label, value) {
    return '<div class="summary-card ' + type + '">' +
      '<span class="summary-card-label">' + label + '</span>' +
      '<span class="summary-card-value">' + value + '</span>' +
      '</div>';
  }

  function renderItem(result) {
    const iconSvg = {
      error: '<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor"><path d="M6 1a5 5 0 100 10A5 5 0 006 1zm-.5 2.5h1v3.5h-1V3.5zm0 4.5h1v1h-1V8z"/></svg>',
      warning: '<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor"><path d="M6 1L.5 11h11L6 1zm-.5 3.5h1v3h-1v-3zm0 4h1v1h-1v-1z"/></svg>',
      pass: '<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor"><path d="M10 3L5 9 2 6l-.7.7 3.7 3.7 5.7-6.7L10 3z"/></svg>',
    }[result.severity];

    const tagLabel = { error: 'Error', warning: 'Warning', pass: 'Pass' }[result.severity];

    let snippetHtml = '';
    if (result.snippet) {
      const escaped = result.snippet.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      snippetHtml = '<code class="result-code" title="' + escaped + '">' + escaped + '</code>';
    }

    return '<li class="result-item ' + result.severity + '" data-severity="' + result.severity + '">' +
      '<div class="result-icon">' + iconSvg + '</div>' +
      '<div class="result-content">' +
        '<div class="result-title">' + escapeHtml(result.title) +
          '<span class="result-tag">' + tagLabel + '</span>' +
        '</div>' +
        '<div class="result-description">' + escapeHtml(result.description) + '</div>' +
        snippetHtml +
      '</div>' +
    '</li>';
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
})();
