function iniciarQualificacao(form, confirmarRegistro) {
  const fields = form.querySelector('fieldset');
  const button = form.querySelector('button');
  const feedback = form.querySelector('[role="status"]');
  const params = new URLSearchParams(location.search);
  const value = name => form.elements.namedItem(name).value.trim();

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (fields.disabled) return;
    if (!form.elements.namedItem('aceite_lgpd').checked) {
      feedback.textContent = 'Marque o consentimento para enviar o pedido.';
      return;
    }
    if (!form.reportValidity()) return;
    const whatsapp = value('whatsapp').replace(/\D/g, '');
    if (!/^(?:55)?[1-9]\d{9,10}$/.test(whatsapp)) {
      feedback.textContent = 'Confira o WhatsApp e inclua o DDD.';
      form.elements.namedItem('whatsapp').focus();
      return;
    }
    const objetivo = value('objetivo');
    const frentes = Array.from(form.querySelectorAll('[name="frentes"]:checked'), input => input.value);
    const payload = {
      status: 'completo',
      origem: 'radar-qualificacao',
      utm_source: params.get('utm_source') || 'radarcore',
      utm_medium: params.get('utm_medium') || 'landing_radarcore',
      utm_campaign: params.get('utm_campaign') || 'radar_b2b',
      nome: value('nome'), email: value('email'), empresa: value('empresa'), whatsapp, objetivo,
      observacao: 'RADARCORE-B2B | ' + objetivo + (frentes.length ? ' | Frentes: ' + frentes.join(', ') : ''),
      aceite_lgpd: true, aceite_lgpd_em: new Date().toISOString(), lgpd: true, aceite: true
    };
    if (!payload.nome || !payload.empresa || !objetivo) {
      feedback.textContent = 'Preencha nome, empresa e objetivo.';
      return;
    }
    fields.disabled = true;
    feedback.textContent = 'Enviando pedido…';
    try {
      const response = await fetch('https://mastercore-qualificacao-webhook.mastercore-group.workers.dev', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(20000)
      });
      await confirmarRegistro(response);
      form.reset();
      fields.hidden = true;
      feedback.textContent = 'Contato registrado pela MasterCore. Obrigado por enviar seu pedido.';
      feedback.focus();
    } catch {
      fields.disabled = false;
      feedback.textContent = 'Não conseguimos confirmar o registro. Seus dados continuam no formulário.';
      button.textContent = 'Tentar novamente';
      button.focus();
    }
  });
  fields.disabled = false;
}
