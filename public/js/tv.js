/**
 * ============================================
 *  TV — Lógica do Painel da TV (Recepção)
 * ============================================
 * 
 * Controla a exibição da TV da recepção:
 * - Relógio com saudação em tempo real
 * - Carrossel de slides (imagens, vídeos, YouTube)
 * - Exibição de chamadas de pacientes
 * - Alerta sonoro + síntese de voz ao chamar paciente
 * - Comunicação em tempo real via Socket.IO
 * 
 * Todas as APIs usadas aqui são públicas (não requerem autenticação).
 */

const socket = io();               // Conexão Socket.IO com o servidor
let currentSlides = [];             // Lista de slides carregados
let currentSlideIndex = 0;          // Índice do slide ativo no carrossel
let slideInterval = null;           // Timer do próximo slide
let slideDuration = 5000;           // Duração padrão de cada slide (ms)
let configs = {};                   // Configurações do sistema (nome da clínica, mensagem, etc.)
let lastCallId = null;              // ID da última chamada exibida (evita repetir o áudio)

// ========== INICIALIZAÇÃO ==========

document.addEventListener('DOMContentLoaded', () => {
    loadTvState();   // Carrega estado inicial (chamada atual, histórico, configs)
    loadSlides();    // Carrega os slides do carrossel
    startClock();    // Inicia o relógio
    setupSocket();   // Configura eventos do Socket.IO
    initYoutubeApi(); // Inicializa API do YouTube

    // Habilita áudio e síntese de voz após o primeiro clique do usuário
    // (necessário por política de autoplay dos navegadores modernos)
    document.body.addEventListener('click', () => {
        const audio = document.getElementById('audioAlert');
        if (audio) {
            audio.muted = false;
            audio.play().catch(() => { });
        }
        // "Aquece" a síntese de voz para funcionar nas próximas chamadas
        const warmUp = new SpeechSynthesisUtterance('');
        warmUp.volume = 0;
        window.speechSynthesis.speak(warmUp);
    }, { once: true });
});

// ========== RELÓGIO ==========

/**
 * Inicia o relógio da TV com saudação (Bom dia/Boa tarde/Boa noite),
 * data completa e hora atualizada a cada segundo.
 * Também faz refresh periódico do estado a cada 30 segundos.
 */
function startClock() {
    const clockEl = document.getElementById('tvClock');
    const dias = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
    const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

    function update() {
        const now = new Date();
        const h = now.getHours();
        const m = String(now.getMinutes()).padStart(2, '0');
        const hora = `${String(h).padStart(2, '0')}:${m}`;

        // Define a saudação com base no horário
        const saudacao = h < 12 ? 'Bom dia' : (h < 18 ? 'Boa tarde' : 'Boa noite');
        const dia = dias[now.getDay()];
        const numDia = now.getDate();
        const mes = meses[now.getMonth()];
        const ano = now.getFullYear();

        clockEl.querySelector('.clock-greeting').textContent = `${saudacao} •`;
        clockEl.querySelector('.clock-date').textContent = `${dia}, ${numDia} de ${mes} de ${ano}, às ${hora}`;
    }
    update();
    setInterval(update, 1000); // Atualiza a cada segundo

    // Refresh de segurança: recarrega o estado da TV a cada 30 segundos
    setInterval(() => loadTvState(), 30000);
}

// ========== SOCKET.IO — EVENTOS EM TEMPO REAL ==========

/**
 * Configura os listeners de eventos do Socket.IO para
 * receber chamadas, atualizações de slides e configs.
 */
function setupSocket() {
    socket.on('connect', () => {
        console.log('TV Conectada ao servidor');
    });

    // Evento: nova chamada de paciente
    socket.on('nova-chamada', (data) => {
        updateMainCall(data);              // Atualiza o display principal
        playAlert(data.paciente, data.sala); // Toca o alerta sonoro + voz
        fetchHistory();                    // Recarrega o histórico

        // Previne que o loadTvState toque o áudio novamente para a mesma chamada
        lastCallId = '__just_played__';
        setTimeout(() => {
            const currentSenha = document.getElementById('tvSenha')?.textContent;
            const currentNome = document.getElementById('tvNome')?.textContent;
            lastCallId = `${currentSenha}_${currentNome}`;
        }, 3000);
    });

    // Evento: atualização do painel (novo paciente cadastrado, status alterado, etc.)
    socket.on('atualizar-painel', () => {
        loadTvState();
    });

    // Evento: slides foram alterados no admin
    socket.on('atualizar-slides', () => {
        loadSlides();
    });

    // Evento: configurações da TV foram alteradas (nome da clínica, mensagem, etc.)
    socket.on('atualizar-tv-config', () => {
        loadTvState();
    });
}

// ========== ESTADO DA TV (API pública, sem autenticação) ==========

/**
 * Carrega o estado completo da TV do servidor:
 * - Configurações (nome da clínica, mensagem, tempo de slide)
 * - Chamada atual (paciente sendo atendido)
 * - Histórico das últimas 3 chamadas
 * 
 * Se detectar uma nova chamada que ainda não foi tocada, reproduz o áudio.
 */
async function loadTvState() {
    try {
        const res = await fetch('/api/tv/estado');
        const data = await res.json();

        // Aplica configurações
        if (data.configs) {
            configs = data.configs;
            if (configs.nome_clinica) {
                document.getElementById('tvClinicaName').textContent = configs.nome_clinica;
            }
            if (configs.mensagem_tv) {
                document.getElementById('tvMensagem').textContent = configs.mensagem_tv;
            }
            if (configs.slide_tempo) {
                slideDuration = parseInt(configs.slide_tempo) || 5000;
            }
        }

        // Exibe a chamada atual (sincroniza ao abrir a página ou ao reconectar)
        if (data.chamadaAtual) {
            const p = data.chamadaAtual;
            document.getElementById('tvSenha').textContent = p.senha;
            document.getElementById('tvSala').textContent = p.sala_nome || '---';
            document.getElementById('tvNome').textContent = p.nome;

            // Se é uma chamada nova (não tocada pelo evento 'nova-chamada'), toca o áudio
            const callKey = `${p.senha}_${p.nome}`;
            if (lastCallId !== '__just_played__' && callKey !== lastCallId) {
                lastCallId = callKey;
                playAlert(p.nome, p.sala_nome);
            }
        }

        // Renderiza o histórico de chamadas
        renderHistory(data.historico || []);

    } catch (err) {
        console.error('Erro ao carregar estado da TV:', err);
    }
}

/**
 * Busca o histórico atualizado do servidor (chamado após nova chamada).
 */
async function fetchHistory() {
    try {
        const res = await fetch('/api/tv/estado');
        const data = await res.json();
        renderHistory(data.historico || []);
    } catch (err) {
        console.error('Erro ao atualizar histórico:', err);
    }
}

/**
 * Renderiza a lista de "Últimas Chamadas" no painel lateral.
 * Sempre exibe exatamente 3 slots (preenchidos ou vazios).
 * @param {Array} historico - Array de { senha, nome, sala_nome }
 */
function renderHistory(historico) {
    const container = document.getElementById('tvHistorico');

    // Limita a 3 itens no máximo
    const items = historico.slice(0, 3);

    if (items.length === 0) {
        container.innerHTML = `
            <div class="historico-item empty">---</div>
            <div class="historico-item empty">---</div>
            <div class="historico-item empty">---</div>
        `;
        return;
    }

    // Renderiza os itens do histórico
    container.innerHTML = items.map(p => `
        <div class="historico-item">
            <span class="h-senha">${p.senha}</span>
            <span class="h-nome">${p.nome || ''}</span>
            <span class="h-sala">${p.sala_nome || '---'}</span>
        </div>
    `).join('');

    // Preenche os slots restantes (se menos de 3 chamadas)
    while (container.children.length < 3) {
        container.innerHTML += `<div class="historico-item empty">---</div>`;
    }
}

// ========== EXIBIÇÃO DA CHAMADA PRINCIPAL ==========

/**
 * Atualiza o display principal com os dados da chamada.
 * Aplica animação de flash (pisca o fundo) por 5 segundos.
 * @param {Object} data - { senha, sala, paciente }
 */
function updateMainCall(data) {
    const senhaEl = document.getElementById('tvSenha');
    const salaEl = document.getElementById('tvSala');
    const nomeEl = document.getElementById('tvNome');
    const box = document.getElementById('chamadaAtualBox');

    senhaEl.textContent = data.senha;
    salaEl.textContent = data.sala;
    nomeEl.textContent = data.paciente;

    // Animação de flash: remove e re-adiciona a classe para reiniciar
    box.classList.remove('alert-mode');
    void box.offsetWidth; // Force reflow para reiniciar a animação CSS
    box.classList.add('alert-mode');

    // Remove a animação após 5 segundos
    setTimeout(() => {
        box.classList.remove('alert-mode');
    }, 5000);
}

/**
 * Toca o alerta sonoro (beep) e depois anuncia o paciente por voz.
 * O beep toca em loop por ~1 segundo, depois é pausado e a voz fala.
 * @param {string} paciente - Nome do paciente
 * @param {string} sala - Nome da sala
 */
function playAlert(paciente, sala) {
    const audio = document.getElementById('audioAlert');
    if (audio) {
        audio.currentTime = 0;
        audio.volume = 1;
        audio.loop = true;
        audio.play().catch(e => console.log('Autoplay bloqueado:', e));

        // Para o beep após ~1 segundo e anuncia por voz
        setTimeout(() => {
            audio.loop = false;
            audio.pause();
            audio.currentTime = 0;
            if (paciente && sala) {
                speakPatientCall(paciente, sala);
            }
        }, 985);
    } else {
        // Se não há elemento de áudio, fala diretamente
        if (paciente && sala) {
            speakPatientCall(paciente, sala);
        }
    }
}

/**
 * Anuncia a chamada do paciente usando síntese de voz em pt-BR.
 * Exemplo: "Paciente João Silva, comparecer à Consultório 1"
 * @param {string} paciente - Nome do paciente
 * @param {string} sala - Nome da sala/consultório
 */
function speakPatientCall(paciente, sala) {
    if (!window.speechSynthesis) {
        console.warn('speechSynthesis não suportado neste navegador.');
        return;
    }

    // Cancela qualquer fala em andamento
    window.speechSynthesis.cancel();

    const texto = `Paciente ${paciente}, comparecer à ${sala}`;
    const utterance = new SpeechSynthesisUtterance(texto);
    utterance.lang = 'pt-BR';
    utterance.volume = 1;     // Volume máximo
    utterance.rate = 0.95;    // Levemente mais lento para clareza
    utterance.pitch = 1;      // Tom normal

    // Tenta usar uma voz em pt-BR se disponível no sistema
    const voices = window.speechSynthesis.getVoices();
    const ptBrVoice = voices.find(v => v.lang === 'pt-BR')
        || voices.find(v => v.lang.startsWith('pt'));
    if (ptBrVoice) {
        utterance.voice = ptBrVoice;
    }

    window.speechSynthesis.speak(utterance);
}

// ========== CARROSSEL DE SLIDES ==========

/**
 * Carrega os slides ativos do servidor e monta o carrossel.
 * Suporta 3 tipos de slide: imagem, vídeo local e YouTube.
 * Se não há slides, exibe uma mensagem padrão de boas-vindas.
 */
async function loadSlides() {
    try {
        const res = await fetch('/api/tv/slides');
        const slides = await res.json();
        currentSlides = slides;
        currentSlideIndex = 0;

        const container = document.getElementById('carouselContent');

        // Se não há slides, exibe mensagem padrão
        if (slides.length === 0) {
            container.innerHTML = `
                <div class="slide active">
                    <div class="placeholder-slide">
                        <h1>Bem-vindo</h1>
                        <p>Aguarde ser chamado pelo painel</p>
                    </div>
                </div>
            `;
            stopCarousel();
            return;
        }

        // Limpa players do YouTube antigos
        ytPlayers = {};

        // Monta o HTML de cada slide
        container.innerHTML = slides.map((s, i) => {
            let content = '';
            // Calcula o volume (compatibilidade: usa 'volume' ou fallback via 'mudo')
            const volume = s.volume !== undefined && s.volume !== null ? s.volume : (s.mudo ? 0 : 100);

            if (s.tipo === 'youtube') {
                const videoId = extractYoutubeIdFromUrl(s.url_youtube);
                content = `<div id="yt-player-${i}" class="yt-player-container"></div>`;
            } else if (s.tipo === 'video') {
                // Slide de vídeo local: usa tag <video>
                content = `<video src="${s.caminho}" ${volume === 0 ? 'muted' : ''} playsinline></video>`;
            } else {
                // Slide de imagem: usa tag <img>
                content = `<img src="${s.caminho}" alt="Slide">`;
            }

            return `<div class="slide ${i === 0 ? 'active' : ''}" data-type="${s.tipo}" data-id="${i}" data-volume="${volume}">${content}</div>`;
        }).join('');

        // Inicia a rotação automática do carrossel
        startCarousel();

    } catch (err) {
        console.error('Erro loading slides:', err);
    }
}

/**
 * YouTube Player Logic
 */
let ytPlayers = {};
let youtubeApiReady = false;

function initYoutubeApi() {
    const tag = document.createElement('script');
    tag.src = "https://www.youtube.com/iframe_api";
    const firstScriptTag = document.getElementsByTagName('script')[0];
    firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
}

window.onYouTubeIframeAPIReady = () => {
    youtubeApiReady = true;
};

function createYoutubePlayer(index, videoId, volume) {
    if (!youtubeApiReady) {
        setTimeout(() => createYoutubePlayer(index, videoId, volume), 500);
        return;
    }

    ytPlayers[index] = new YT.Player(`yt-player-${index}`, {
        height: '100%',
        width: '100%',
        videoId: videoId,
        playerVars: {
            'autoplay': 0,
            'controls': 0,
            'rel': 0,
            'fs': 0,
            'modestbranding': 1,
            'iv_load_policy': 3,
            'disablekb': 1,
            'enablejsapi': 1
        },
        events: {
            'onReady': (event) => {
                event.target.setVolume(volume);
                if (currentSlideIndex === index) {
                    event.target.playVideo();
                }
            },
            'onStateChange': (event) => {
                // YT.PlayerState.ENDED = 0
                if (event.data === 0 && currentSlideIndex === index) {
                    nextSlide();
                }
            },
            'onError': (event) => {
                console.error(`Erro no player do YouTube (Slide ${index}):`, event.data);

                // Se o vídeo for privado, removido ou não permitir incorporação (101/150)
                if ([101, 150, 100].includes(event.data)) {
                    if (currentSlideIndex === index) {
                        console.warn("Vídeo restrito ou não encontrado. Pulando slide...");
                        nextSlide();
                    }
                }
            }
        }
    });
}

/**
 * Extrai o ID do vídeo de uma URL do YouTube.
 * Suporta: watch?v=, youtu.be/, embed/, live/, shorts/
 * @param {string} url - URL do YouTube
 * @returns {string} ID do vídeo (11 caracteres)
 */
function extractYoutubeIdFromUrl(url) {
    if (!url) return '';
    const match = url.match(/(?:\/|%3D|v=|vi=)([0-9A-Za-z_-]{11})(?:[%#?&]|$)/);
    return match ? match[1] : '';
}

/**
 * Inicia o carrossel: exibe o primeiro slide e agenda o próximo.
 */
function startCarousel() {
    stopCarousel();
    if (currentSlides.length <= 1) {
        playCurrentSlide(0);
        return; // Só tem 1 slide, não precisa rotacionar
    }
    playCurrentSlide(0);
    scheduleNextSlide();
}

/**
 * Para o carrossel (limpa o timer).
 */
function stopCarousel() {
    if (slideInterval) clearTimeout(slideInterval);
}

/**
 * Avança para o próximo slide no carrossel.
 * Pausa o vídeo do slide anterior e inicia o do próximo.
 */
function nextSlide() {
    const container = document.getElementById('carouselContent');
    const slides = container.querySelectorAll('.slide');

    // Remove a classe 'active' do slide atual
    slides[currentSlideIndex].classList.remove('active');

    // Pausa o vídeo do slide anterior (se houver)
    const prevVideo = slides[currentSlideIndex].querySelector('video');
    if (prevVideo) {
        prevVideo.pause();
        prevVideo.currentTime = 0;
    }

    // Avança para o próximo slide (circular)
    currentSlideIndex = (currentSlideIndex + 1) % slides.length;
    slides[currentSlideIndex].classList.add('active');

    // Reproduz o novo slide e agenda o próximo
    playCurrentSlide(currentSlideIndex);
    scheduleNextSlide();
}

/**
 * Reproduz o slide no índice especificado (para vídeos locais).
 * Configura o volume com base no data-volume do slide.
 * @param {number} index - Índice do slide
 */
function playCurrentSlide(index) {
    const container = document.getElementById('carouselContent');
    const slide = container.querySelectorAll('.slide')[index];
    if (!slide) return;
    const type = slide.dataset.type;
    const volume = parseInt(slide.dataset.volume || '100');

    if (type === 'video') {
        const vid = slide.querySelector('video');
        if (vid) {
            vid.currentTime = 0;
            vid.volume = volume / 100;        // Aplica o volume (0.0 a 1.0)
            vid.muted = volume === 0;          // Muta se volume = 0
            vid.play().catch(e => console.log('Video autoplay fail:', e));
        }
    } else if (type === 'youtube') {
        const videoId = extractYoutubeIdFromUrl(currentSlides[index].url_youtube);
        if (!ytPlayers[index]) {
            createYoutubePlayer(index, videoId, volume);
        } else {
            const player = ytPlayers[index];
            if (player.playVideo && player.seekTo) {
                player.seekTo(0);
                player.setVolume(volume);
                player.playVideo();
            }
        }
    }
}

/**
 * Agenda a transição para o próximo slide.
 * Vídeos locais duram sua duração real (não o tempo configurado).
 * YouTube fica no mínimo 30 segundos.
 * Imagens usam o tempo configurado (padrão 5 segundos).
 */
function scheduleNextSlide() {
    const container = document.getElementById('carouselContent');
    const slide = container.querySelectorAll('.slide')[currentSlideIndex];
    const type = slide.dataset.type;

    let time = slideDuration;

    if (type === 'video') {
        // Vídeo local: usa a duração real do vídeo
        const vid = slide.querySelector('video');
        if (vid) {
            if (vid.duration && !isNaN(vid.duration)) {
                setTimer(vid.duration * 1000);
            } else {
                // Se a duração ainda não carregou, espera o metadata
                vid.onloadedmetadata = () => {
                    setTimer(vid.duration * 1000);
                };
                return;
            }
        } else {
            setTimer(time);
        }
    } else if (type === 'youtube') {
        // YouTube: deixa o evento onStateChange tratar o fim ou usa o tempo como fallback caso trave
        setTimer(Math.max(time, 60000 * 5)); // Longo fallback de 5 min
    } else {
        // Imagem: usa o tempo configurado
        setTimer(time);
    }
}

/**
 * Define o timer para avançar ao próximo slide após X milissegundos.
 * @param {number} ms - Tempo em milissegundos
 */
function setTimer(ms) {
    if (slideInterval) clearTimeout(slideInterval);
    slideInterval = setTimeout(nextSlide, ms);
}
