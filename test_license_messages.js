/**
 * Script de Teste de Mensagens de Licença
 * 
 * Uso: node test_license_messages.js <dias_restantes>
 * 
 * Exemplo:
 * node test_license_messages.js 15  -> Seta expiração para daqui 15 dias (Aviso Piloto)
 * node test_license_messages.js 7   -> Seta expiração para daqui 7 dias (Aviso Urgente)
 * node test_license_messages.js 0   -> Seta expiração para hoje (Expirado amanhã)
 * node test_license_messages.js -1  -> Seta expiração para ontem (Expirado)
 */

const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = path.join(__dirname, 'fluxo_paciente.db');
const db = new Database(DB_PATH);

const args = process.argv.slice(2);

if (args.length === 0) {
    console.log('❌ Uso: node test_license_messages.js <dias_restantes>');
    process.exit(1);
}

const diasRestantes = parseInt(args[0]);

if (isNaN(diasRestantes)) {
    console.log('❌ O número de dias deve ser um inteiro.');
    process.exit(1);
}

// Calcula nova data
const hoje = new Date();
const novaData = new Date();
novaData.setDate(hoje.getDate() + diasRestantes);

const novaDataStr = novaData.toISOString().split('T')[0];

try {
    // Atualiza a licença (cria se não existir, embora o sistema deva ter criado)
    const info = db.prepare('UPDATE licenca SET data_expiracao = ?').run(novaDataStr);

    // Reseta o "ultimo_aviso" para garantir que o popup apareça novamente
    db.prepare('UPDATE licenca SET ultimo_aviso = NULL').run();

    if (info.changes === 0) {
        console.log('⚠️ Tabela licenca vazia? Tentando inserir...');
        db.prepare('INSERT INTO licenca (data_expiracao) VALUES (?)').run(novaDataStr);
    }

    console.log(`✅ Sucesso!`);
    console.log(`📅 Data de expiração definida para: ${novaDataStr} (${diasRestantes} dias a partir de hoje)`);
    console.log(`🔄 Resetado 'ultimo_aviso' para forçar o popup.`);

    console.log('\n--- O QUE ESPERAR NO FRONTEND ---');
    if (diasRestantes <= 0) {
        console.log('🛑 DEVE APARECER: Modal VERMELHO de "LICENÇA EXPIRADA".');
    } else if (diasRestantes <= 7) {
        console.log('⚠️ DEVE APARECER: Modal LARANJA de "AÇÃO NECESSÁRIA (Urgente)".');
    } else if (diasRestantes <= 15) {
        console.log('ℹ️ DEVE APARECER: Modal AZUL de "Fim do Período Piloto".');
    } else {
        console.log('✅ NENHUM aviso específico deve aparecer (apenas o padrão se configurado).');
    }

} catch (err) {
    console.error('Erro ao atualizar banco:', err);
}
