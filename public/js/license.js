
const API_LICENCA = '/api/licenca';

/**
 * Carrega status da licença para exibir no painel de gerenciamento.
 */
async function loadLicencaStatus() {
    try {
        const response = await fetch(`${API_LICENCA}/status`);
        const data = await response.json();

        if (data.error) {
            console.error('Erro ao carregar licença:', data.error);
            return;
        }

        const dataExp = new Date(data.dataExpiracao).toLocaleDateString();
        document.getElementById('licencaData').textContent = dataExp;
        document.getElementById('licencaDias').textContent = data.diasRestantes;

        // Estilização baseada nos dias restantes
        const elDias = document.getElementById('licencaDias');
        if (data.diasRestantes <= 0) {
            elDias.style.color = 'red';
            elDias.textContent += ' (Expirado)';
        } else if (data.diasRestantes < 30) {
            elDias.style.color = 'orange';
        } else {
            elDias.style.color = 'green';
        }

    } catch (error) {
        console.error('Erro de conexão:', error);
    }
}

async function addTime() {
    const meses = document.getElementById('mesesLicenca').value;
    if (!meses || meses <= 0) return alert('Selecione uma quantidade válida.');

    try {
        const response = await fetch(`${API_LICENCA}/add-time`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ meses })
        });

        const res = await response.json();
        if (res.error) return alert(res.error);

        alert('Tempo adicionado com sucesso!');
        loadLicencaStatus();
    } catch (error) {
        alert('Erro ao processar solicitação.');
    }
}

async function removeTime() {
    const meses = document.getElementById('mesesLicenca').value;
    if (!meses || meses <= 0) return alert('Selecione uma quantidade válida.');

    if (!confirm(`Tem certeza que deseja REMOVER ${meses} meses da licença?`)) return;

    try {
        const response = await fetch(`${API_LICENCA}/remove-time`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ meses })
        });

        const res = await response.json();
        if (res.error) return alert(res.error);

        alert('Tempo removido com sucesso.');
        loadLicencaStatus();
    } catch (error) {
        alert('Erro ao processar solicitação.');
    }
}


// Carregar status se estiver na aba de licença (ou pode ser chamado pelo admin.js)
document.addEventListener('DOMContentLoaded', () => {
    // Se o usuário for master, a aba existe. Carregamos o status.
    if (document.getElementById('navLicenca')) {
        loadLicencaStatus();
    }
});

async function updateDate() {
    const novaData = document.getElementById('novaDataLicenca').value;
    if (!novaData) return alert('Selecione uma data.');

    // Confirmação
    if (!confirm(`Tem certeza que deseja alterar a expiração para ${novaData.split('-').reverse().join('/')}?`)) return;

    try {
        const response = await fetch(`${API_LICENCA}/update-date`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data_expiracao: novaData })
        });

        const res = await response.json();
        if (res.error) return alert(res.error);

        alert('Data de expiração atualizada!');
        loadLicencaStatus();
    } catch (error) {
        alert('Erro ao processar solicitação.');
    }
}
