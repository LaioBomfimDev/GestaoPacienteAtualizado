/**
 * ============================================
 *  BANCO DE DADOS — FluxoPaciente
 * ============================================
 * 
 * Gerencia a conexão com o SQLite (via better-sqlite3),
 * criação de tabelas, migração de colunas, dados iniciais (seed),
 * geração de senhas, reset diário e limpeza de dados antigos.
 */

const Database = require('better-sqlite3');
const path = require('path');
const crypto = require('crypto');

// Caminho do arquivo do banco de dados SQLite
const DB_PATH = path.join(__dirname, '..', 'fluxo_paciente.db');

let db; // Instância única do banco (singleton)

/**
 * Retorna a instância do banco de dados.
 * Na primeira chamada, abre a conexão, cria tabelas e insere dados iniciais.
 */
function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');    // Modo WAL para melhor performance com leituras simultâneas
    db.pragma('foreign_keys = ON');      // Habilita chaves estrangeiras
    initTables();
    seedData();
  }
  return db;
}

/**
 * Cria todas as tabelas do sistema (caso não existam).
 * Também executa migrações para adicionar colunas novas.
 */
function initTables() {
  db.exec(`
    -- Tabela de usuários do sistema (operadores/administradores)
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username VARCHAR(50) UNIQUE NOT NULL,       -- Nome de login
      senha VARCHAR(255) NOT NULL,                -- Senha (hash SHA-256)
      role VARCHAR(20) DEFAULT 'recepcao',        -- Nível: master | coordenador | recepcao
      criado_em DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Tabela de salas/consultórios
    CREATE TABLE IF NOT EXISTS salas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome VARCHAR(100) NOT NULL,      -- Ex: "Consultório 1"
      descricao TEXT,                  -- Ex: "Dr. João - Clínico Geral"
      ativa BOOLEAN DEFAULT 1,         -- 1 = ativa, 0 = desativada
      criado_em DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Tabela de pacientes (registros diários de atendimento)
    CREATE TABLE IF NOT EXISTS pacientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      senha VARCHAR(10) NOT NULL,               -- Senha/ficha do paciente (ex: A001)
      nome VARCHAR(255) NOT NULL,               -- Nome completo do paciente
      sala_id INTEGER,                          -- Sala/consultório vinculado
      status VARCHAR(20) DEFAULT 'aguardando',  -- aguardando | chamado | atendido | arquivado
      data_cadastro DATETIME DEFAULT CURRENT_TIMESTAMP,  -- Hora de chegada
      data_chamada DATETIME,                    -- Hora que foi chamado no painel
      data_atendido DATETIME,                   -- Hora que foi marcado como atendido
      FOREIGN KEY (sala_id) REFERENCES salas(id)
    );

    -- Tabela de slides para a TV da recepção
    CREATE TABLE IF NOT EXISTS slides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome_original VARCHAR(255),       -- Nome original do arquivo enviado
      caminho VARCHAR(500),             -- Caminho do arquivo no servidor
      tipo VARCHAR(20) NOT NULL DEFAULT 'image', -- image | video | youtube
      url_youtube VARCHAR(500),         -- URL do YouTube (quando tipo = youtube)
      ordem INTEGER DEFAULT 0,          -- Ordem de exibição no carrossel
      ativo BOOLEAN DEFAULT 1,          -- 1 = visível na TV, 0 = oculto
      criado_em DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Tabela de configurações gerais do sistema (chave-valor)
    CREATE TABLE IF NOT EXISTS configuracoes (
      chave VARCHAR(100) PRIMARY KEY,   -- Ex: 'nome_clinica', 'mensagem_tv'
      valor TEXT NOT NULL               -- Valor da configuração
    );

    -- Tabela de licença de uso do software
    CREATE TABLE IF NOT EXISTS licenca (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      data_expiracao DATE NOT NULL,
      data_criacao DATETIME DEFAULT CURRENT_TIMESTAMP,
      ultimo_aviso DATETIME
    );

    -- Índices para otimizar consultas frequentes
    CREATE INDEX IF NOT EXISTS idx_pacientes_data ON pacientes(data_cadastro);
    CREATE INDEX IF NOT EXISTS idx_pacientes_status ON pacientes(status);
    CREATE INDEX IF NOT EXISTS idx_pacientes_sala ON pacientes(sala_id);
    CREATE INDEX IF NOT EXISTS idx_slides_ordem ON slides(ordem);
  `);

  // Migração: adiciona coluna 'mudo' se não existir (compatibilidade legada)
  try {
    db.exec(`ALTER TABLE slides ADD COLUMN mudo BOOLEAN DEFAULT 0`);
  } catch (e) {
    // Coluna já existe — ignora o erro
  }

  // Migração: adiciona coluna 'volume' (0-100) para controle individual de volume
  try {
    db.exec(`ALTER TABLE slides ADD COLUMN volume INTEGER DEFAULT 100`);
  } catch (e) {
    // Coluna já existe — ignora o erro
  }

  // Migração: adiciona coluna 'role' na tabela de usuários
  try {
    db.exec(`ALTER TABLE usuarios ADD COLUMN role VARCHAR(20) DEFAULT 'recepcao'`);
  } catch (e) {
    // Coluna já existe — ignora o erro
  }
}

/**
 * Insere dados iniciais no banco (apenas se estiver vazio).
 * Cria 5 usuários com 3 níveis de acesso e configurações básicas.
 */
function seedData() {
  // Cria usuários padrão se não existirem
  const userCount = db.prepare('SELECT COUNT(*) as count FROM usuarios').get();
  if (userCount.count === 0) {
    const insert = db.prepare('INSERT INTO usuarios (username, senha, role) VALUES (?, ?, ?)');
    const hashPassword = (pwd) => crypto.createHash('sha256').update(pwd).digest('hex');

    // Master: acesso total
    insert.run('admMaster', hashPassword('L@iolindo10*'), 'master');
    // Coordenadores: acesso admin (sem editar nome clínica / mensagem tv)
    insert.run('admCoord01', hashPassword('sesauadm@estagio1'), 'coordenador');
    insert.run('admCoord02', hashPassword('sesauadm@estagio2'), 'coordenador');
    // Recepção: apenas cadastro e fila
    insert.run('usoRecep01', hashPassword('sesau@estagio1'), 'recepcao');
    insert.run('usoRecep02', hashPassword('sesau@estagio2'), 'recepcao');
    console.log('✅ 5 usuários criados (admMaster, admCoord01, admCoord02, usoRecep01, usoRecep02)');
  }

  // Cria licença padrão se não existir
  const licencaCount = db.prepare('SELECT COUNT(*) as count FROM licenca').get();
  if (licencaCount.count === 0) {
    const hoje = new Date();
    // Adiciona 6 meses
    hoje.setMonth(hoje.getMonth() + 6);
    const dataExpiracao = hoje.toISOString().split('T')[0]; // YYYY-MM-DD

    db.prepare('INSERT INTO licenca (data_expiracao) VALUES (?)').run(dataExpiracao);
    console.log(`✅ Licença inicial criada. Expira em: ${dataExpiracao}`);
  }

  // Cria configurações padrão se não existirem
  const configCount = db.prepare('SELECT COUNT(*) as count FROM configuracoes').get();
  if (configCount.count === 0) {
    const insertConfig = db.prepare('INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES (?, ?)');
    insertConfig.run('slide_tempo', '5000');                         // Tempo de cada slide em ms
    insertConfig.run('prefixo_senha', 'A');                          // Prefixo das senhas (A001, A002...)
    insertConfig.run('proximo_numero', '1');                          // Próximo número sequencial
    insertConfig.run('nome_clinica', 'Clínica FluxoPaciente');       // Nome exibido na TV
    insertConfig.run('mensagem_tv', 'Aguarde ser chamado');          // Mensagem do rodapé da TV
    console.log('✅ Configurações padrão criadas');
  }
}

/**
 * Gera a próxima senha/ficha sequencial.
 * Formato: [prefixo][número com 3 dígitos] — ex: A001, A002, A003...
 * @returns {string} Senha gerada
 */
function getNextSenha() {
  const prefixo = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'prefixo_senha'").get();
  const numero = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'proximo_numero'").get();

  const nextNum = parseInt(numero.valor);
  const senha = `${prefixo.valor}${String(nextNum).padStart(3, '0')}`;

  // Incrementa o contador para a próxima senha
  db.prepare("UPDATE configuracoes SET valor = ? WHERE chave = 'proximo_numero'").run(String(nextNum + 1));

  return senha;
}

/**
 * Reset diário das senhas (executado pela cron à meia-noite).
 * Arquiva pacientes pendentes de dias anteriores e reinicia a numeração.
 */
function resetSenhasDiarias() {
  const today = new Date().toISOString().split('T')[0];

  // Arquiva pacientes que ficaram "aguardando" ou "chamado" de dias anteriores
  db.prepare(`
    UPDATE pacientes SET status = 'arquivado'
    WHERE status IN ('aguardando', 'chamado')
    AND date(data_cadastro) < date('now')
  `).run();

  // Reinicia o contador de senhas para 1
  db.prepare("UPDATE configuracoes SET valor = '1' WHERE chave = 'proximo_numero'").run();

  console.log(`🔄 Reset diário executado em ${today}`);
}

/**
 * Remove registros de pacientes mais antigos que X meses.
 * Executada mensalmente para manter o banco de dados limpo.
 * @param {number} meses - Número de meses de retenção
 */
function limparDadosAntigos(meses) {
  const result = db.prepare(`
    DELETE FROM pacientes
    WHERE data_cadastro < datetime('now', '-' || ? || ' months')
  `).run(meses);

  console.log(`🗑️ ${result.changes} registros antigos removidos (>${meses} meses)`);
}

// Exporta as funções para uso em outros módulos
module.exports = {
  getDb,
  getNextSenha,
  resetSenhasDiarias,
  limparDadosAntigos
};
