# Revisão de Design: FluxoPaciente — Sistema Completo

**Data da Revisão**: 11 de Fevereiro de 2026  
**Rotas Revisadas**: `/login`, `/admin`, `/tv`  
**Áreas de Foco**: Design Visual, UX/Usabilidade, Responsivo/Mobile, Acessibilidade, Micro-interações, Consistência, Performance

## Resumo

O FluxoPaciente é uma aplicação bem estruturada com boa separação de responsabilidades e uso inteligente de CSS variables. No entanto, foram encontrados **27 problemas** que afetam significativamente a experiência do usuário, especialmente em **acessibilidade** (contraste de cores e labels ausentes), **consistência** (variáveis CSS indefinidas causando sidebar ilegível) e **UX** (elementos HTML depreciados e ausência de feedback visual). A base é sólida — a maioria dos problemas requer ajustes pontuais, não reestruturação.

## Problemas Encontrados

| # | Problema | Criticidade | Categoria | Localização |
|---|---------|-------------|-----------|-------------|
| 1 | Sidebar com texto quase invisível: `--text-light` (#CBD5E1) sobre `--sidebar-bg` (#FFFFFF) resulta em contraste de **1.48:1** (precisa 4.5:1). Todos os itens de navegação, seções e texto de usuário são afetados. | 🔴 Crítico | Acessibilidade | `public/css/common.css:29` (--sidebar-bg), `public/css/admin.css:54-65` (.nav-item color) |
| 2 | Variáveis CSS indefinidas: `--text-white`, `--sidebar-hover`, `--sidebar-active`, `--input-bg`, `--bg-gradient`, `--danger-border` são usadas no código mas **nunca declaradas** no `:root`. Isso causa fallbacks inconsistentes. | 🔴 Crítico | Consistência | `public/css/common.css:1-65` (`:root`), `public/css/admin.css:14,77,83` |
| 3 | Campos de data sem label acessível: `#relDataInicio` e `#relDataFim` não possuem `<label>`, `aria-label` ou `title`. Leitores de tela não conseguem identificar esses campos. | 🔴 Crítico | Acessibilidade | `views/admin.html:270-275` |
| 4 | Selects sem label acessível: `#relSala` e `#relStatus` na seção Relatórios não possuem label associado. Violação WCAG 2.0 4.1.2. | 🔴 Crítico | Acessibilidade | `views/admin.html:255-265` |
| 5 | Selects da Fila sem label: `#filaSalaFilter` e `#filaStatusFilter` também não possuem label/aria-label. | 🔴 Crítico | Acessibilidade | `views/admin.html:109-119` |
| 6 | Uso de `<marquee>` na TV: Elemento HTML **depreciado** e removido do padrão. Pode não funcionar em navegadores futuros. Substituir por animação CSS. | 🟠 Alta | UX/Usabilidade | `views/tv.html:58-59` |
| 7 | Contraste insuficiente nos cabeçalhos de tabela: `--text-muted` (#94A3B8) sobre `--bg-body` (#F8FAFC) resulta em **2.45:1** (precisa 4.5:1 para texto 12px bold). | 🟠 Alta | Acessibilidade | `public/css/common.css:228-229` (table th color) |
| 8 | Contraste insuficiente no badge "chamado": #059669 sobre #D1FAE5 resulta em **3.32:1** (precisa 4.5:1 para texto 12px). | 🟠 Alta | Acessibilidade | `public/css/common.css:258-260` (.badge-chamado) |
| 9 | Contraste insuficiente no botão "Exportar Excel": Texto branco sobre #10B981 (success) resulta em **2.53:1**. | 🟠 Alta | Acessibilidade | `public/css/common.css:130-131` (.btn-success) |
| 10 | Tabela de relatórios sem paginação: Com muitos registros, a tabela cresce indefinidamente causando scroll longo e má performance de DOM. | 🟠 Alta | UX/Usabilidade | `public/js/admin.js:777-823` (loadRelatorio) |
| 11 | Tabela de relatórios truncada no mobile: As colunas Status, Cadastro, Chamada e Ações ficam fora da viewport em telas ≤375px, sem indicação visual de scroll horizontal. | 🟠 Alta | Responsivo/Mobile | `views/admin.html:284-301`, `public/css/common.css:211-214` |
| 12 | Sem indicadores de foco visíveis na sidebar: Botões `.nav-item` não possuem `:focus-visible` style, impossibilitando navegação por teclado. | 🟠 Alta | Acessibilidade | `public/css/admin.css:59-99` |
| 13 | Sem feedback visual de loading: Nenhum skeleton, spinner ou indicador de carregamento ao buscar dados da API. O usuário vê apenas "Carregando..." em texto. | 🟡 Médio | Micro-interações | `public/js/admin.js:290-334` (loadFila), `views/admin.html:123` |
| 14 | Uso de `confirm()` nativo do browser: Ações destrutivas (resetar senhas, excluir) usam `confirm()` ao invés de modal customizado, quebrando a consistência visual. | 🟡 Médio | UX/Usabilidade | `public/js/admin.js:411,214,399,648` |
| 15 | Font-family inconsistente entre páginas: TV usa `'Segoe UI', 'Roboto', sans-serif` enquanto Admin/Login usam `'Inter'`. Inconsistência visual. | 🟡 Médio | Consistência | `public/css/tv.css:12` vs `public/css/common.css:64` |
| 16 | Duplicação de regra `.stat-card`: Definida em `common.css:459` E `admin.css:213` com valores diferentes (border, padding, border-radius conflitantes). | 🟡 Médio | Consistência | `public/css/common.css:459-515`, `public/css/admin.css:213-247` |
| 17 | Emojis como ícones: Uso extensivo de emojis (🏥📋📢📊🚪🖼️📈) no lugar de ícones SVG. Emojis renderizam diferente em cada OS/browser, causando inconsistência visual. | 🟡 Médio | Design Visual | `views/admin.html:21-49`, `views/tv.html:15` |
| 18 | `loadRelatorio()` chamado duas vezes na inicialização: Linhas 18 e 19 do admin.js chamam a mesma função, fazendo 2 requests desnecessários ao servidor. | 🟡 Médio | Performance | `public/js/admin.js:18-19` |
| 19 | Filtros do relatório não se adaptam bem ao mobile: Labels "De:" e "Até:" ficam apertados e os botões de período ("Hoje", "Semana", "Mês") se sobrepõem. | 🟡 Médio | Responsivo/Mobile | `views/admin.html:267-282` |
| 20 | `printArea` fora de landmark: O conteúdo de impressão não está contido em nenhuma landmark ARIA, gerando aviso de acessibilidade. | 🟡 Médio | Acessibilidade | `views/admin.html:342-351` |
| 21 | Fila sem indicador de tempo de espera: Os cards da fila não mostram há quanto tempo o paciente está esperando, informação útil para priorização. | ⚪ Baixo | UX/Usabilidade | `public/js/admin.js:310-329` (renderização do card) |
| 22 | Badge "0" sempre visível: O badge de "Fila de Espera" mostra "0" mesmo quando não há pacientes aguardando. Deveria ficar oculto quando vazio. | ⚪ Baixo | UX/Usabilidade | `public/js/admin.js:336-343` (loadFilaBadge) |
| 23 | Toast notifications sem botão de fechar: As notificações desaparecem após 3s mas não podem ser fechadas manualmente pelo usuário. | ⚪ Baixo | Micro-interações | `public/js/admin.js:867-874` (toast function) |
| 24 | Favicon ausente: Console mostra erro 404 para `/favicon.ico`. Falta o ícone do site. | ⚪ Baixo | Design Visual | Raiz do projeto, `public/` |
| 25 | Todas as seções carregam dados no DOMContentLoaded: `loadDashboard()`, `loadSlides()`, `loadRelatorio()` etc. são chamados mesmo quando as seções estão ocultas. Deveria carregar sob demanda. | ⚪ Baixo | Performance | `public/js/admin.js:10-22` |
| 26 | Sidebar mobile sem overlay de fundo: Ao abrir a sidebar no mobile, não há overlay escuro atrás, permitindo cliques acidentais no conteúdo. | ⚪ Baixo | Responsivo/Mobile | `public/css/admin.css:573-602` |
| 27 | Chamada na TV sem atributos ARIA live: O painel de chamada atual não usa `role="status"` ou `aria-live="polite"`, importante para acessibilidade da TV em ambientes públicos. | ⚪ Baixo | Acessibilidade | `views/tv.html:38-43` |

## Legenda de Criticidade
- 🔴 **Crítico**: Quebra funcionalidade ou viola padrões de acessibilidade WCAG AA
- 🟠 **Alta**: Impacta significativamente a experiência do usuário ou qualidade do design
- 🟡 **Médio**: Problema notável que deve ser endereçado
- ⚪ **Baixo**: Melhoria desejável

## Próximos Passos

### Prioridade Imediata (Críticos)
1. **Corrigir sidebar**: Definir as variáveis CSS faltantes (`--sidebar-bg: #1E293B`, `--text-white: #FFFFFF`, `--sidebar-hover: rgba(255,255,255,0.08)`, `--sidebar-active: rgba(255,255,255,0.12)`, `--input-bg: #F8FAFC`)
2. **Adicionar labels acessíveis**: `aria-label` nos campos de data e selects da seção Relatórios e Fila

### Prioridade Alta
3. **Corrigir contrastes**: Ajustar cores do badge "chamado" (#047857 em vez de #059669), cabeçalhos de tabela (#64748B em vez de #94A3B8), e botão success (#047857 em vez de #10B981)
4. **Substituir `<marquee>`** por `@keyframes` CSS scroll animation
5. **Adicionar paginação** na tabela de relatórios

### Prioridade Média
6. **Unificar font-family**: Usar Inter em todas as páginas (incluindo TV)
7. **Remover duplicação de `.stat-card`** e consolidar em common.css
8. **Substituir `confirm()` por modal customizado** aproveitando o componente de modal já existente
9. **Corrigir `loadRelatorio()` duplicado** na inicialização

### Prioridade Baixa
10. **Adicionar favicon**, skeleton loading, tempo de espera nos cards, e melhorias de micro-interações
