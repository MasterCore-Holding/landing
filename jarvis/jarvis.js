const cockpit = document.querySelector('#cockpit');
const feedback = document.querySelector('output');
const dashboard = document.querySelector('.dashboard');
const demoCompanies = [...dashboard.querySelector('ul').children];
const tasks = document.querySelector('#tasks');
const agents = document.querySelector('#agents');
const demo = { tasks: tasks.textContent, agents: agents.textContent };
let active = false;
let timer;

function notify(message) {
  clearTimeout(timer);
  feedback.textContent = message;
  timer = setTimeout(() => feedback.textContent = '', 3600);
}

function show(vitals) {
  const companies = vitals ? vitals.empresas.map(company => {
    const item = document.createElement('li');
    item.textContent = typeof company === 'string' ? company : company.nome;
    return item;
  }) : demoCompanies;
  dashboard.querySelector('ul').replaceChildren(...companies);
  tasks.textContent = vitals?.tarefas.length ?? demo.tasks;
  agents.textContent = vitals?.agentes.filter(agent => agent?.ativo !== false).length ?? demo.agents;
  active = Boolean(vitals);
  for (const badge of document.querySelectorAll('.badge')) badge.hidden = active;
  cockpit.querySelector('span').textContent = active ? 'Vitrine' : 'Cockpit';
  document.querySelector('#mode').textContent = active
    ? 'Atualizado em ' + new Date(vitals.atualizado_em).toLocaleString('pt-BR')
    : 'Simulação · Dados fictícios';
}

async function request(path, options = {}) {
  const response = await fetch('/jarvis/api/' + path, {
    credentials: 'include', cache: 'no-store', redirect: 'error',
    signal: AbortSignal.timeout(8000), ...options
  });
  if (!response.ok) throw new Error();
  return response;
}

cockpit.onclick = async () => {
  feedback.textContent = '';
  if (active) return show(null);
  cockpit.disabled = true;
  try {
    const response = await request('vitals');
    const data = await response.json();
    if (![data.empresas, data.tarefas, data.agentes].every(Array.isArray)
        || !data.atualizado_em || !Number.isFinite(Date.parse(data.atualizado_em))) {
      throw new Error();
    }
    show(data);
  } catch {
    show(null);
    notify('Acesso restrito');
  } finally {
    cockpit.disabled = false;
  }
};

const actions = document.querySelectorAll('[data-action]');
for (const button of actions) {
  button.onclick = async () => {
    if (!active) return notify('Simulação · ' + button.textContent.trim());
    cockpit.disabled = true;
    for (const item of actions) item.disabled = true;
    try {
      await request('action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: button.dataset.action })
      });
      notify('Ação enviada');
    } catch {
      show(null);
      notify('Ação não confirmada');
    } finally {
      cockpit.disabled = false;
      for (const item of actions) item.disabled = false;
    }
  };
}
