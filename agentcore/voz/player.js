const turns = [
  'Olá! Aqui é a assistente de voz da AgentCore. Vi que você acabou de pedir contato no site. Você prefere conversar sobre atendimento para novos leads, confirmação de agenda ou cobrança amigável?',
  'Perfeito. Para eu montar o cenário da sua operação, hoje a maior parte dos contatos chega pelo WhatsApp, por telefone no PABX atual ou nos dois canais?',
  'Ótimo, já registrei tudo no CRM e conferi a agenda disponível. Posso reservar uma conversa de diagnóstico de quinze minutos para amanhã às dez horas e enviar a confirmação no seu WhatsApp agora?',
  'Combinado! Horário reservado e confirmação enviada no seu WhatsApp com o resumo da nossa conversa. Se precisar de qualquer ajuste, é só chamar. Até logo!',
  'Sem problema nenhum. Já registrei o resumo do nosso atendimento no CRM e estou transferindo a chamada para um especialista humano agora mesmo. Um instante, por favor.'
];

export function createPlayer(root, onDecision) {
  const find = selector => root.querySelector(selector);
  const call = find('[data-call]');
  const status = find('[data-status]');
  const sound = find('[data-sound]');
  const duration = find('time');
  const log = find('[role="log"]');
  const replies = find('[data-replies]');
  const clips = root.querySelectorAll('audio[data-src]');
  const note = find('[data-audio-note]');
  const ring = find('[data-ring]');
  let tone;
  function chime() {
    if (muted || !ring.querySelector('input').checked || !window.AudioContext) return;
    try {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const now = context.currentTime;
      oscillator.frequency.value = 520;
      gain.gain.setValueAtTime(.035, now);
      gain.gain.exponentialRampToValueAtTime(.0001, now+.18);
      oscillator.connect(gain).connect(context.destination);
      oscillator.onended = () => context.close().catch(()=>{});
      oscillator.start();
      oscillator.stop(now+.2);
      tone = oscillator;
    } catch { /* O toque é opcional. */ }
  }
  let clock, current, loader, muted = false;

  function pause() {
    tone?.disconnect();
    tone = null;
    current?.pause();
    current = null;
    call.classList.remove('playing');
  }
  function stop(label='Chamada encerrada') {
    pause();
    if (clock !== undefined) clearInterval(clock);
    clock = undefined;
    status.textContent = label;
  }
  function startCall() {
    const started = Date.now();
    status.textContent = 'Chamada em andamento';
    clock = setInterval(() => {
      const seconds = Math.floor((Date.now()-started)/1000);
      duration.textContent = [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
    }, 1000);
  }
  function unavailable(clip) {
    if (clip!==current) return;
    pause();
    note.textContent = 'Áudio indisponível. Continue pela transcrição.';
  }
  for (const clip of clips) {
    clip.onplaying = () => {
      if (current===clip && !muted) call.classList.add('playing');
    };
    clip.onpause = clip.onended = clip.onwaiting = () => {
      if (current===clip) call.classList.remove('playing');
    };
    clip.onerror = () => unavailable(clip);
  }
  sound.onclick = () => {
    muted = !muted;
    sound.setAttribute('aria-pressed', String(!muted));
    sound.textContent = muted ? 'Mudo' : 'Som';
    if (muted) pause();
    note.textContent = muted ? 'Som desativado.' : 'Som ativado para a próxima fala.';
  };
  function add(text, style='') {
    const line = document.createElement('p');
    line.className = style;
    line.textContent = text;
    log.append(line);
    log.scrollTop = log.scrollHeight;
  }
  function play(clip) {
    if (clip!==current || muted) return;
    try {
      clip.currentTime = 0;
      clip.play().catch(() => unavailable(clip));
    } catch {
      unavailable(clip);
    }
  }
  function load({data:{path, audio}}) {
    const clip = Array.from(clips).find(item=>item.dataset.src===path);
    if (!audio?.size) return unavailable(clip);
    if (!clip.src) clip.src = URL.createObjectURL(audio);
    play(clip);
  }
  function speak(index) {
    pause();
    add(turns[index]);
    note.textContent = '';
    if (muted) return;
    const clip = current = clips[index];
    try {
      if (clip.src) return play(clip);
      if (!loader) {
        loader = new Worker('/agentcore/voz/clips.js');
        loader.onmessage = load;
        loader.onerror = event => {
          event.preventDefault();
          if (current) unavailable(current);
        };
      }
      loader.postMessage(clip.dataset.src);
    } catch {
      unavailable(clip);
    }
  }
  function options(labels, answer) {
    replies.replaceChildren();
    replies.hidden = false;
    labels.forEach((label,index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.onclick = () => {
        log.focus({preventScroll:true});
        replies.hidden = true;
        add(label, 'user');
        answer(index);
      };
      replies.append(button);
    });
  }
  function finish(choice) {
    const transfer = choice==='1';
    stop(transfer ? 'Chamada transferida' : 'Chamada encerrada');
    speak(transfer ? 4 : 3);
  }
  function qualify() {
    speak(1);
    options(['WhatsApp','Telefone no PABX','Nos dois canais'], () => {
      speak(2);
      if (onDecision) onDecision();
      else options(['Aprovar reserva','Transferir para humano'], index=>finish(String(index)));
    });
  }
  function reset() {
    stop('Chamada simulada');
    duration.textContent = '00:00';
    log.replaceChildren();
    note.textContent = '';
    ring.hidden = false;
    options(['Iniciar chamada'], () => {
      ring.hidden = true;
      startCall();
      speak(0);
      chime();
      options(['Novos leads','Confirmação de agenda','Cobrança amigável'], qualify);
    });
  }
  window.addEventListener('pagehide', () => {
    stop();
    loader?.terminate();
    loader = null;
    for (const clip of clips) {
      if (clip.src) URL.revokeObjectURL(clip.src);
      clip.removeAttribute('src');
    }
  });
  return {reset, finish, pause, stop};
}
