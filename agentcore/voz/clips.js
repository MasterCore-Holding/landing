// Carrega cada fala sob demanda. Só entregamos ao player uma resposta de áudio válida.
self.onmessage = async ({data: path}) => {
  let audio = null;
  try {
    const response = await fetch(path, {mode:'same-origin'});
    if (response.ok && !response.headers.get('content-type')?.includes('text/html')) {
      audio = await response.blob();
    }
  } catch { /* A transcrição continua disponível sem rede. */ }
  self.postMessage({path, audio});
};
