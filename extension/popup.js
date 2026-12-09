const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const mainCard = document.getElementById('mainCard');
const duckingCard = document.getElementById('duckingCard');
const duckingBtn = document.getElementById('duckingBtn');
const feedbackMsg = document.getElementById('feedbackMsg');

let currentStatus = null;
let currentActiveTab = null;

function setFeedback(text, isError = false) {
  feedbackMsg.textContent = text || '';
  feedbackMsg.className = isError ? 'msg err' : 'msg';
}

function renderDuckingButton(enabled) {
  duckingBtn.textContent = enabled ? 'ON' : 'OFF';
  duckingBtn.className = enabled ? 'toggle-pill on' : 'toggle-pill';
}

function focusOrOpenCineAmor() {
  if (currentStatus?.cineTabId) {
    if (currentStatus.cineWindowId) {
      chrome.windows.update(currentStatus.cineWindowId, { focused: true }).catch(() => {});
    }
    chrome.tabs.update(currentStatus.cineTabId, { active: true });
    window.close();
    return;
  }
  const activeUrl = currentActiveTab?.url || '';
  const base =
    activeUrl.startsWith('http://localhost:5173') || activeUrl.startsWith('http://127.0.0.1:5173')
      ? new URL(activeUrl).origin
      : 'https://fudido-flix.web.app';
  chrome.tabs.create({ url: `${base}/discord/` });
  window.close();
}

function renderUI() {
  mainCard.innerHTML = '';

  if (!currentStatus?.hasCineTab) {
    statusDot.className = 'dot';
    statusText.textContent = 'Cine Amor fechado';
    duckingCard.style.display = 'none';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-red';
    btn.innerHTML = '<span>🎬 Abrir Cine Amor</span><span class="btn-sub">Abrir a sala de voz e telona</span>';
    btn.addEventListener('click', focusOrOpenCineAmor);
    mainCard.appendChild(btn);
    return;
  }

  if (!currentStatus.inCall) {
    statusDot.className = 'dot amber';
    statusText.textContent = 'Cine Amor aberto (no lobby)';
    duckingCard.style.display = 'none';

    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent = 'Entre na sessão para ativar o Anti-Sleep e o Audio Ducking automático.';
    mainCard.appendChild(hint);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-dark';
    btn.style.marginTop = '10px';
    btn.textContent = 'Ir para o Cine Amor';
    btn.addEventListener('click', focusOrOpenCineAmor);
    mainCard.appendChild(btn);
    return;
  }

  statusDot.className = 'dot green';
  statusText.textContent = 'Em call no Cine Amor • Anti-Sleep ON';
  duckingCard.style.display = 'block';
  renderDuckingButton(currentStatus.duckingEnabled !== false);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-dark';
  btn.innerHTML =
    '<span>💜 Ir para o Cine Amor</span><span class="btn-sub">Anti-Sleep mantendo sua call ativa em 2º plano</span>';
  btn.addEventListener('click', focusOrOpenCineAmor);
  mainCard.appendChild(btn);
}

duckingBtn.addEventListener('click', async () => {
  if (!currentStatus?.cineTabId) return;
  const next = currentStatus.duckingEnabled === false;
  currentStatus.duckingEnabled = next;
  renderDuckingButton(next);
  await chrome.runtime.sendMessage({
    type: 'FF_TOGGLE_DUCKING_FROM_POPUP',
    consumerTabId: currentStatus.cineTabId,
    enabled: next
  });
  setFeedback(next ? '🔉 Audio Ducking ativado' : 'Audio Ducking pausado');
});

async function bootstrap() {
  try {
    const [tabs, status] = await Promise.all([
      chrome.tabs.query({ active: true, currentWindow: true }),
      chrome.runtime.sendMessage({ type: 'FF_GET_CINE_STATUS' })
    ]);
    currentActiveTab = tabs?.[0] || null;
    currentStatus = status || { hasCineTab: false };
    renderUI();
  } catch {
    mainCard.innerHTML = '<p class="hint">Erro ao conectar à extensão.</p>';
  }
}

bootstrap();
