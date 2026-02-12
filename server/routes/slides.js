/**
 * ============================================
 *  ROTAS DE SLIDES — /api/slides
 * ============================================
 * 
 * Gerencia os slides exibidos no carrossel da TV.
 * Suporta upload de imagens/vídeos, links do YouTube,
 * reordenação, controle de volume, e ativação/desativação.
 */

const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { getDb } = require('../database');
const { requireAuth } = require('../middleware/auth');

// Diretório de uploads de slides (público)
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'public', 'uploads', 'slides');

// Cria o diretório de uploads se não existir
if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Configuração do Multer (middleware de upload de arquivos)
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => {
        // Nome único: timestamp + número aleatório + extensão original
        const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e6)}${path.extname(file.originalname)}`;
        cb(null, uniqueName);
    }
});

// Filtro de tipos de arquivo permitidos (imagens e vídeos)
const fileFilter = (req, file, cb) => {
    const allowedTypes = /\.(jpg|jpeg|png|gif|webp|bmp|mp4|webm|avi|mov|mkv)$/i;
    if (allowedTypes.test(path.extname(file.originalname))) {
        cb(null, true);
    } else {
        cb(new Error('Tipo de arquivo não suportado. Use imagens ou vídeos.'), false);
    }
};

// Instância do Multer (sem limite de tamanho para suportar vídeos grandes)
const upload = multer({ storage, fileFilter });

/**
 * GET /api/slides
 * Lista todos os slides ordenados pela posição (admin).
 */
router.get('/', (req, res) => {
    const db = getDb();
    const slides = db.prepare('SELECT * FROM slides ORDER BY ordem ASC').all();
    res.json(slides);
});

/**
 * POST /api/slides/upload
 * Faz upload de um arquivo (imagem ou vídeo) como novo slide.
 * Detecta automaticamente se é imagem ou vídeo pela extensão.
 */
router.post('/upload', requireAuth, upload.single('arquivo'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
    }

    const db = getDb();

    // Calcula a próxima posição na ordem
    const maxOrdem = db.prepare('SELECT MAX(ordem) as max FROM slides').get();
    const ordem = (maxOrdem.max || 0) + 1;

    // Detecta o tipo do arquivo pela extensão
    const isVideo = /\.(mp4|webm|avi|mov|mkv)$/i.test(req.file.originalname);
    const tipo = isVideo ? 'video' : 'image';

    // Insere o slide no banco
    const result = db.prepare(`
    INSERT INTO slides (nome_original, caminho, tipo, ordem)
    VALUES (?, ?, ?, ?)
  `).run(req.file.originalname, `/uploads/slides/${req.file.filename}`, tipo, ordem);

    const slide = db.prepare('SELECT * FROM slides WHERE id = ?').get(result.lastInsertRowid);

    // Notifica a TV para recarregar os slides
    const io = req.app.get('io');
    if (io) io.emit('atualizar-slides');

    res.json({ success: true, slide });
});

/**
 * POST /api/slides/youtube
 * Adiciona um link do YouTube como slide (vídeo, live ou playlist).
 * Body: { url: "https://youtube.com/watch?v=...", titulo: "Meu Vídeo" }
 */
router.post('/youtube', requireAuth, (req, res) => {
    const { url, titulo } = req.body;

    if (!url) {
        return res.status(400).json({ error: 'URL do YouTube é obrigatória.' });
    }

    // Extrai o ID do YouTube da URL (suporta vários formatos)
    const youtubeId = extractYoutubeId(url);
    if (!youtubeId) {
        return res.status(400).json({ error: 'URL do YouTube inválida. Use links de vídeos, lives ou playlists.' });
    }

    const db = getDb();
    const maxOrdem = db.prepare('SELECT MAX(ordem) as max FROM slides').get();
    const ordem = (maxOrdem.max || 0) + 1;

    const result = db.prepare(`
    INSERT INTO slides (nome_original, tipo, url_youtube, ordem)
    VALUES (?, 'youtube', ?, ?)
  `).run(titulo || `YouTube: ${youtubeId.id}`, url.trim(), ordem);

    const slide = db.prepare('SELECT * FROM slides WHERE id = ?').get(result.lastInsertRowid);

    const io = req.app.get('io');
    if (io) io.emit('atualizar-slides');

    res.json({ success: true, slide });
});

/**
 * PUT /api/slides/reorder
 * Reordena os slides (drag & drop no admin).
 * Body: { ordem: [{ id: 1, ordem: 0 }, { id: 3, ordem: 1 }, ...] }
 */
router.put('/reorder', requireAuth, (req, res) => {
    const { ordem } = req.body; // Array de { id, ordem }

    if (!Array.isArray(ordem)) {
        return res.status(400).json({ error: 'Array de ordem é obrigatório.' });
    }

    const db = getDb();
    const update = db.prepare('UPDATE slides SET ordem = ? WHERE id = ?');

    // Atualiza todas as posições em uma transação (atômica)
    const transaction = db.transaction((items) => {
        items.forEach(item => {
            update.run(item.ordem, item.id);
        });
    });

    transaction(ordem);

    const io = req.app.get('io');
    if (io) io.emit('atualizar-slides');

    res.json({ success: true });
});

/**
 * PUT /api/slides/:id
 * Atualiza propriedades de um slide: ativo, mudo, volume.
 * O volume e o mudo são sincronizados automaticamente:
 *   - Volume 0 → mudo = true
 *   - Mutar → volume = 0
 *   - Desmutar → volume = 100
 */
router.put('/:id', requireAuth, (req, res) => {
    const { ativo, mudo, volume } = req.body;
    const db = getDb();
    const updates = [];
    const params = [];

    // Atualiza o campo 'ativo' (liga/desliga exibição na TV)
    if (ativo !== undefined) {
        updates.push('ativo = ?');
        params.push(ativo ? 1 : 0);
    }

    // Atualiza o volume (0 a 100) e sincroniza com o campo 'mudo'
    if (volume !== undefined) {
        const vol = Math.max(0, Math.min(100, parseInt(volume) || 0));
        updates.push('volume = ?');
        params.push(vol);
        // Sincroniza: volume 0 = mudo
        updates.push('mudo = ?');
        params.push(vol === 0 ? 1 : 0);
    } else if (mudo !== undefined) {
        // Toggle mudo: ajusta o volume automaticamente
        updates.push('mudo = ?');
        params.push(mudo ? 1 : 0);
        updates.push('volume = ?');
        params.push(mudo ? 0 : 100);
    }

    if (updates.length === 0) {
        return res.status(400).json({ error: 'Nenhum campo para atualizar.' });
    }

    params.push(req.params.id);
    db.prepare(`UPDATE slides SET ${updates.join(', ')} WHERE id = ?`).run(...params);

    const io = req.app.get('io');
    if (io) io.emit('atualizar-slides');

    res.json({ success: true });
});

/**
 * DELETE /api/slides/:id
 * Exclui um slide. Se for um arquivo enviado, remove do disco também.
 */
router.delete('/:id', requireAuth, (req, res) => {
    const db = getDb();
    const slide = db.prepare('SELECT * FROM slides WHERE id = ?').get(req.params.id);

    if (!slide) {
        return res.status(404).json({ error: 'Slide não encontrado.' });
    }

    // Se é um arquivo local (não YouTube), remove do disco
    if (slide.caminho) {
        const filePath = path.join(__dirname, '..', '..', 'public', slide.caminho);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
    }

    // Remove do banco de dados
    db.prepare('DELETE FROM slides WHERE id = ?').run(req.params.id);

    const io = req.app.get('io');
    if (io) io.emit('atualizar-slides');

    res.json({ success: true });
});

/**
 * Extrai o ID do YouTube de diversos formatos de URL.
 * Suporta: vídeos, playlists, lives, embeds e shorts.
 * @param {string} url - URL do YouTube
 * @returns {{ id: string, type: string } | null}
 */
function extractYoutubeId(url) {
    if (!url) return null;

    // Regex consolidada para suportar:
    // - youtube.com/watch?v=ID
    // - youtu.be/ID
    // - youtube.com/embed/ID
    // - youtube.com/v/ID
    // - youtube.com/live/ID
    // - youtube.com/shorts/ID
    // - youtube.com/playlist?list=ID

    // 1. Tenta extrair ID de vídeo (11 caracteres)
    const videoMatch = url.match(/(?:\/|%3D|v=|vi=)([0-9A-Za-z_-]{11})(?:[%#?&]|$)/);
    if (videoMatch) {
        return { id: videoMatch[1], type: 'video' };
    }

    // 2. Tenta extrair ID de playlist
    const playlistMatch = url.match(/[?&]list=([^#&?]+)/);
    if (playlistMatch) {
        return { id: playlistMatch[1], type: 'playlist' };
    }

    return null;
}

module.exports = router;
