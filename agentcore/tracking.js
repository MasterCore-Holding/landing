// Configuração exclusiva da AgentCore. O gtag do GA4 já existe nas três páginas.
const config = {
  googleAdsId: "",
  googleAdsLeadLabel: "",
  metaPixelId: ""
};

function initPixel(id) {
  if (!window.fbq) {
    const fbq = window.fbq = window._fbq = function () {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
      else fbq.queue.push(arguments);
    };
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    fbq.queue = [];
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.append(script);
  }
  window.fbq('init', id);
  const track = event => window.fbq('trackSingle', id, event);
  track('PageView');
  return track;
}

const campaigns = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

export function initTracking({ googleAdsId, googleAdsLeadLabel, metaPixelId } = config) {
  const query = new URLSearchParams(location.search);
  if (location.origin !== 'https://mastercore.app' ||
      query.getAll('ref').some(ref => /^(qa-|ac10-)/i.test(ref))) return;

  const utms = Object.fromEntries(campaigns.filter(key => query.get(key)).map(key => [key, query.get(key)]));
  function preserveCampaign() {
    for (const link of document.querySelectorAll('a[href]')) {
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin || !/^\/agentcore\/(voz|diagnostico|agendar)\/?$/.test(url.pathname)) continue;
      if (link.getAttribute('href').startsWith('#')) continue;
      for (const [key, value] of Object.entries(utms)) url.searchParams.set(key, value);
      link.href = url.href;
    }
  }
  if (Object.keys(utms).length) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', preserveCampaign);
    else preserveCampaign();
  }

  const ads = googleAdsId && googleAdsLeadLabel;
  if (ads) window.gtag('config', googleAdsId);
  const pixel = metaPixelId ? initPixel(metaPixelId) : null;

  function ga(event, params = {}) {
    window.gtag('event', event, { send_to: 'G-V3GXE7T33Q', ...utms, ...params });
  }

  function click(link) {
    if (!link) return;
    const url = link.href && new URL(link.href, location.href);
    if (url && (/^(wa\.me|(?:www\.|api\.|web\.)?whatsapp\.com)$/i.test(url.hostname) ||
        url.protocol === 'whatsapp:')) {
      ga('whatsapp_click');
    } else if (url && url.origin === location.origin && /^\/agentcore\/agendar\/?$/.test(url.pathname)) {
      ga('schedule_click');
      pixel?.('Schedule');
    } else if (link.matches('.btn, [data-dx], [data-cta], #next, a[href="#diagnosticar"]') ||
        (url && !link.getAttribute('href').startsWith('#') && /^\/agentcore\/(diagnostico|voz)\/?$/.test(url.pathname))) {
      ga('cta_click', { posicao: link.dataset.dx || link.dataset.cta || link.id || 'cta' });
    }
  }

  return {
    click,
    funnel({ etapa, posicao }) {
      ga('agentcore_funil', { etapa, ...(posicao && { posicao }) });
    },
    lead() {
      ga('generate_lead', { origem: 'agentcore-diagnostico' });
      if (ads) window.gtag('event', 'conversion', { send_to: googleAdsId + '/' + googleAdsLeadLabel });
      pixel?.('Lead');
    }
  };
}
