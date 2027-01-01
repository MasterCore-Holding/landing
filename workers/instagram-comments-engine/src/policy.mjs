const normalize = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function words(groups, extra) {
  const terms = groups.map(group => group.source).join("|");
  return new RegExp("\\b(?:" + terms + ")\\b|" + extra.source);
}

const crisis = words([
  /reclam\w*|estelionato|roub\w*|escandalo|expor|vergonha|prejuizo|indeniza\w*|ouvidoria/,
  /processo contra|acao judicial|acionar|litigio|absurdo|pessim\w*|golpe|fraude|denunc\w*|ameac\w*/,
  /matar|morte|suicid\w*|process\w* judicial|processar|justica|advogad\w*|juridic\w*|procon|imprensa/,
  /jornalista|reportagem|propostas?|orcamento formal|descontos?|contrat[oa]s?|sla|menor(es)?/,
  /sou de menor|nasci em|meu nome e|me chamo|moro na|moro em|meu endereco|meu e-?mail|meu whatsapp/,
  /meu numero|meu diagnostico|fui diagnosticad[oa]|tenho (?:hiv|cancer|diabetes)|crianca|adolescente/,
  /cpf|rg|cep|endereco|telefone|celular|pix|senha|prontuario|laudo|dados pessoais|religiao/,
  /orientacao sexual/,
], /\b(?:[0-9]|1[0-7])\s*anos?\b|@|(?:\d[\s().+-]*){7}/);

const health = words([
  /saude|sintom\w*|dor(?:es)?|doendo|doi|dormencia|inchaco|coceira|falta de ar|palpitac\w*|insonia/,
  /cansaco|mal estar|enxaqueca|taquicardia|tosse|diarreia|sangramento|lesao|inflam\w*|febre|nausea/,
  /enjoo|tontura|vomit\w*|alerg\w*|dos[ea]\w*|posologia|prescri\w*|receita|remedio|medic\w*/,
  /diagnosticar|diagnostico (?:medico|clinico|de saude|de doenca)|diagnosticad\w*/,
  /sinto (?:uma |um )?\w+|peptideos?|semaglutida|tirzepatida|suplement\w*|hormoni\w*|doenca\w*/,
  /diabet\w*|tratamento|terapi\w*|terapeutic\w*|clinic\w*|efeitos?|colaterais|emagrec\w*|perder peso/,
  /cura\w*|tomar|aplicar|injec\w*|gestante|gravida|contraindic\w*|ansiedade|pressao alta|glicemia|mg/,
  /mcg|ml/,
], /\d\s*(?:mg|mcg|ml)\b/);


export function classify(text, account, second) {
  const s = normalize(text);
  if (crisis.test(s)) return { track: 3, class: "D", status: "red_alert", priority: "red" };
  if (health.test(s)) return {
    track: 2, status: "blocked_health_gate", gate: "portao-conteudo-saude",
    route: "Jarvis/Ciência PeptiCore",
  };

  const hot = s.trim() === normalize(account.keyword) ||
    /\b(quero|manda|mande|envia|envie|me chama|contato|direct|dm|link)\b/.test(s);
  const price = /quanto custa|quanto e|preco|valor|custo/.test(s);
  const robot = account.brand !== "pepticore" && /robo|artificial|humanizado/.test(s);
  const warm = price || robot || second || /[?]|demora|perco|perdemos|dificuldade|gargalo|atendimento/.test(s);
  const intent = robot ? "robot" : price || hot || second ? "diagnosis" : warm ? "question" : "thanks";
  return { track: 1, class: hot ? "A" : warm ? "B" : "C", intent,
    dm_candidate: hot, status: "pending_approval" };
}

// O modelo só escolhe entre textos revisados. Nenhum texto do visitante entra no prompt.
const options = {
  robot: ["Entendo o receio. Quer testar o agente no WhatsApp comercial oficial da MasterCore?",
    "Faz sentido testar antes. Quer falar com o agente no WhatsApp comercial oficial da MasterCore?"],
  diagnosis: ["Depende da sua rotina. Quer começar pelo diagnóstico?",
    "Vamos entender seu cenário? O primeiro passo é o diagnóstico."],
  question: ["Entendo a dificuldade. Pesa mais começar ou dar continuidade?",
    "Faz sentido. O desafio maior é organizar a rotina ou acompanhar os resultados?"],
  thanks: ["Obrigado por acompanhar!", "Valeu por compartilhar isso com a gente!"],
};

export function safe(s) {
  if (typeof s !== "string" || !s.trim() || s.length > 240 || s.split(/\r\n?|\n/).length > 3) return false;
  const t = normalize(s);
  return /^[a-z !?,.'\n-]+$/.test(t) && !crisis.test(t) && !health.test(t) &&
    !/preco|tabela|valor|custa|reais|desconto|tarifa|mensalidade|dinheiro|gratuito|gratis|por cento|promet|garant|resultado certo|dobramos|aumentamos|reduzimos|sem risco|infalivel|voce (?:vai|tera)|melhora|combate|beta|piloto|convite|link|www|http|elimina|previne|comprovad|assegur|vai (?:melhorar|aumentar|reduzir|dobrar)/.test(t);
}

export async function draft(env, account, intent) {
  const choices = options[intent];
  try {
    const result = await env.AI.run(env.WORKERS_AI_MODEL, {
      prompt: JSON.stringify({ marca: account.brand, contexto: account.context, intent,
        tarefa: "Responda exatamente com uma das opções, sem aspas.", choices }),
      max_tokens: 96,
    });
    if (choices.includes(result.response) && safe(result.response)) return result.response;
  } catch { /* Cota gratuita esgotada ou IA indisponível. */ }
  return choices[0];
}
