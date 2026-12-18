(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  let comparison=null;
  const gestures = window.CasaGesturePreview.create({video: byId('echo-video'), canvas: byId('hand-overlay'),onObservation:value=>comparison?.primary(value)});
  if(window.CasaDualCamera)comparison=window.CasaDualCamera.create({client:gestures});
  const rtc = window.CasaAlexaRTC.create({video: byId('echo-video'), message: byId('rtc-status'), onStop: () => gestures.stop()});
  const messages = {disconnected: 'Conexão ainda não iniciada.', starting: 'Preparando a página de login…', awaiting_login: 'A página de login está pronta. Toque em Entrar na Amazon e entre na sua conta Amazon.', authenticated: 'Login concluído. Cliente Amazon registrado; o vídeo ainda será verificado.', authenticated_memory: 'Login concluído. Sessão disponível apenas na memória.', refreshing: 'Renovando a conexão salva…', login_expired: 'A Amazon não renovou o acesso. Reinicie a ponte para entrar novamente.', login_failed: 'O login não foi concluído. Você pode tentar novamente.'};
  let opening = false, busy = false, operationId = 0, deviceFingerprint = '', lastAuthenticated = null, latestState = {};
  async function post(path, body = {}) {
    const response = await fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Operação indisponível.');
    return result;
  }
  async function operate(path, body = {}, interrupt = false) {
    if (busy && !interrupt) return;
    const current = ++operationId;
    if (path === '/api/channel/stop') {rtc.stop(); byId('rtc-status').textContent = 'Transmissão encerrada neste navegador.';}
    busy = true; byId('operation').textContent = 'Aguardando resposta da Amazon…';
    await status();
    try {
      await post(path, body);
      if (current === operationId) {
        if (path === '/api/camera/start') {rtc.start(); gestures.setCamera(body.id);}
        byId('operation').textContent = 'Consulta concluída. Veja o resultado abaixo.';
      }
    }
    catch (error) {if (current === operationId) byId('operation').textContent = error.message;}
    finally {if (current === operationId) busy = false; await status();}
  }
  function render(state) {
    latestState = state;
    if (lastAuthenticated !== state.authenticated) {byId('login-panel').open = !state.authenticated; lastAuthenticated = state.authenticated;}
    byId('open-camera').disabled = !state.authenticated || busy || ['requesting','awaiting_directive','session_received','streaming','stalled'].includes(state.video?.phase);
    byId('status').textContent = messages[state.phase] || 'Verificando conexão…';
    byId('connection').textContent = state.authenticated ? 'Amazon: cliente registrado.' : 'Amazon: aguardando login.';
    const link = byId('open-login');
    link.hidden = !state.loginUrl;
    byId('login-help').hidden = !state.loginUrl;
    byId('login').hidden = Boolean(state.loginUrl);
    if (state.loginUrl) link.href = state.loginUrl;
    byId('login').disabled = opening || ['starting', 'awaiting_login', 'refreshing'].includes(state.phase) || state.authenticated;
    byId('remember').disabled = state.authenticated || ['starting', 'awaiting_login'].includes(state.phase);
    byId('discover').disabled = !state.authenticated || busy;
    byId('channel').disabled = !state.authenticated || busy;
    const channel = state.channel || {};
    byId('channel-status').textContent = 'Canal Amazon: ' + (channel.phase || 'disconnected') + (channel.httpStatus ? ' · HTTP ' + channel.httpStatus : '');
    const phases = {disconnected: 'ainda não conectado', requesting: 'solicitando à Amazon', awaiting_directive: 'solicitação enviada; aguardando sessão', session_received: 'sessão recebida; negociação do vídeo pendente', rejected: 'a Amazon recusou a solicitação', ended: 'sessão encerrada pela Amazon', streaming: 'recebendo imagem', stalled: 'imagem sem atualização recente'};
    byId('video').textContent = 'Vídeo: ' + (phases[state.video?.phase] || 'ainda não conectado') + (state.video?.frames ? ` · ${state.video.frames} frames verificados no navegador.` : '. Nenhuma imagem recebida.');
    byId('diagnostic').textContent = JSON.stringify({login: state.phase, discovery: state.discoveryPhase, channel, video: state.video, lastEvent: state.lastEvent, recentDirectives: state.recentDirectives || []}, null, 2);
    const fingerprint = JSON.stringify([state.devices || [], channel.phase, busy]);
    if (fingerprint !== deviceFingerprint) {
      deviceFingerprint = fingerprint; byId('devices').replaceChildren();
      for (const device of state.devices || []) {
        const article = document.createElement('article'), label = document.createElement('p'), button = document.createElement('button');
        label.textContent = device.name + (device.model ? ' · ' + device.model : '');
        button.textContent = device.cameraEndpointAvailable ? 'Solicitar vídeo desta câmera' : 'Endpoint de câmera ainda não identificado';
        button.disabled = busy || channel.phase !== 'ready' || !device.cameraEndpointAvailable;
        button.addEventListener('click', () => operate('/api/camera/start', {id: device.id}));
        article.append(label, button); byId('devices').append(article);
      }
    }
  }
  async function status() {
    if (document.hidden) return;
    try {const response = await fetch('/api/status'); if (!response.ok) throw new Error(); render(await response.json());}
    catch {byId('status').textContent = 'A ponte local está indisponível. Deixe o processo aberto neste Mac.';}
  }
  byId('login').addEventListener('click', async () => {
    opening = true; byId('login').disabled = true;
    try {
      const response = await fetch('/api/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({remember: byId('remember').checked})});
      if (!response.ok) throw new Error(); render(await response.json());
    } catch {byId('status').textContent = 'Não foi possível abrir o login manual.';}
    finally {opening = false; await status();}
  });
  byId('discover').addEventListener('click', () => operate('/api/discover'));
  byId('open-camera').addEventListener('click', async () => {
    if (busy) return;
    busy = true; const current = ++operationId;
    byId('operation').textContent = 'Preparando a câmera da Echo…'; await status();
    try {
      let devices = latestState.devices || [];
      if (!devices.length) devices = (await post('/api/discover')).devices;
      if (current !== operationId) return;
      const cameras = devices.filter(d => d.manufacturer === 'Amazon' && d.cameraEndpointAvailable);
      if (cameras.length !== 1) throw new Error('Escolha a câmera em “Fonte de vídeo e diagnóstico”.');
      if (latestState.channel?.phase !== 'ready') await post('/api/channel', {profile:'modern'});
      if (current !== operationId) return;
      await post('/api/camera/start', {id:cameras[0].id});
      if (current === operationId) {rtc.start(); gestures.setCamera(cameras[0].id); byId('operation').textContent = 'Câmera solicitada. Aguardando a imagem…';}
    } catch (error) {if (current === operationId) byId('operation').textContent = error.message;}
    finally {if (current === operationId) busy = false; await status();}
  });
  byId('channel').addEventListener('click', () => operate('/api/channel', {profile: byId('gateway').value}));
  byId('stop-channel').addEventListener('click', () => operate('/api/channel/stop', {}, true));
  status(); setInterval(status, 2000);
})();

// Compose only the two video images. No microphone, overlays or upload.
(() => {
  const el=id=>document.getElementById(id);
  const videos=['echo-video','mac-video'].map(el);
  const start=el('record-start'),stop=el('record-stop'),link=el('record-download');
  const status=el('record-status'),label=el('capture-label');
  let session=null;
  const available=v=>v.readyState>=2 && v.videoWidth && !v.paused &&
    v.srcObject?.getVideoTracks().some(t=>t.readyState==='live'&&!t.muted);
  function finish(reason=''){
    if(!session||session.stopping)return;
    session.stopping=true;
    session.reason=reason;
    clearInterval(session.timer);
    stop.disabled=true;
    if(session.recorder.state!=='inactive')session.recorder.stop();
  }
  function reset(){
    clearInterval(session?.timer);
    session?.stream.getTracks().forEach(t=>t.stop());
    session=null;
    start.disabled=false;
    stop.disabled=true;
    label.textContent='IMAGEM LOCAL · SEM GRAVAÇÃO';
  }
  start.addEventListener('click',()=>{
    if(session)return;
    if(!videos.every(available)){status.textContent='Aguarde imagem ao vivo da Echo e do MacBook antes de iniciar.';return;}
    const canvas=document.createElement('canvas');
    if(!window.MediaRecorder||!canvas.captureStream){status.textContent='Gravação indisponível neste navegador. Abra o painel no Chrome do Mac.';return;}
    canvas.width=1920;canvas.height=540;
    const ctx=canvas.getContext('2d');
    let stream;
    try{
      const format=['video/mp4','video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
      stream=canvas.captureStream(24);
      const recorder=new MediaRecorder(stream,format?{mimeType:format}:{});
      const chunks=[],began=performance.now();
      session={recorder,stream};
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      recorder.onerror=()=>finish('Gravação interrompida pelo navegador. ');
      recorder.onstop=()=>{
        const reason=session.reason||'';
        reset();
        if(!chunks.length){status.textContent='Não foi possível gerar o vídeo.';return;}
        const type=recorder.mimeType||chunks[0].type;
        if(link.href)URL.revokeObjectURL(link.href);
        link.href=URL.createObjectURL(new Blob(chunks,{type}));
        link.download='Casa-'+new Date().toISOString().replace(/[:.]/g,'-')+(type.includes('mp4')?'.mp4':'.webm');
        link.hidden=false;
        status.textContent=reason+'Vídeo pronto. Se o download não iniciar, clique em Salvar vídeo novamente.';
        link.click();
      };
      const times=videos.map(v=>v.currentTime),last=videos.map(()=>began);
      function draw(){
        const now=performance.now();
        ctx.fillStyle='black';ctx.fillRect(0,0,1920,540);
        for(const [i,v] of videos.entries()){
          if(available(v)&&times[i]!==v.currentTime){times[i]=v.currentTime;last[i]=now;}
          if(now-last[i]>2500){finish('Uma câmera perdeu a imagem. ');return;}
          if(!available(v))continue;
          const scale=Math.min(960/v.videoWidth,540/v.videoHeight);
          const w=v.videoWidth*scale,h=v.videoHeight*scale;
          ctx.drawImage(v,960*i+(960-w)/2,(540-h)/2,w,h);
        }
        const seconds=Math.floor((now-began)/1000);
        label.textContent='🔴 GRAVANDO · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      }
      draw();recorder.start(1000);
      session.timer=setInterval(draw,1000/24);
      start.disabled=true;stop.disabled=false;
      status.textContent='Gravando as duas câmeras sem áudio. Clique em Parar e salvar ao terminar.';
    }catch{stream?.getTracks().forEach(t=>t.stop());reset();status.textContent='Não foi possível iniciar a gravação. Tente no Chrome do Mac.';}
  });
  stop.addEventListener('click',()=>finish());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finish('A aba foi ocultada. ');});
  window.addEventListener('beforeunload',e=>{if(session){e.preventDefault();e.returnValue='';}});
})();
