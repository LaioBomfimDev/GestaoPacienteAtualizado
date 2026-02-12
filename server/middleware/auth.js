/**
 * ============================================
 *  MIDDLEWARE DE AUTENTICAÇÃO E AUTORIZAÇÃO
 * ============================================
 * 
 * Verifica se o usuário está logado e se possui o nível
 * de acesso (role) necessário para acessar a rota.
 * 
 * Roles disponíveis: master, coordenador, recepcao
 */

/**
 * Middleware que exige autenticação.
 * - Requisições à API: retorna JSON com status 401
 * - Requisições de página: redireciona para /login
 */
function requireAuth(req, res, next) {
    // Se a sessão existe e tem userId, está autenticado
    if (req.session && req.session.userId) {
        return next();
    }

    // Verifica se é uma requisição de API (mesmo se montada em sub-rotas)
    // originalUrl contém o caminho completo (ex: /api/salas)
    if (req.originalUrl && req.originalUrl.startsWith('/api/')) {
        return res.status(401).json({ error: 'Não autorizado. Faça login.' });
    }

    // Requisições de página são redirecionadas para o login
    return res.redirect('/login');
}

/**
 * Fábrica de middleware que exige um nível de acesso específico.
 * Verifica se o role do usuário está na lista de roles permitidos.
 * 
 * Uso: requireRole('master', 'coordenador')
 * 
 * @param {...string} roles - Roles permitidos para acessar a rota
 * @returns {Function} Middleware do Express
 */
function requireRole(...roles) {
    return (req, res, next) => {
        // Primeiro verifica se está autenticado
        if (!req.session || !req.session.userId) {
            return res.status(401).json({ error: 'Não autorizado. Faça login.' });
        }

        // Verifica se o role do usuário está na lista permitida
        if (!roles.includes(req.session.role)) {
            return res.status(403).json({ error: 'Sem permissão para esta ação.' });
        }

        next();
    };
}

/**
 * Middleware que verifica status da licença.
 * Bloqueia funcionalidades administrativas se a licença expirou.
 * 
 * Permitido mesmo expirado:
 * - /api/licenca (para ver status e renovar)
 * - /api/auth (login/logout)
 * - /api/pacientes (cadastro e operação de fila)
 * - /api/salas [GET] (para listar salas no cadastro)
 */
function checkLicense(req, res, next) {
    const { getDb } = require('../database');
    const db = getDb();

    const licenca = db.prepare('SELECT data_expiracao FROM licenca LIMIT 1').get();

    if (!licenca) {
        // Se não tem licença, bloqueia tudo por segurança (ou libera, mas o seed deve criar)
        return res.status(403).json({ error: 'Erro de licença. Contate o suporte.' });
    }

    const hoje = new Date();
    const expiracao = new Date(licenca.data_expiracao);

    // Zera horas para comparar apenas datas
    hoje.setHours(0, 0, 0, 0);
    expiracao.setHours(0, 0, 0, 0);

    // Se a licença é válida (expiração >= hoje), permite tudo
    if (expiracao >= hoje) {
        return next();
    }

    // Se expirou, verifica exceções permitidas
    const path = req.baseUrl + req.path; // Caminho completo (ex: /api/pacientes/...)

    // 1. Rotas de Licença e Autenticação sempre permitidas
    if (path.startsWith('/api/licenca') || path.startsWith('/api/auth')) {
        return next();
    }

    // 2. Rotas de Pacientes (Cadastro e Controle) permitidas
    if (path.startsWith('/api/pacientes')) {
        return next();
    }

    // 3. Leitura de salas permitida (para preencher select de cadastro)
    if (path.startsWith('/api/salas') && req.method === 'GET') {
        return next();
    }

    // Bloqueia qualquer outra coisa (Configurações, Dashboard, Slides, Users, Escrita em Salas)
    return res.status(402).json({
        error: 'Licença Expirada. Funcionalidade bloqueada.',
        code: 'LICENSE_EXPIRED'
    });
}

module.exports = { requireAuth, requireRole, checkLicense };
