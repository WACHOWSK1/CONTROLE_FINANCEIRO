import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apagarBase } from './storage/db';
import { PLANO_DEMONSTRACAO_FICTICIO } from './domain/demoData';
import App from './App';

describe('Testes de interface, acessibilidade e fluxos principais (Prumo PWA)', () => {
  beforeEach(async () => {
    await apagarBase(false);
    await apagarBase(true);
    localStorage.clear();
  });

  it('exibe tela inicial com as 3 opções obrigatórias e abre demonstração isolada com valores fictícios', async () => {
    render(<App />);

    expect(await screen.findByText(/Importar meu plano/i)).toBeTruthy();
    expect(screen.getByText(/Começar do zero/i)).toBeTruthy();
    expect(screen.getByText(/Experimentar com dados fictícios/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Abrir demonstração/i }));

    // Demo isolation banner & Layperson Assistant Hoje view
    expect(await screen.findByRole('button', { name: /Sair da demonstração/i })).toBeTruthy();
    expect(screen.getByText(/Hoje não dá para fazer gastos extras\./i)).toBeTruthy();
    expect(screen.getByText(/O que fazer agora/i)).toBeTruthy();
    expect(screen.getByText(/O que evitar agora/i)).toBeTruthy();
    expect(screen.getByText(/Como ficam os próximos meses/i)).toBeTruthy();
    expect(screen.getByText(/Saldo real em conta/i)).toBeTruthy();
    expect(screen.getAllByText(/600,00/).length).toBeGreaterThan(0);

    // Charts are hidden by default in Assistant Mode and expand cleanly on demand
    expect(screen.queryByRole('button', { name: /Ver tabela/i })).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: /Ver gráficos, nota financeira e detalhes técnicos/i }),
    );
    const verTabelaBtns = screen.getAllByRole('button', { name: /Ver tabela/i });
    fireEvent.click(verTabelaBtns[0]);
    expect(screen.getByRole('button', { name: /Ver gráfico/i })).toBeTruthy();

    // Privacy mode masks monetary values
    const btnPrivacidade = screen.getByRole('button', { name: /Ocultar valores monetários/i });
    fireEvent.click(btnPrivacidade);
    expect(screen.getAllByText(/R\$ •••••/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Mostrar valores monetários/i }));

    // Pendências opens as accessible Modal Bottom Sheet (zero screen-edge clipping!)
    const btnBell = screen.getByRole('button', { name: /Pendências e avisos/i });
    fireEvent.click(btnBell);
    expect(await screen.findByRole('dialog', { name: /Pendências de conferência/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Fechar janela/i }));

    // GlossaryTooltip opens as accessible Modal Bottom Sheet (zero screen-edge clipping!)
    const btnGlossario = screen.getByRole('button', { name: /Explicação sobre Fluxo de caixa/i });
    fireEvent.click(btnGlossario);
    expect(await screen.findByRole('dialog', { name: /Fluxo de caixa/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Fechar explicação/i }));

    // Light / Dark theme switching updates data-theme attribute
    const btnTema = screen.getByRole('button', { name: /Ativar tema escuro/i });
    fireEvent.click(btnTema);
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('dark');
    });
  });

  it('permite registro rápido de despesa com confirmação e desfazer, além de navegar entre todas as seções', async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole('button', { name: /Abrir demonstração/i }));
    await screen.findByRole('button', { name: /Sair da demonstração/i });

    // Open Quick Entry (works via desktop header CTA or mobile centered bottom-bar button)
    fireEvent.click(screen.getAllByRole('button', { name: /^Registrar$/i })[0]);
    const campoValor = await screen.findByLabelText(/^Valor$/i);
    fireEvent.change(campoValor, { target: { value: '42,50' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar lançamento/i }));

    // Balance drops from -600,00 to -642,50 and toast offers Undo
    expect(await screen.findByText(/Despesa registrada/i)).toBeTruthy();
    expect(screen.getAllByText(/642,50/).length).toBeGreaterThan(0);

    // Undo restores -600,00 cleanly
    fireEvent.click(screen.getByRole('button', { name: /Desfazer/i }));
    expect(await screen.findByText(/Alteração desfeita/i)).toBeTruthy();

    // Navigate across ALL sections in Modo Assistente (each screen shows its contextual Assistant Guide!)
    fireEvent.click(screen.getAllByRole('button', { name: /Cartões/i })[0]);
    expect(await screen.findByText(/Assistente • Cartão 1/i)).toBeTruthy();
    expect(screen.getByText(/Mensalidades e seguro/i)).toBeTruthy();
    expect(screen.getByText(/Loja de exemplo/i)).toBeTruthy();

    // Navigate to Próximos Meses (Plano) in Modo Assistente & test disabling uncertain income (Test 5 via UI!)
    fireEvent.click(screen.getAllByRole('button', { name: /Próximos Meses/i })[0]);
    expect(await screen.findByText(/Assistente • Próximos Meses/i)).toBeTruthy();
    expect(screen.getByText(/Comparador de cenários/i)).toBeTruthy();
    const toggleAjuda = screen.getByLabelText(/Incluir ajuda mensal/i);
    fireEvent.click(toggleAjuda);
    expect(screen.getAllByText(/250,00/).length).toBeGreaterThan(0);

    // Navigate to Empréstimo (Dívidas) in Modo Assistente: advanced Price simulator is neatly collapsed!
    fireEvent.click(screen.getAllByRole('button', { name: /Empréstimo/i })[0]);
    expect(await screen.findByText(/Assistente • Empréstimo/i)).toBeTruthy();
    expect(screen.queryByText(/Simulador de amortização \(Sistema Price\)/i)).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: /Abrir simulador de amortização e gráfico/i }),
    );
    expect(screen.getByText(/Simulador de amortização \(Sistema Price\)/i)).toBeTruthy();

    // Navigate to Posso Comprar?
    fireEvent.click(screen.getAllByRole('button', { name: /Posso Comprar\?/i })[0]);
    expect(await screen.findByText(/Assistente • Posso Comprar\?/i)).toBeTruthy();
    expect(screen.getByText(/Impacto mês a mês/i)).toBeTruthy();

    // Navigate to Dúvidas e Dicas
    fireEvent.click(screen.getAllByRole('button', { name: /Dúvidas e Dicas/i })[0]);
    expect(await screen.findByText(/Assistente • Dúvidas e Dicas/i)).toBeTruthy();
    expect(screen.getByText(/Regras locais 100% off-line/i)).toBeTruthy();

    // Navigate to Ajustes and disable Modo Assistente to verify Painel Completo unlocks app-wide!
    fireEvent.click(screen.getAllByRole('button', { name: /Ajustes/i })[0]);
    expect(await screen.findByText(/Modo Assistente em todo o aplicativo/i)).toBeTruthy();
    expect(screen.getByText(/Onde seus dados ficam guardados/i)).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: /Desativar assistente \(Painel Completo\)/i }),
    );
    // In Painel Completo, classic navigation labels and direct advanced simulator appear immediately!
    fireEvent.click(await screen.findByRole('button', { name: /Dívidas e Consignado/i }));
    expect(await screen.findByText(/Simulador de amortização \(Sistema Price\)/i)).toBeTruthy();
  });

  it('conduz entrevista guiada com botões de múltipla escolha após importar JSON e gera o painel personalizado', async () => {
    render(<App />);

    // 1. User clicks "Importar arquivo JSON" on Onboarding screen
    fireEvent.click(await screen.findByRole('button', { name: /Importar arquivo JSON/i }));
    const fileInput = await screen.findByLabelText(/Escolher arquivo JSON/i);

    const jsonTexto = JSON.stringify(PLANO_DEMONSTRACAO_FICTICIO);
    const arquivo = new File([jsonTexto], 'plano-sintetico.json', { type: 'application/json' });
    if (typeof arquivo.text !== 'function') {
      Object.defineProperty(arquivo, 'text', { value: async () => jsonTexto });
    }

    fireEvent.change(fileInput, { target: { files: [arquivo] } });

    // 2. Preview validates and offers advancing straight to the guided interview
    const btnAvancarEntrevista = await screen.findByRole('button', {
      name: /Avançar para perguntas rápidas/i,
    });
    fireEvent.click(btnAvancarEntrevista);

    // 3. Guided Interview appears BEFORE showing the dashboard!
    expect(await screen.findByText(/Pronto! Já li o seu arquivo\./i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Começar perguntas/i }));

    // Step: Bank charges -> pick "Não tem cobrança pendente (R$ 0,00)"
    expect(await screen.findByText(/juros ou IOF do cheque especial/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Não tem cobrança pendente/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step: December help -> pick "Sim, já estava dentro do saldo da conta"
    expect(await screen.findByText(/ajuda de .* de dezembro/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Sim, já estava dentro do saldo da conta/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step: Salary/help credit day -> pick Dia 29 for salary, keep help as "Não tem dia fixo"
    expect(await screen.findByText(/Em que dia do mês o seu dinheiro costuma cair/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Dia 29$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 5: Cartão 1 due date -> Dia 10 (closing date optional, stays neatly collapsed)
    expect(await screen.findByText(/vencimento do cartão Cartão 1/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Dia 10$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 6: Cartão 1 uncertain subscription -> Sim, todo mês
    expect(await screen.findByText(/Estas cobranças no Cartão 1 acontecem todo mês/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Sim, todo mês/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 7: Cartão 1 observed installment -> keep "Conferir depois"
    expect(await screen.findByText(/Encontrei compras parceladas sem a data final/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 8: Cartão 2 due date -> Dia 15
    expect(await screen.findByText(/vencimento do cartão Cartão 2/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Dia 15$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 9: Cartão 3 due date -> keep "Não lembro agora" (skipped on purpose)
    expect(await screen.findByText(/vencimento do cartão Cartão 3/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 10: Payroll loan -> leave pending to test resume later
    expect(await screen.findByText(/Sobre o empréstimo com Instituição de exemplo/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 11: Dashboard style personalization -> select Modo Assistente (Simples e Direto)
    expect(await screen.findByText(/Como você prefere ver a sua tela principal/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Modo Assistente/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 12: Final summary -> open personalized dashboard!
    expect(await screen.findByText(/Tudo pronto! Montamos o seu painel\./i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Abrir meu painel/i }));

    // Dashboard now renders as a friendly Layperson Assistant with Do/Avoid & resume card!
    expect(await screen.findByText(/Saldo real em conta/i)).toBeTruthy();
    expect(screen.getByText(/O que fazer agora/i)).toBeTruthy();
    expect(screen.getByText(/O que evitar agora/i)).toBeTruthy();
    expect(screen.getByText(/Como ficam os próximos meses/i)).toBeTruthy();
    const btnContinuarEntrevista = screen.getByRole('button', { name: /Continuar entrevista/i });
    expect(btnContinuarEntrevista).toBeTruthy();

    // Clicking "Continuar entrevista" re-opens ONLY the skipped questions with resume copy!
    fireEvent.click(btnContinuarEntrevista);
    expect(await screen.findByText(/Vamos continuar de onde paramos!/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Começar perguntas/i }));
    // First skipped item is help day (datas_renda) or parcelas_revisao — NOT encargos_conta!
    expect(screen.queryByText(/juros ou IOF do cheque especial/i)).toBeNull();
  });
});
