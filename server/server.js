console.log("DEBUG: Starting server script...");
/**
 * ============================================
 *  SERVIDOR PRINCIPAL — FluxoPaciente
 * ============================================
 * 
 * Arquivo principal que inicializa o Express, Socket.IO,
 * define rotas de página, API pública da TV, eventos em
 * tempo real via WebSocket, e tarefas agendadas (cron).
 */

// Carrega variáveis de ambiente do arquivo .env
require('dotenv').config();

// Importações de módulos
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const session = require('express-session');
const path = require('path');
const cron = require('node-cron');
const { getDb, resetSenhasDiarias, limparDadosAntigos } = require('./database');

// Cria a aplicação Express e o servidor HTTP
const app = express();
const server = http.createServer(app);
const io = new Server(server); // Instância do Socket.IO para comunicação em tempo real

// Configurações do servidor
const PORT = process.env.PORT || 3000;          // Porta padrão: 3000
const HOST = process.env.HOST || '0.0.0.0';     // Escuta em todas as interfaces de rede
const RETENTION_MONTHS = parseInt(process.env.DATA_RETENTION_MONTHS) || 6; // Meses de retenção de dados

// Inicializa o banco de dados (cria tabelas e dados iniciais se necessário)
getDb();

// ========== MIDDLEWARES ==========

// Configuração de sessão (autenticação baseada em cookie)
const sessionMiddleware = session({
    secret: process.env.SESSION_SECRET || 'fluxo-paciente-fallback-secret',
    resave: false,               // Não regrava sessão se não foi modificada
    saveUninitialized: false,    // Não salva sessões vazias
    cookie: {
        maxAge: 24 * 60 * 60 * 1000 // Cookie expira em 24 horas
    }
});

app.use(sessionMiddleware);                                        // Habilita sessões
app.use(express.json());                                           // Parse de JSON no body
app.use(express.urlencoded({ extended: true }));                   // Parse de formulários
app.use(express.static(path.join(__dirname, '..', 'public')));    // Arquivos estáticos (CSS, JS, imagens)

// Security Headers
const helmet = require('helmet');
app.use(helmet({
    contentSecurityPolicy: false, // Desabilitado por enquanto para evitar quebra de scripts inline/CDNs
}));

// Compartilha sessão do Express com o Socket.IO
io.engine.use(sessionMiddleware);

// Torna o Socket.IO acessível dentro das rotas via req.app.get('io')
app.set('io', io);

// ========== ROTAS DE PÁGINAS HTML ==========

const { requireAuth, requireRole, checkLicense } = require('./middleware/auth');

// Página inicial — redireciona para admin (se logado) ou login
app.get('/', (req, res) => {
    if (req.session && req.session.userId) {
        return res.redirect('/admin');
    }
    res.redirect('/login');
});

// Página de login (pública)
app.get('/login', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'views', 'login.html'));
});

// Painel administrativo (requer autenticação)
app.get('/admin', requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'views', 'admin.html'));
});

// Página da TV (pública — exibida no televisor da recepção)
app.get('/tv', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'views', 'tv.html'));
});

// ========== API PÚBLICA DA TV (sem autenticação) ==========

/**
 * GET /api/tv/estado
 * Retorna o estado atual da TV: chamada ativa, histórico e configurações.
 * Usado pela página da TV para atualizar a exibição em tempo real.
 */
app.get('/api/tv/estado', (req, res) => {
    const db = getDb();

    // Busca a chamada atual (último paciente chamado hoje)
    const chamadaAtual = db.prepare(`
        SELECT p.*, s.nome as sala_nome FROM pacientes p
        JOIN salas s ON p.sala_id = s.id
        WHERE p.status = 'chamado' AND date(p.data_cadastro) = date('now', 'localtime')
        ORDER BY p.data_chamada DESC LIMIT 1
    `).get();

    // Busca as 3 últimas chamadas (excluindo a atual) para o histórico
    const historico = db.prepare(`
        SELECT p.senha, p.nome, s.nome as sala_nome FROM pacientes p
        JOIN salas s ON p.sala_id = s.id
        WHERE p.status = 'chamado' AND date(p.data_cadastro) = date('now', 'localtime')
        ORDER BY p.data_chamada DESC LIMIT 3 OFFSET 1
    `).all();

    // Carrega todas as configurações do sistema (nome da clínica, mensagem, etc.)
    const configs = {};
    db.prepare('SELECT chave, valor FROM configuracoes').all().forEach(c => {
        configs[c.chave] = c.valor;
    });

    res.json({ chamadaAtual, historico, configs });
});

/**
 * GET /api/tv/slides
 * Retorna os slides ativos para exibição no carrossel da TV.
 */
app.get('/api/tv/slides', (req, res) => {
    const db = getDb();
    const slides = db.prepare('SELECT * FROM slides WHERE ativo = 1 ORDER BY ordem ASC').all();
    res.json(slides);
});

// ========== ROTAS DA API PROTEGIDA (requer autenticação) ==========

app.use('/api/auth', require('./routes/auth'));                          // Login / Logout / Verificação
app.use('/api/licenca', requireAuth, require('./routes/licenca'));       // Gerenciamento de Licença
app.use('/api/pacientes', requireAuth, checkLicense, require('./routes/pacientes'));   // CRUD de pacientes (filtros internos por role)
app.use('/api/salas', requireAuth, checkLicense, require('./routes/salas'));           // CRUD de salas (leitura pública, escrita admin)
app.use('/api/slides', requireAuth, checkLicense, requireRole('master', 'coordenador'), require('./routes/slides'));         // Gerenciamento de slides (admin+)
app.use('/api/dashboard', requireAuth, checkLicense, requireRole('master', 'coordenador'), require('./routes/dashboard'));   // Dashboard e exportação Excel (admin+)
app.use('/api/configuracoes', requireAuth, checkLicense, require('./routes/configuracoes')); // Configurações (filtros internos por role)

// ========== SOCKET.IO — EVENTOS EM TEMPO REAL ==========

io.on('connection', (socket) => {
    console.log(`🔌 Cliente conectado: ${socket.id}`);

    /**
     * Evento: chamar-paciente
     * Chamado quando o operador clica "Chamar Próximo" para uma sala específica.
     * Busca o próximo paciente aguardando na sala, muda o status para 'chamado',
     * e notifica todos os clientes (TV + painéis admin).
     */
    socket.on('chamar-paciente', (data) => {
        const db = getDb();
        const { salaId } = data;

        // Busca o próximo paciente aguardando nesta sala (por ordem de chegada)
        const paciente = db.prepare(`
      SELECT p.*, s.nome as sala_nome
      FROM pacientes p
      JOIN salas s ON p.sala_id = s.id
      WHERE p.sala_id = ? AND p.status = 'aguardando'
      AND date(p.data_cadastro) = date('now', 'localtime')
      ORDER BY p.id ASC
      LIMIT 1
    `).get(salaId);

        if (paciente) {
            // Atualiza o status do paciente para 'chamado' e registra a hora da chamada
            db.prepare(`
        UPDATE pacientes SET status = 'chamado', data_chamada = datetime('now', 'localtime')
        WHERE id = ?
      `).run(paciente.id);

            // Emite a chamada para a TV (exibe nome e sala no televisor)
            io.emit('nova-chamada', {
                id: paciente.id,
                senha: paciente.senha,
                paciente: paciente.nome,
                sala: paciente.sala_nome,
                salaId: paciente.sala_id,
                timestamp: Date.now()
            });

            // Atualiza o painel admin (fila de espera, dashboard, etc.)
            io.emit('atualizar-painel');
        }
    });

    /**
     * Evento: rechamar-ultimo
     * Re-envia a chamada do último paciente chamado para a TV.
     * Não altera o banco de dados — apenas repete a chamada.
     */
    socket.on('rechamar-ultimo', () => {
        const db = getDb();

        // Busca o último paciente que foi chamado hoje
        const ultimo = db.prepare(`
      SELECT p.*, s.nome as sala_nome
      FROM pacientes p
      JOIN salas s ON p.sala_id = s.id
      WHERE p.status = 'chamado'
      AND date(p.data_cadastro) = date('now', 'localtime')
      ORDER BY p.data_chamada DESC
      LIMIT 1
    `).get();

        if (ultimo) {
            // Re-emite a chamada na TV
            io.emit('nova-chamada', {
                id: ultimo.id,
                senha: ultimo.senha,
                paciente: ultimo.nome,
                sala: ultimo.sala_nome,
                salaId: ultimo.sala_id,
                timestamp: Date.now()
            });
        }
    });

    /**
     * Evento: chamar-paciente-especifico
     * Chama um paciente específico pelo ID (independente da fila).
     * Usado quando o operador seleciona manualmente um paciente.
     */
    socket.on('chamar-paciente-especifico', (data) => {
        const db = getDb();
        const { pacienteId } = data;

        // Busca o paciente pelo ID
        const paciente = db.prepare(`
      SELECT p.*, s.nome as sala_nome
      FROM pacientes p
      JOIN salas s ON p.sala_id = s.id
      WHERE p.id = ?
    `).get(pacienteId);

        if (paciente) {
            // Atualiza status para 'chamado'
            db.prepare(`
        UPDATE pacientes SET status = 'chamado', data_chamada = datetime('now', 'localtime')
        WHERE id = ?
      `).run(paciente.id);

            // Emite chamada na TV e atualiza painéis
            io.emit('nova-chamada', {
                id: paciente.id,
                senha: paciente.senha,
                paciente: paciente.nome,
                sala: paciente.sala_nome,
                salaId: paciente.sala_id,
                timestamp: Date.now()
            });

            io.emit('atualizar-painel');
        }
    });

    /**
     * Evento: atualizar-tv-config
     * Recarrega configurações na TV (nome da clínica, mensagem do rodapé).
     * Disparado quando o admin salva uma configuração.
     */
    socket.on('atualizar-tv-config', () => {
        io.emit('atualizar-tv-config');
    });

    // Quando um cliente desconecta
    socket.on('disconnect', () => {
        console.log(`❌ Cliente desconectado: ${socket.id}`);
    });
});

// ========== TAREFAS AGENDADAS (CRON) ==========

// Reset diário à meia-noite: arquiva pacientes do dia anterior e reinicia numeração
cron.schedule('0 0 * * *', () => {
    console.log('⏰ Executando reset diário...');
    resetSenhasDiarias();
    io.emit('atualizar-painel');
});

// Limpeza mensal no dia 1 às 01:00: remove registros antigos para economizar espaço
cron.schedule('0 1 1 * *', () => {
    console.log('⏰ Executando limpeza de dados antigos...');
    limparDadosAntigos(RETENTION_MONTHS);
});

// ========== INICIALIZAÇÃO DO SERVIDOR ==========

server.listen(PORT, HOST, () => {
    // Detecta o IP local da máquina para exibir na mensagem de inicialização
    const networkInterfaces = require('os').networkInterfaces();
    const localIp = Object.values(networkInterfaces)
        .flat()
        .find(i => i.family === 'IPv4' && !i.internal);

    console.log('\n╔══════════════════════════════════════════════╗');
    console.log('║   🏥 FluxoPaciente - Sistema de Gestão       ║');
    console.log('╠══════════════════════════════════════════════╣');
    console.log(`║   Local:   http://localhost:${PORT}             ║`);
    if (localIp) {
        console.log(`║   Rede:    http://${localIp.address}:${PORT}       ║`);
    }
    console.log(`║   TV:      http://localhost:${PORT}/tv            ║`);
    console.log('╠══════════════════════════════════════════════╣');
    console.log('║   Logins:                                            ║');
    console.log('║   - admMaster                                        ║');
    console.log('║   - admCoord01                                       ║');
    console.log('║   - usoRecep01                                       ║');
    console.log('╚══════════════════════════════════════════════╝\n');
});
