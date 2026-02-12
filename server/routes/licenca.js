const express = require('express');
const router = express.Router();
const { getDb } = require('../database');
const { requireRole } = require('../middleware/auth');

/**
 * GET /api/licenca/status
 * Retorna o status da licença, dias restantes e se deve exibir aviso.
 */
router.get('/status', (req, res) => {
    const db = getDb();
    const licenca = db.prepare('SELECT * FROM licenca LIMIT 1').get();

    if (!licenca) {
        return res.status(500).json({ error: 'Licença não encontrada' });
    }

    const hoje = new Date();
    const expiracao = new Date(licenca.data_expiracao);

    // Calcula dias restantes
    const diffTime = expiracao - hoje;
    const diasRestantes = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    const expirado = diasRestantes <= 0;

    // Lógica de aviso semanal
    let mostrarAviso = false;
    if (!expirado) {
        const urltimoAviso = licenca.ultimo_aviso ? new Date(licenca.ultimo_aviso) : null;
        if (!urltimoAviso) {
            mostrarAviso = true;
        } else {
            const diffAviso = hoje - urltimoAviso;
            const diasDesdeAviso = Math.floor(diffAviso / (1000 * 60 * 60 * 24));
            if (diasDesdeAviso >= 7) {
                mostrarAviso = true;
            }
        }
    }

    // Identificar user role para lógica de aviso (Master não vê aviso?)
    // O aviso é filtrado no frontend ou aqui? O requisito diz "o usuario admMaster sou eu entao nao precisa aparecer essa mensagem pra mim"
    // Podemos retornar flag mostrarAviso, e o frontend decide baseado no role também.
    // Mas aqui é melhor já mandar pronto se possível, mas o frontend tem acesso ao user.

    res.json({
        ativo: !expirado,
        diasRestantes,
        dataExpiracao: licenca.data_expiracao,
        mostrarAviso,
        ultimoAviso: licenca.ultimo_aviso
    });
});

/**
 * POST /api/licenca/aviso-visto
 * Atualiza a data do último aviso para hoje.
 */
router.post('/aviso-visto', (req, res) => {
    const db = getDb();
    const hoje = new Date().toISOString();

    db.prepare('UPDATE licenca SET ultimo_aviso = ?').run(hoje);
    res.json({ success: true });
});

/**
 * POST /api/licenca/add-time
 * Adiciona meses à licença. (Requer Master)
 * Body: { meses: number }
 */
router.post('/add-time', requireRole('master'), (req, res) => {
    const { meses } = req.body;
    const mesesInt = parseInt(meses);

    if (isNaN(mesesInt) || mesesInt <= 0) {
        return res.status(400).json({ error: 'Quantidade de meses inválida' });
    }

    const db = getDb();
    const licenca = db.prepare('SELECT * FROM licenca LIMIT 1').get();

    let novaData = new Date(licenca.data_expiracao);
    novaData.setMonth(novaData.getMonth() + mesesInt);

    const novaDataStr = novaData.toISOString().split('T')[0];

    db.prepare('UPDATE licenca SET data_expiracao = ?').run(novaDataStr);

    res.json({ success: true, novaData: novaDataStr });
});

/**
 * POST /api/licenca/remove-time
 * Remove meses da licença. (Requer Master)
 * Body: { meses: number }
 */
router.post('/remove-time', requireRole('master'), (req, res) => {
    const { meses } = req.body;
    const mesesInt = parseInt(meses);

    if (isNaN(mesesInt) || mesesInt <= 0) {
        return res.status(400).json({ error: 'Quantidade de meses inválida' });
    }

    const db = getDb();
    const licenca = db.prepare('SELECT * FROM licenca LIMIT 1').get();

    let novaData = new Date(licenca.data_expiracao);
    novaData.setMonth(novaData.getMonth() - mesesInt);

    const novaDataStr = novaData.toISOString().split('T')[0];

    db.prepare('UPDATE licenca SET data_expiracao = ?').run(novaDataStr);

    res.json({ success: true, novaData: novaDataStr });
});

/**
 * POST /api/licenca/update-date
 * Define uma data específica de expiração. (Requer Master)
 * Body: { data_expiracao: string (YYYY-MM-DD) }
 */
router.post('/update-date', requireRole('master'), (req, res) => {
    const { data_expiracao } = req.body;

    if (!data_expiracao) {
        return res.status(400).json({ error: 'Data inválida' });
    }

    // Valida formato YYYY-MM-DD
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data_expiracao)) {
        return res.status(400).json({ error: 'Formato inválido. Use AAAA-MM-DD' });
    }

    const db = getDb();
    db.prepare('UPDATE licenca SET data_expiracao = ?').run(data_expiracao);

    res.json({ success: true, novaData: data_expiracao });
});

module.exports = router;
