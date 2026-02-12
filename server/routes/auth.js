/**
 * ============================================
 *  ROTAS DE AUTENTICAÇÃO — /api/auth
 * ============================================
 * 
 * Endpoints para login, logout e verificação de sessão.
 * Usa hash SHA-256 para comparação de senhas.
 */

const router = require('express').Router();
const crypto = require('crypto');
const { getDb } = require('../database');

// Função utilitária: gera hash SHA-256 de uma senha
const hashPassword = (pwd) => crypto.createHash('sha256').update(pwd).digest('hex');

/**
 * POST /api/auth/login
 * Autentica o usuário com username e senha.
 * Se válido, cria uma sessão e retorna sucesso.
 */
router.post('/login', (req, res) => {
    console.log('DEBUG: Login attempt body:', JSON.stringify(req.body));
    let { username, senha, password } = req.body;

    // Alias: password -> senha
    if (!senha && password) {
        senha = password;
    }

    // Validação: campos obrigatórios
    if (!username || !senha) {
        return res.status(400).json({ error: 'Usuário e senha são obrigatórios.' });
    }

    const db = getDb();

    // Busca o usuário com username e senha (hash) correspondentes
    const user = db.prepare('SELECT * FROM usuarios WHERE username = ? AND senha = ?')
        .get(username.trim(), hashPassword(senha));

    if (!user) {
        return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
    }

    // Cria a sessão do usuário (com o nível de acesso)
    req.session.userId = user.id;
    req.session.username = user.username;
    req.session.role = user.role || 'recepcao';  // Nível de acesso

    res.json({ success: true, username: user.username, role: user.role });
});

/**
 * POST /api/auth/logout
 * Destroi a sessão do usuário (faz logout).
 */
router.post('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({ error: 'Erro ao fazer logout.' });
        }
        res.json({ success: true });
    });
});

/**
 * GET /api/auth/check
 * Verifica se o usuário está autenticado.
 * Usado pelo frontend para conferir o estado da sessão.
 */
router.get('/check', (req, res) => {
    if (req.session && req.session.userId) {
        return res.json({ authenticated: true, username: req.session.username, role: req.session.role });
    }
    res.json({ authenticated: false });
});

module.exports = router;
