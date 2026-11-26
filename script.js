// ==================== CONEXÃO COM O SUPABASE ====================
const SUPABASE_URL = "https://yjuugtcrbwjseblenple.supabase.co";
const SUPABASE_KEY = "sb_publishable_0yz6UhArQxMa0x-u7IIcdA_fjsc8r-Z";
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ==================== ESTADO DA APLICAÇÃO ====================
let selectedRole = 'Aluno';
let currentUser = null;
let currentTopic = 'Avaliação Diagnóstica Geral';
let quizQuestions = [];
let qIndex = 0;
let roundCorrect = 0;
let roundTotal = 0;
let autoNextTimer = null;

// ==================== NAVEGAÇÃO ENTRE ABAS ====================
document.querySelectorAll('.nav-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    const tabName = btn.getAttribute('data-tab');
    openTab(tabName);
  });
});

function openTab(tabName) {
  clearTimeout(autoNextTimer);
  document.querySelectorAll('.tab-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-tab') === tabName);
  });

  document.getElementById('tab-' + tabName).classList.add('active');

  if (tabName === 'ranking') renderRanking();
  if (tabName === 'professor') renderMapi();
  if (tabName === 'gestor') renderGestor();
  if (tabName === 'perfil') renderProfile();
}

// ==================== CONTROLE DE ACESSO (ALUNO / PROFESSOR / GESTOR) ====================
function selectRole(role) {
  selectedRole = role;
  document.querySelectorAll('.role-card').forEach(c => c.classList.remove('active-role'));
  document.getElementById('role-card-' + role).classList.add('active-role');
  document.getElementById('selected-role-label').innerText = role;
  document.getElementById('reg-role-label').innerText = role;
}

function toggleAuthMode(mode) {
  ['form-login', 'form-register', 'form-recover'].forEach(id => {
    document.getElementById(id).classList.add('hidden');
  });
  document.getElementById('form-' + mode).classList.remove('hidden');
}

async function handleLogin() {
  const identifier = document.getElementById('login-identifier').value.trim();
  const password = document.getElementById('login-password').value.trim();

  if (!identifier) {
    alert('Digite seu nome completo ou e-mail!');
    return;
  }

  const { data: users, error } = await db
    .from('mpgo_profiles')
    .select('*')
    .or(`full_name.ilike.%${identifier}%,email.ilike.%${identifier}%`)
    .limit(5);

  if (error) {
    alert('Erro ao consultar Supabase: ' + error.message);
    return;
  }

  let matched = (users && users.find(u => u.role === selectedRole)) || (users && users[0]);

  if (!matched) {
    alert('Usuário não encontrado. Clique em "Novo Cadastro" ou use "Acesso Rápido Demonstrativo".');
    return;
  }

  if (matched.password && password && matched.password !== password) {
    alert('Senha incorreta! (Dica: para contas de demonstração a senha é 123456)');
    return;
  }

  setLoggedUser(matched);
}

async function quickDemoAccess() {
  const defaultNames = {
    'Aluno': 'Ana Souza',
    'Professor': 'Prof. Onofre',
    'Gestor': 'Gestão Escolar CETI'
  };

  const { data: users } = await db
    .from('mpgo_profiles')
    .select('*')
    .eq('full_name', defaultNames[selectedRole])
    .limit(1);

  if (users && users.length > 0) {
    setLoggedUser(users[0]);
  } else {
    alert('Clique em "Novo Cadastro" para criar seu primeiro usuário!');
  }
}

async function handleRegister() {
  const first_name = document.getElementById('reg-first-name').value.trim();
  const last_name = document.getElementById('reg-last-name').value.trim();
  const school = document.getElementById('reg-school').value.trim() || 'CETI Afonso Mafrense';
  const class_group = document.getElementById('reg-class').value;
  const city = document.getElementById('reg-city').value.trim() || 'Altos - PI';
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value.trim() || '123456';

  if (!first_name) {
    alert('Por favor, informe pelo menos o seu nome!');
    return;
  }

  const full_name = `${first_name} ${last_name}`.trim();

  const { data: created, error } = await db
    .from('mpgo_profiles')
    .insert([{
      role: selectedRole,
      first_name,
      last_name,
      full_name,
      email,
      password,
      school,
      class_group,
      city
    }])
    .select()
    .single();

  if (error) {
    alert('Erro ao cadastrar: ' + error.message);
    return;
  }

  alert(`Cadastro realizado com sucesso como ${selectedRole} (${class_group})!`);
  setLoggedUser(created);
}

async function handleRecoverPassword() {
  const identifier = document.getElementById('rec-identifier').value.trim();
  const newPass = document.getElementById('rec-new-pass').value.trim();

  if (!identifier || !newPass) {
    alert('Preencha o e-mail/nome e a nova senha!');
    return;
  }

  const { data: users } = await db
    .from('mpgo_profiles')
    .select('*')
    .or(`full_name.ilike.%${identifier}%,email.ilike.%${identifier}%`)
    .limit(1);

  if (!users || users.length === 0) {
    alert('Conta não encontrada.');
    return;
  }

  await db.from('mpgo_profiles').update({ password: newPass }).eq('id', users[0].id);
  alert(`Senha de ${users[0].full_name} redefinida com sucesso! Faça login agora.`);
  toggleAuthMode('login');
}

function setLoggedUser(user) {
  currentUser = user;
  document.getElementById('welcome-student-name').innerText = user.first_name || user.full_name;
  updateKPIs();

  if (user.role === 'Professor') {
    openTab('professor');
  } else if (user.role === 'Gestor') {
    openTab('gestor');
  } else {
    openTab('inicio');
  }
}

function updateKPIs() {
  if (!currentUser) return;
  const xp = currentUser.xp || 0;
  const level = Math.floor(xp / 100) + 1;
  const acc = currentUser.total_answered > 0
    ? Math.round((currentUser.total_correct / currentUser.total_answered) * 100)
    : 0;

  document.getElementById('kpi-xp').innerText = xp;
  document.getElementById('kpi-level').innerText = `Nível ${level}`;
  document.getElementById('kpi-acc').innerText = `${acc}%`;
  document.getElementById('header-user').innerHTML = `👤 <b>${currentUser.full_name}</b> (${currentUser.class_group || '1º Ano'}) • ${xp} XP`;
}

// ==================== LÓGICA DO JOGO (QUIZ + AVANÇO AUTOMÁTICO) ====================
async function startMission(topic) {
  if (!currentUser) {
    const { data: demo } = await db.from('mpgo_profiles').select('*').eq('role', 'Aluno').limit(1);
    if (demo && demo.length > 0) {
      currentUser = demo[0];
      document.getElementById('welcome-student-name').innerText = currentUser.first_name;
      updateKPIs();
    }
  }

  currentTopic = topic;
  roundCorrect = 0;
  roundTotal = 0;
  qIndex = 0;

  openTab('jogo');
  document.getElementById('game-title').innerText = `🎯 ${topic}`;
  document.getElementById('quiz-container').innerHTML = '<p class="muted-text">Carregando questões do Supabase...</p>';

  let query = db.from('mpgo_questions').select('*').eq('active', true);
  if (topic !== 'Avaliação Diagnóstica Geral') {
    query = query.eq('topic', topic);
  }

  const { data, error } = await query;
  if (error || !data || data.length === 0) {
    document.getElementById('quiz-container').innerHTML = '<p>Nenhuma questão encontrada para este nível.</p>';
    return;
  }

  quizQuestions = topic === 'Avaliação Diagnóstica Geral'
    ? data
    : [...data].sort(() => Math.random() - 0.5);

  renderQuestion();
}

function renderQuestion() {
  clearTimeout(autoNextTimer);
  const fb = document.getElementById('feedback-box');
  const nextBtn = document.getElementById('btn-next');
  fb.style.display = 'none';
  nextBtn.classList.add('hidden');

  if (qIndex >= quizQuestions.length) {
    registerMapiRecord();
    const pct = roundTotal > 0 ? Math.round((roundCorrect / roundTotal) * 100) : 0;

    document.getElementById('quiz-container').innerHTML = `
      <div style="text-align:center; padding: 24px 10px;">
        <h3 style="font-size:1.4rem; color:var(--azul-escuro);">🎉 Desafio Concluído!</h3>
        <p style="font-size:1.05rem;">Você acertou <b>${roundCorrect} de ${roundTotal}</b> questões (${pct}%).</p>
        <p class="muted-text">Os indicadores foram gravados no Supabase e já estão disponíveis no <b>Painel MAPI/SIAA</b> e no <b>Ranking</b>!</p>
        <button class="btn btn-green" onclick="startMission('${currentTopic}')">Jogar Novamente</button>
        <button class="btn" onclick="openTab('ranking')">Ver Ranking 🏆</button>
      </div>
    `;
    return;
  }

  const q = quizQuestions[qIndex];
  document.getElementById('quiz-container').innerHTML = `
    <p style="font-size:0.85rem; color:var(--muted); font-weight:700;">Questão ${qIndex + 1} de ${quizQuestions.length} • ${q.topic}</p>
    <p style="font-size:1.1rem; font-weight:700; margin-bottom:16px;">${q.statement}</p>
    ${q.options.map((opt, idx) => `
      <button class="option-btn" onclick="checkAnswer(${idx}, this)">
        <b>${String.fromCharCode(65 + idx)})</b> ${opt}
      </button>
    `).join('')}
  `;
}

async function checkAnswer(selectedIdx, btnElement) {
  const q = quizQuestions[qIndex];
  const allBtns = document.querySelectorAll('.option-btn');
  allBtns.forEach(b => (b.disabled = true));

  const isCorrect = selectedIdx === q.correct_index;
  roundTotal++;

  if (isCorrect) {
    btnElement.classList.add('correct');
    roundCorrect++;
    if (currentUser) {
      currentUser.xp = (currentUser.xp || 0) + 25;
      currentUser.total_correct = (currentUser.total_correct || 0) + 1;
    }
  } else {
    btnElement.classList.add('wrong');
    allBtns[q.correct_index].classList.add('correct');
  }

  if (currentUser) {
    currentUser.total_answered = (currentUser.total_answered || 0) + 1;
    updateKPIs();
  }

  const fb = document.getElementById('feedback-box');
  fb.style.display = 'block';
  fb.innerHTML = `<b>${isCorrect ? '✅ Resposta Correta! (+25 XP)' : '❌ Atenção à resolução:'}</b><br>${q.explanation}<br><small style="color:#64748b;">⏳ Passando automaticamente em 3 segundos...</small>`;
  document.getElementById('btn-next').classList.remove('hidden');

  clearTimeout(autoNextTimer);
  autoNextTimer = setTimeout(() => {
    nextQuestion();
  }, 3000);

  if (currentUser && currentUser.id) {
    await db.from('mpgo_profiles').update({
      xp: currentUser.xp,
      total_correct: currentUser.total_correct,
      total_answered: currentUser.total_answered
    }).eq('id', currentUser.id);
  }
}

function nextQuestion() {
  clearTimeout(autoNextTimer);
  qIndex++;
  renderQuestion();
}

// ==================== RANKING ====================
async function renderRanking() {
  const container = document.getElementById('ranking-container');
  const filterClass = document.getElementById('ranking-filter-class').value;
  container.innerHTML = '<p class="muted-text">Consultando ranking no Supabase...</p>';

  let query = db.from('mpgo_profiles').select('*').eq('role', 'Aluno').order('xp', { ascending: false }).limit(25);
  if (filterClass !== 'Todas') {
    query = query.eq('class_group', filterClass);
  }

  const { data, error } = await query;
  if (error || !data) {
    container.innerHTML = '<p>Erro ao carregar ranking.</p>';
    return;
  }

  const medals = ['🥇', '🥈', '🥉'];
  container.innerHTML = data.map((u, i) => `
    <div class="rank-row ${i === 0 ? 'top1' : ''}">
      <div>
        <strong style="font-size:1.05rem;">${medals[i] || (i + 1) + 'º'} ${u.full_name}</strong>
        <span style="font-size:0.8rem; color:var(--azul); font-weight:700;"> (${u.class_group || '1º Ano'})</span><br>
        <small style="color:var(--muted);">${u.school} • ${u.total_answered} questões • ${u.total_correct} acertos</small>
      </div>
      <span class="rank-badge">${u.xp} XP</span>
    </div>
  `).join('');
}

// ==================== MAPI / SIAA / GRÁFICOS / PDF / CSV ====================
function classifyMAPI(pct) {
  if (pct < 50) return 'Crítico';
  if (pct < 70) return 'Atenção';
  return 'Consolidado';
}

async function registerMapiRecord() {
  if (!currentUser || roundTotal === 0) return;
  const pct = ((roundCorrect / roundTotal) * 100).toFixed(2);
  const status = classifyMAPI(pct);

  await db.from('go_mapi_history').insert([{
    student_id: currentUser.id,
    student_name: currentUser.full_name,
    class_group: currentUser.class_group || '1º Ano',
    topic: currentTopic,
    score: roundCorrect,
    total_questions: roundTotal,
    percentage: pct,
    mapi_status: status
  }]);
}

async function renderMapi() {
  const tbody = document.getElementById('mapi-tbody');
  const filterClass = document.getElementById('mapi-filter-class').value;
  tbody.innerHTML = '<tr><td colspan="7">Carregando indicadores do Supabase...</td></tr>';

  let query = db.from('go_mapi_history').select('*').order('created_at', { ascending: false });
  if (filterClass !== 'Todas') {
    query = query.eq('class_group', filterClass);
  }

  const { data, error } = await query;
  if (error || !data) return;

  renderSiaaCharts(data);

  const guidance = {
    'Crítico': 'Revisão de base (coeficientes a, b, c e cálculo do Δ) + tutoria individual.',
    'Atenção': 'Exercícios guiados sobre fatoração e fórmula de Bhaskara.',
    'Consolidado': 'Avançar para problemas contextualizados de 2º grau (N4).'
  };
  const pillClass = {
    'Crítico': 'pill-critico',
    'Atenção': 'pill-atencao',
    'Consolidado': 'pill-consolidado'
  };

  tbody.innerHTML = data.map(r => `
    <tr>
      <td><b>${r.student_name}</b></td>
      <td>${r.class_group || '1º Ano'}</td>
      <td>${r.topic}</td>
      <td>${r.score}/${r.total_questions}</td>
      <td><b>${r.percentage}%</b></td>
      <td><span class="pill ${pillClass[r.mapi_status]}">${r.mapi_status}</span></td>
      <td>${guidance[r.mapi_status]}</td>
    </tr>
  `).join('');
}

function renderSiaaCharts(records) {
  const total = records.length || 1;
  const countCons = records.filter(r => r.mapi_status === 'Consolidado').length;
  const countAten = records.filter(r => r.mapi_status === 'Atenção').length;
  const countCrit = records.filter(r => r.mapi_status === 'Crítico').length;

  const pctCons = Math.round((countCons / total) * 100);
  const pctAten = Math.round((countAten / total) * 100);
  const pctCrit = Math.round((countCrit / total) * 100);

  document.getElementById('chart-mapi-bars').innerHTML = `
    <div class="bar-row">
      <div class="bar-label"><span>🟢 Consolidado (≥70%)</span><span>${countCons} (${pctCons}%)</span></div>
      <div class="bar-track"><div class="bar-fill" style="width:${pctCons}%; background:#16a34a;"></div></div>
    </div>
    <div class="bar-row">
      <div class="bar-label"><span>🟡 Atenção (50%–69%)</span><span>${countAten} (${pctAten}%)</span></div>
      <div class="bar-track"><div class="bar-fill" style="width:${pctAten}%; background:#facc15;"></div></div>
    </div>
    <div class="bar-row">
      <div class="bar-label"><span>🔴 Crítico (<50%)</span><span>${countCrit} (${pctCrit}%)</span></div>
      <div class="bar-track"><div class="bar-fill" style="width:${pctCrit}%; background:#dc2626;"></div></div>
    </div>
  `;

  const levels = [
    'N1 – Explorar (Fácil)',
    'N2 – Resolver (Médio)',
    'N3 – Analisar (Difícil)',
    'N4 – Aplicar (Contextualizado)'
  ];

  document.getElementById('chart-levels-bars').innerHTML = levels.map(lvl => {
    const sub = records.filter(r => r.topic === lvl);
    const avg = sub.length > 0
      ? Math.round(sub.reduce((acc, item) => acc + Number(item.percentage), 0) / sub.length)
      : 0;
    return `
      <div class="bar-row">
        <div class="bar-label"><span>${lvl}</span><span>${avg}%</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${avg}%; background:#2563eb;"></div></div>
      </div>
    `;
  }).join('');
}

async function createQuestion() {
  const topic = document.getElementById('new-topic').value;
  const code = document.getElementById('new-code').value.trim();
  const statement = document.getElementById('new-statement').value.trim();
  const options = [
    document.getElementById('new-opt0').value.trim(),
    document.getElementById('new-opt1').value.trim(),
    document.getElementById('new-opt2').value.trim(),
    document.getElementById('new-opt3').value.trim()
  ];
  const correct_index = parseInt(document.getElementById('new-correct').value);
  const explanation = document.getElementById('new-explanation').value.trim();

  if (!statement || options.some(o => !o)) {
    alert('Preencha o enunciado e as 4 alternativas!');
    return;
  }

  const { error } = await db.from('mpgo_questions').insert([{
    code,
    topic,
    statement,
    options,
    correct_index,
    explanation: explanation || 'Resolução comentada cadastrada pelo professor.'
  }]);

  if (error) {
    alert('Erro ao salvar no Supabase: ' + error.message);
    return;
  }

  alert('Questão cadastrada no banco com sucesso!');
  document.getElementById('new-statement').value = '';
  ['new-code', 'new-opt0', 'new-opt1', 'new-opt2', 'new-opt3', 'new-explanation'].forEach(id => {
    document.getElementById(id).value = '';
  });
}

async function exportCSV() {
  const { data } = await db.from('go_mapi_history').select('*').order('created_at', { ascending: false });
  if (!data || !data.length) {
    alert('Sem registros para exportar.');
    return;
  }

  let csv = 'Estudante,Turma,Nivel,Acertos,Total,Percentual,Status MAPI\n';
  data.forEach(r => {
    csv += `"${r.student_name}","${r.class_group || '1º Ano'}","${r.topic}",${r.score},${r.total_questions},${r.percentage}%,${r.mapi_status}\n`;
  });

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'relatorio_mapi_siaa_ensino_medio_mpgo.csv';
  link.click();
}

function exportPDF() {
  window.print();
}

// ==================== PAINEL DO GESTOR ====================
async function renderGestor() {
  const [{ data: users }, { data: mapi }, { data: qs }] = await Promise.all([
    db.from('mpgo_profiles').select('*').order('created_at', { ascending: false }),
    db.from('go_mapi_history').select('*'),
    db.from('mpgo_questions').select('id').eq('active', true)
  ]);

  const students = (users || []).filter(u => u.role === 'Aluno');
  const avgAcc = mapi && mapi.length > 0
    ? Math.round(mapi.reduce((acc, r) => acc + Number(r.percentage), 0) / mapi.length)
    : 0;

  document.getElementById('gestor-total-students').innerText = students.length;
  document.getElementById('gestor-avg-acc').innerText = `${avgAcc}%`;
  document.getElementById('gestor-total-questions').innerText = (qs || []).length;

  const classes = ['1º Ano', '2º Ano', '3º Ano'];
  document.getElementById('gestor-classes-tbody').innerHTML = classes.map(cls => {
    const records = (mapi || []).filter(r => (r.class_group || '1º Ano') === cls);
    const mean = records.length > 0
      ? Math.round(records.reduce((acc, r) => acc + Number(r.percentage), 0) / records.length)
      : 0;
    const status = records.length === 0 ? 'Sem dados' : classifyMAPI(mean);
    return `
      <tr>
        <td><b>${cls}</b></td>
        <td>${records.length}</td>
        <td><b>${mean}%</b></td>
        <td>${status}</td>
      </tr>
    `;
  }).join('');

  document.getElementById('gestor-users-tbody').innerHTML = (users || []).map(u => `
    <tr>
      <td><b>${u.full_name}</b></td>
      <td>${u.role}</td>
      <td>${u.class_group || '-'}</td>
      <td>${u.school}</td>
      <td>${u.xp || 0} XP</td>
    </tr>
  `).join('');
}

// ==================== PERFIL ====================
async function renderProfile() {
  if (!currentUser) return;
  const acc = currentUser.total_answered > 0
    ? Math.round((currentUser.total_correct / currentUser.total_answered) * 100)
    : 0;
  const level = Math.floor((currentUser.xp || 0) / 100) + 1;

  const { data: history } = await db
    .from('go_mapi_history')
    .select('*')
    .ilike('student_name', currentUser.full_name)
    .order('created_at', { ascending: false })
    .limit(10);

  document.getElementById('profile-details').innerHTML = `
    <p><b>Nome Completo:</b> ${currentUser.full_name}</p>
    <p><b>Perfil de Acesso:</b> ${currentUser.role}</p>
    <p><b>Escola / Turma:</b> ${currentUser.school} • ${currentUser.class_group || '1º Ano'}</p>
    <p><b>Cidade:</b> ${currentUser.city}</p>
    <p><b>Nível Atual:</b> Nível ${level} (${currentUser.xp || 0} XP)</p>
    <p><b>Desempenho Geral:</b> ${currentUser.total_correct || 0} acertos em ${currentUser.total_answered || 0} questões (${acc}%)</p>
    <hr style="border:none; border-top:1px solid #e2e8f0; margin:16px 0;">
    <h3>🏅 Conquistas e Medalhas</h3>
    <p>${(currentUser.total_correct || 0) >= 1 ? '✅ <b>Primeiros Passos (N1):</b> Acertou sua primeira questão de 2º grau!' : '🔒 <b>Primeiros Passos (N1):</b> Acerte 1 questão.'}</p>
    <p>${acc >= 70 && (currentUser.total_answered || 0) >= 5 ? '✅ <b>Mestre de Bhaskara (Consolidado MAPI):</b> Aproveitamento igual ou superior a 70%!' : '🔒 <b>Mestre de Bhaskara:</b> Alcance 70% ou mais de acertos (mínimo 5 questões).'}</p>
    <hr style="border:none; border-top:1px solid #e2e8f0; margin:16px 0;">
    <h3>📜 Histórico Recente do Estudante</h3>
    ${history && history.length > 0
      ? history.map(h => `<p>• <b>${h.topic}:</b> ${h.score}/${h.total_questions} acertos (${h.percentage}%) — <b>${h.mapi_status}</b></p>`).join('')
      : '<p class="muted-text">Nenhuma avaliação concluída ainda.</p>'
    }
  `;
}

// Inicialização
renderRanking();