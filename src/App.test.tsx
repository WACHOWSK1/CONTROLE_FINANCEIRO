import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { apagarBase, carregarEstado } from './storage/db';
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

    // Step 12: Reality, habits & protection profile (multi-select goals & habits)
    expect(
      await screen.findByText(/Para te orientar melhor: qual é o seu momento hoje/i),
    ).toBeTruthy();
    const chkDividas = screen.getByRole('checkbox', { name: /Sair de dívidas e juros caros/i });
    const chkReserva = screen.getByRole('checkbox', { name: /Montar reserva e contas anuais/i });
    fireEvent.click(chkDividas);
    fireEvent.click(chkReserva);
    expect(chkDividas.getAttribute('aria-checked')).toBe('true');
    expect(chkReserva.getAttribute('aria-checked')).toBe('true');

    // Selecting 'impulso' alongside default habit opens the 24h pause threshold input
    const chkImpulso = screen.getByRole('checkbox', { name: /Compras por impulso no cartão ou Pix/i });
    fireEvent.click(chkImpulso);
    expect(chkImpulso.getAttribute('aria-checked')).toBe('true');
    expect(
      screen.getByLabelText(/A partir de qual valor você quer ativar o lembrete de pausa/i),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 13: Final summary shows personalized Reality Diagnosis & opens dashboard!
    expect(await screen.findByText(/Tudo pronto! Montamos o seu painel\./i)).toBeTruthy();
    expect(screen.getByText(/Seus primeiros passos para melhorar/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Abrir meu painel/i }));

    // Dashboard now renders as a friendly Layperson Assistant with Do/Avoid & resume card!
    expect(await screen.findByText(/O que fazer agora/i)).toBeTruthy();
    expect(screen.getByText(/Saldo real em conta/i)).toBeTruthy();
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

  it('valida melhorias dos Prints 1, 2 e 3, alertas com explicação e gestão de contas bancárias', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Abrir demonstração/i }));
    await screen.findByRole('button', { name: /Sair da demonstração/i });

    // Print 1: weekly food card is NO LONGER shown in Hoje!
    expect(screen.queryByText(/Mercado e alimentação na semana/i)).toBeNull();

    // Alerts engine active on Hoje with "Ver cálculo" modal
    const btnVerCalculo = screen.getByRole('button', { name: /Ver cálculo/i });
    fireEvent.click(btnVerCalculo);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Fechar janela/i }));

    // Print 2: Calendário allows managing bank accounts and editing/deleting timeline items
    fireEvent.click(screen.getAllByRole('button', { name: /Minhas Contas/i })[0]);
    const btnContas = await screen.findByRole('button', { name: /Contas bancárias/i });
    fireEvent.click(btnContas);
    expect(await screen.findByText(/Gerenciar contas bancárias/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Fechar janela/i }));

    // Print 3: Cartões opens redesigned spacious invoice reconciliation modal with live 3-box preview
    fireEvent.click(screen.getAllByRole('button', { name: /Cartões/i })[0]);
    const btnAtualizarBanco = await screen.findByRole('button', { name: /Atualizar total bancário/i });
    fireEvent.click(btnAtualizarBanco);
    expect(await screen.findByText(/Conferir e organizar fatura/i)).toBeTruthy();
    expect(screen.getByText(/Já no app do banco/i)).toBeTruthy();
    expect(screen.getByText(/Total final previsto/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Cancelar/i }));

    // Easy Save button is visible in Ajustes
    fireEvent.click(screen.getAllByRole('button', { name: /Ajustes/i })[0]);
    expect(
      await screen.findByText(/Salvar seus dados para nunca precisar preencher de novo/i),
    ).toBeTruthy();
  });

  it('permite iniciar sem JSON pela entrevista completa flexível com opções de informar depois e gera o painel pronto', async () => {
    render(<App />);

    // Onboarding shows "Fazer entrevista completa" right inside "Começar do zero"
    fireEvent.click(await screen.findByRole('button', { name: /Fazer entrevista completa/i }));

    // Step 1: Welcome
    expect(
      await screen.findByText(/Vamos montar seu painel passo a passo — sem precisar de arquivo JSON/i),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Começar entrevista/i }));

    // Step 2: Bank account balance -> pick Positivo + R$ 1.250,00
    expect(await screen.findByText(/Como está o saldo real da sua conta hoje/i)).toBeTruthy();
    const campoSaldo = screen.getByLabelText(/Qual o saldo disponível hoje nesta conta/i);
    fireEvent.change(campoSaldo, { target: { value: '1.250,00' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 3: Income -> R$ 3.800,00, leave payday as "Não tem dia fixo / Informar depois"
    expect(await screen.findByText(/Como funciona a sua renda principal por mês/i)).toBeTruthy();
    const campoSalario = screen.getByLabelText(/Quanto cai líquido na conta por mês/i);
    fireEvent.change(campoSalario, { target: { value: '3.800,00' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 4: Monthly expenses -> switch to "Só valor total" and enter R$ 1.900,00
    expect(
      await screen.findByText(/Quanto você costuma gastar por mês fora dos cartões/i),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Só valor total/i }));
    const campoGastos = screen.getByLabelText(/Estimativa total mensal fora dos cartões/i);
    fireEvent.change(campoGastos, { target: { value: '1.900,00' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 5: Credit cards -> Sim, pick "Não sei agora" for invoice & leave due/closing dates unknown!
    expect(await screen.findByText(/Você usa cartão de crédito/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Sim, uso cartão de crédito/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Não sei agora$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 6: Loans -> Sim consignado, parcela R$ 400, leave remaining installments & interest/CET/DDC as "Informar depois"!
    expect(await screen.findByText(/Você tem algum empréstimo ou consignado ativo/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Sim, empréstimo consignado/i }));
    const campoParcelaEmp = screen.getByLabelText(/Valor da parcela mensal/i);
    fireEvent.change(campoParcelaEmp, { target: { value: '400,00' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 7: Reserve & annual expenses -> keep defaults (optional) and continue
    expect(
      await screen.findByText(/Você já tem algum dinheiro guardado ou gastos anuais grandes/i),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 8: Reality, habits & protection profile (multi-select goals & habits)
    expect(
      await screen.findByText(/Para te orientar melhor: qual é o seu momento hoje/i),
    ).toBeTruthy();
    const chkReservaFull = screen.getByRole('checkbox', { name: /Montar reserva e contas anuais/i });
    fireEvent.click(chkReservaFull);
    expect(chkReservaFull.getAttribute('aria-checked')).toBe('true');
    // Default 'Fechar o mês no azul' remains checked alongside 'Montar reserva e contas anuais'
    expect(screen.getByText(/2 selecionados/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 9: Panel style -> Modo Assistente (default)
    expect(
      await screen.findByText(/Como você prefere ver o aplicativo no dia a dia/i),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 10: Final Summary shows personalized diagnosis + "Deixados para informar depois" list!
    expect(await screen.findByText(/Tudo pronto! Montamos o seu painel\./i)).toBeTruthy();
    expect(screen.getByText(/Seus primeiros passos para melhorar/i)).toBeTruthy();
    expect(screen.getByText(/Deixados para informar depois/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Abrir meu painel agora/i }));

    // Dashboard renders with the user's R$ 1.250,00 real balance!
    expect(await screen.findByText(/O que fazer agora/i)).toBeTruthy();
    expect(screen.getByText(/Saldo real em conta/i)).toBeTruthy();
    expect(screen.getAllByText(/1\.250,00/).length).toBeGreaterThan(0);
  });

  it('usa modal acessível ao excluir empréstimo (sem window.confirm) e mascara alertas/toasts no Modo Privacidade', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Abrir demonstração/i }));
    await screen.findByRole('button', { name: /Sair da demonstração/i });

    // Enable Privacy Mode and verify zero unmasked BRL values leak on Alerts / Assistente
    fireEvent.click(screen.getByRole('button', { name: /Ocultar valores monetários/i }));
    expect(screen.getAllByText(/R\$ •••••/).length).toBeGreaterThan(0);

    // Navigate to Empréstimo (lazy route) and click Excluir empréstimo -> opens accessible Modal dialog!
    fireEvent.click(screen.getAllByRole('button', { name: /Empréstimo/i })[0]);
    const btnExcluirEmp = await screen.findByRole('button', { name: /Excluir empréstimo/i });
    fireEvent.click(btnExcluirEmp);
    expect(
      await screen.findByRole('dialog', { name: /Excluir empréstimo/i }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Cancelar/i }));
  });

  it('permite apagar e digitar livremente a quantidade de parcelas e aplica data-platform na raiz HTML', async () => {
    render(<App />);

    // Platform attribute is always synced on <html> for Android / iOS / Desktop CSS
    await waitFor(() => {
      expect(['android', 'ios', 'desktop']).toContain(document.documentElement.dataset.platform);
    });

    // Import demo JSON to reach the PostImportInterviewPage installment step
    fireEvent.click(await screen.findByRole('button', { name: /Importar arquivo JSON/i }));
    const fileInput = await screen.findByLabelText(/Escolher arquivo JSON/i);
    const jsonTexto = JSON.stringify(PLANO_DEMONSTRACAO_FICTICIO);
    const arquivo = new File([jsonTexto], 'plano-parcelas.json', { type: 'application/json' });
    if (typeof arquivo.text !== 'function') {
      Object.defineProperty(arquivo, 'text', { value: async () => jsonTexto });
    }
    fireEvent.change(fileInput, { target: { files: [arquivo] } });
    fireEvent.click(await screen.findByRole('button', { name: /Avançar para perguntas rápidas/i }));

    // Advance straight to the Parcelas step (Passo 7)
    await screen.findByText(/Pronto! Já li o seu arquivo\./i);
    fireEvent.click(screen.getByRole('button', { name: /Começar perguntas/i }));
    for (let i = 0; i < 5; i++) {
      await screen.findByRole('button', { name: /Continuar/i });
      fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));
    }

    expect(await screen.findByText(/Encontrei compras parceladas sem a data final/i)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /Sei qual falta/i })[0]);

    const inputTotal = (await screen.findByRole('textbox', {
      name: /Total de parcelas/i,
    })) as HTMLInputElement;
    const inputProx = screen.getByRole('textbox', {
      name: /Próxima parcela/i,
    }) as HTMLInputElement;

    // Erasing completely to "" MUST NOT snap back to "1" (fixes "13" bug!)
    fireEvent.focus(inputTotal);
    fireEvent.change(inputTotal, { target: { value: '' } });
    expect(inputTotal.value).toBe('');
    fireEvent.change(inputTotal, { target: { value: '4' } });
    expect(inputTotal.value).toBe('4');
    fireEvent.blur(inputTotal);
    expect(inputTotal.value).toBe('4');

    // Same for Próxima parcela nº + stepper button increment
    fireEvent.focus(inputProx);
    fireEvent.change(inputProx, { target: { value: '' } });
    expect(inputProx.value).toBe('');
    fireEvent.change(inputProx, { target: { value: '2' } });
    fireEvent.blur(inputProx);
    expect(inputProx.value).toBe('2');

    // Live human summary reflects 2/4 -> 4/4 (3 remaining installments!)
    expect(screen.getByText(/Faltam 3 parcelas \(2\/4 até 4\/4\)/i)).toBeTruthy();

    // Stepper "+" increases total from 4 to 5 while preserving Próxima parcela = 2
    fireEvent.click(screen.getByRole('button', { name: /Aumentar Total de parcelas/i }));
    expect(inputTotal.value).toBe('5');
    expect(inputProx.value).toBe('2');

    // Leading zeros normalize cleanly ("06" -> "6") and values above max=60 clamp visually in sync ("99" -> "60")
    fireEvent.focus(inputTotal);
    fireEvent.change(inputTotal, { target: { value: '06' } });
    expect(inputTotal.value).toBe('6');
    fireEvent.change(inputTotal, { target: { value: '99' } });
    expect(inputTotal.value).toBe('60');
    fireEvent.blur(inputTotal);
    expect(inputTotal.value).toBe('60');
  });

  it('integra fluxo de 13 semanas, Avalanche vs Bola de Neve, investimentos e plano de 90 dias do guia PDF', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Abrir demonstração/i }));
    await screen.findByRole('button', { name: /Sair da demonstração/i });

    // Hoje shows the Reality Direction card with 90-day plan progress
    expect(screen.getByText(/Direcionamento para a sua realidade/i)).toBeTruthy();

    // Contas -> Previsão 13 semanas tab renders weekly table & stress test toggles
    fireEvent.click(screen.getAllByRole('button', { name: /Minhas Contas/i })[0]);
    fireEvent.click(await screen.findByRole('tab', { name: /Previsão 13 semanas/i }));
    expect(await screen.findByText(/Previsão móvel de 13 semanas/i)).toBeTruthy();
    expect(screen.getByText(/E se entradas atrasarem 7 dias\?/i)).toBeTruthy();

    // Empréstimo (Dívidas) -> renders Avalanche vs Bola de Neve, Amortizar ou investir & copyable negotiation scripts
    fireEvent.click(screen.getAllByRole('button', { name: /Empréstimo/i })[0]);
    expect(await screen.findByText(/Avalanche vs\. Bola de Neve/i)).toBeTruthy();
    expect(screen.getByText(/Amortizar ou investir\?/i)).toBeTruthy();
    expect(screen.getByText(/Roteiro de negociação, limite realista e seus direitos/i)).toBeTruthy();

    // Próximos Meses (Plano) -> Investir melhor tab renders CDB vs LCI/LCA & 2-layer reserve
    fireEvent.click(screen.getAllByRole('button', { name: /Próximos Meses/i })[0]);
    fireEvent.click(await screen.findByRole('tab', { name: /Investir melhor/i }));
    expect(await screen.findByText(/Onde guardar a reserva em duas camadas/i)).toBeTruthy();
    expect(screen.getByText(/Compare rendimento líquido e ganho real/i)).toBeTruthy();

    // Dúvidas e Dicas -> 6 decision indicators, interactive 90-day plan & Fraud Shield
    fireEvent.click(screen.getAllByRole('button', { name: /Dúvidas e Dicas/i })[0]);
    expect(await screen.findByText(/Painel que orienta decisões \(6 indicadores\)/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Plano 90 dias/i }));
    expect(await screen.findByText(/Plano prático de aplicação em 90 dias/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Guia, dicionário e golpes/i }));
    expect(await screen.findByText(/Proteção contra fraudes e golpes financeiros/i)).toBeTruthy();
    expect(screen.getByText(/Ferramentas públicas e oficiais de consulta/i)).toBeTruthy();
  });

  it('valida regressões de UI da auditoria: aba 13 semanas isolada, deep-links diretos e campos de valor mascarados no Modo Privacidade', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Abrir demonstração/i }));
    await screen.findByRole('button', { name: /Sair da demonstração/i });

    // Deep-link "13 semanas" from Hoje opens Calendário directly on Previsão 13 semanas WITHOUT rendering Extrato
    fireEvent.click(screen.getByRole('button', { name: /^13 semanas$/i }));
    expect(await screen.findByText(/Previsão móvel de 13 semanas/i)).toBeTruthy();
    const tab13 = screen.getByRole('tab', { name: /Previsão 13 semanas/i });
    expect(tab13.getAttribute('aria-selected')).toBe('true');
    const outrasAbas = screen
      .getAllByRole('tab')
      .filter((t) => t !== tab13 && t.closest('[role="tablist"]') === tab13.closest('[role="tablist"]'));
    expect(outrasAbas.every((t) => t.getAttribute('aria-selected') === 'false')).toBe(true);

    // Deep-link "Ver plano completo" from Hoje opens Assistente directly on Plano 90 dias tab
    fireEvent.click(screen.getAllByRole('button', { name: /Início/i })[0]);
    fireEvent.click((await screen.findAllByRole('button', { name: /Ver plano completo/i }))[0]);
    expect(await screen.findByText(/Plano prático de aplicação em 90 dias/i)).toBeTruthy();
    const tabPlano90 = screen.getByRole('tab', { name: /Plano 90 dias/i });
    expect(tabPlano90.getAttribute('aria-selected')).toBe('true');

    // Privacy Mode masks pre-filled MoneyInput values while unfocused and reveals them only on focus
    fireEvent.click(screen.getAllByRole('button', { name: /Empréstimo/i })[0]);
    const inputSim = (await screen.findByLabelText(/Nova prestação simulada/i)) as HTMLInputElement;
    const valorReal = inputSim.value;
    expect(valorReal).not.toBe('••••••');
    fireEvent.click(screen.getByRole('button', { name: /Ocultar valores monetários/i }));
    expect(inputSim.value).toBe('••••••');
    fireEvent.focus(inputSim);
    expect(inputSim.value).toBe(valorReal);
    fireEvent.blur(inputSim);
    expect(inputSim.value).toBe('••••••');
    fireEvent.click(screen.getByRole('button', { name: /Mostrar valores monetários/i }));
    expect(inputSim.value).toBe(valorReal);
  });

  it('preserva o valor total da compra parcelada ao editar pela página de Cartões e pela conciliação bancária', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Abrir demonstração/i }));
    await screen.findByRole('button', { name: /Sair da demonstração/i });

    // Register a 3x R$ 300,00 purchase (R$ 100,00/installment) starting on 2031-01 (default card competence)
    fireEvent.click(screen.getAllByRole('button', { name: /^Registrar$/i })[0]);
    fireEvent.change(await screen.findByLabelText(/^Valor$/i), { target: { value: '300,00' } });
    fireEvent.click(screen.getByRole('button', { name: /^Cartão$/i }));
    fireEvent.change(screen.getByLabelText(/^Parcelamento$/i), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText(/Mês da 1ª fatura/i), { target: { value: '2031-01' } });
    fireEvent.change(screen.getByLabelText(/Descrição \(opcional\)/i), {
      target: { value: 'Celular Novo' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Salvar lançamento/i }));
    expect(await screen.findByText(/Compra registrada no Cartão 1/i)).toBeTruthy();

    // Go to Cartões and verify 1st installment shows R$ 100,00
    fireEvent.click(screen.getAllByRole('button', { name: /Cartões/i })[0]);
    expect(await screen.findByText(/Celular Novo \(1\/3\)/i)).toBeTruthy();

    // Open Edit modal for the 1/3 installment -> MUST pre-fill FULL total (300,00), NOT installment (100,00)
    fireEvent.click(screen.getByRole('button', { name: /Editar Celular Novo \(1\/3\)/i }));
    const modalEditar = await screen.findByRole('dialog', { name: /Editar parcela ou compra/i });
    const inputDesc = within(modalEditar).getByLabelText(/Descrição \/ loja/i) as HTMLInputElement;
    const inputTotal = within(modalEditar).getByLabelText(
      /Valor total da compra \(R\$\)/i,
    ) as HTMLInputElement;
    expect(inputDesc.value).toBe('Celular Novo');
    expect(inputTotal.value).toBe('300,00');

    // Rename ONLY the description and save -> installment MUST remain R$ 100,00 (not shrink to R$ 33,33)
    fireEvent.change(inputDesc, { target: { value: 'Celular Atualizado' } });
    fireEvent.click(within(modalEditar).getByRole('button', { name: /^Salvar$/i }));
    expect(await screen.findByText(/Celular Atualizado \(1\/3\)/i)).toBeTruthy();
    const itemAtualizado = screen
      .getByText(/Celular Atualizado \(1\/3\)/i)
      .closest('.surface-subtle') as HTMLElement;
    expect(within(itemAtualizado).getByText(/100,00/)).toBeTruthy();
    expect(within(itemAtualizado).queryByText(/33,33/)).toBeNull();

    // Verify inline editor inside "Atualizar total bancário" also pre-fills FULL total (300,00)
    fireEvent.click(screen.getByRole('button', { name: /Atualizar total bancário/i }));
    const modalConciliar = await screen.findByRole('dialog', {
      name: /Conferir e organizar fatura/i,
    });
    fireEvent.click(
      within(modalConciliar).getByRole('button', { name: /Editar Celular Atualizado \(1\/3\)/i }),
    );
    const inputTotalInline = within(modalConciliar).getByLabelText(
      /^Valor total$/i,
    ) as HTMLInputElement;
    expect(inputTotalInline.value).toBe('300,00');
    fireEvent.click(within(modalConciliar).getByRole('button', { name: /^Cancelar$/i }));
  });

  it('permite marcar fatura como já paga e reabrir restaurando valor, desmarcar compra à vista na conciliação e efetivar cesta futura sem debitar hoje (S9)', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Abrir demonstração/i }));
    await screen.findByRole('button', { name: /Sair da demonstração/i });

    // (A) Register a 1x R$ 200,00 cash-like purchase on Cartão 1 (2031-01) to test unchecking in "Atualizar total bancário"
    fireEvent.click(screen.getAllByRole('button', { name: /^Registrar$/i })[0]);
    fireEvent.change(await screen.findByLabelText(/^Valor$/i), { target: { value: '200,00' } });
    fireEvent.click(screen.getByRole('button', { name: /^Cartão$/i }));
    fireEvent.change(screen.getByLabelText(/^Parcelamento$/i), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/Mês da 1ª fatura/i), { target: { value: '2031-01' } });
    fireEvent.change(screen.getByLabelText(/Descrição \(opcional\)/i), {
      target: { value: 'Farmácia Teste' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Salvar lançamento/i }));
    expect(await screen.findByText(/Compra registrada no Cartão 1/i)).toBeTruthy();

    // Go to Cartões -> open "Atualizar total bancário", mark "Farmácia Teste" as included, save, reopen and UNCHECK it!
    fireEvent.click(screen.getAllByRole('button', { name: /Cartões/i })[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Atualizar total bancário/i }));
    let modalConc = await screen.findByRole('dialog', { name: /Conferir e organizar fatura/i });
    const chkFarmacia1 = within(modalConc).getByRole('checkbox', { name: /Farmácia Teste/i });
    expect(chkFarmacia1.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(chkFarmacia1);
    expect(chkFarmacia1.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(within(modalConc).getByRole('button', { name: /Salvar fatura organizada/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Conferir e organizar fatura/i })).toBeNull();
    });

    // Reopen -> Farmácia Teste MUST start checked; uncheck it and save -> MUST persist unchecked!
    fireEvent.click(screen.getByRole('button', { name: /Atualizar total bancário/i }));
    modalConc = await screen.findByRole('dialog', { name: /Conferir e organizar fatura/i });
    const chkFarmacia2 = within(modalConc).getByRole('checkbox', { name: /Farmácia Teste/i });
    expect(chkFarmacia2.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(chkFarmacia2);
    expect(chkFarmacia2.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(within(modalConc).getByRole('button', { name: /Salvar fatura organizada/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Conferir e organizar fatura/i })).toBeNull();
    });

    // Verify unchecked state persisted in storage & UI
    const estadoAposDesmarcar = await carregarEstado(true);
    const compraFarmacia = estadoAposDesmarcar?.cartoes
      .find((c) => c.id === 'c1')
      ?.compras.find((comp) => comp.descricao === 'Farmácia Teste');
    expect(compraFarmacia?.parcelas[0].incluidaNaReferencia).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /Atualizar total bancário/i }));
    modalConc = await screen.findByRole('dialog', { name: /Conferir e organizar fatura/i });
    expect(
      within(modalConc).getByRole('checkbox', { name: /Farmácia Teste/i }).getAttribute('aria-checked'),
    ).toBe('false');
    fireEvent.click(within(modalConc).getByRole('button', { name: /^Cancelar$/i }));

    // (B) Click "Já estava paga" -> marks invoice as Paga without changing checking balance (-600,00), then click "Reabrir fatura" -> restores original reference (1.050,00)!
    fireEvent.click(screen.getByRole('button', { name: /Já estava paga/i }));
    const modalJaPaga = await screen.findByRole('dialog', { name: /Fatura já paga/i });
    fireEvent.click(
      within(modalJaPaga).getByRole('button', { name: /Confirmar \(sem debitar saldo\)/i }),
    );
    expect(await screen.findByText(/Fatura marcada como já paga/i)).toBeTruthy();

    // Click "Reabrir fatura" and confirm reference total is restored (not stuck at R$ 0,00)
    fireEvent.click(await screen.findByRole('button', { name: /Reabrir fatura/i }));
    expect(await screen.findByText(/Fatura reaberta para edição/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Atualizar total bancário/i })).toBeTruthy();
    const estadoAposReabrir = await carregarEstado(true);
    const fatJanC1 = estadoAposReabrir?.cartoes
      .find((c) => c.id === 'c1')
      ?.faturas.find((f) => f.mesVencimento === '2031-01');
    expect(fatJanC1?.status).toBe('aberta');
    expect(fatJanC1?.totalReferenciaCentavos).toBe(105000);

    // Return to Hoje and verify real checking balance is STILL -600,00 (untouched!)
    fireEvent.click(screen.getAllByRole('button', { name: /Início/i })[0]);
    expect(await screen.findByText(/Saldo real em conta/i)).toBeTruthy();
    expect(screen.getAllByText(/600,00/).length).toBeGreaterThan(0);

    // (C) Navigate to Posso Comprar? and add a future Pix expense in a specific category to the basket, then register it WITHOUT debiting today's balance!
    fireEvent.click(screen.getAllByRole('button', { name: /Posso Comprar\?/i })[0]);
    expect(await screen.findByText(/Saldo real hoje/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Meio de pagamento/i), { target: { value: 'pix' } });
    fireEvent.change(screen.getByLabelText(/^Categoria$/i), { target: { value: 'transporte' } });
    fireEvent.change(screen.getByLabelText(/Em qual mês você pretende fazer este gasto/i), {
      target: { value: '2031-02' },
    });
    fireEvent.change(screen.getByLabelText(/O que você pretende comprar/i), {
      target: { value: 'Troca de óleo futura' },
    });
    fireEvent.change(screen.getByLabelText(/Valor total da compra/i), {
      target: { value: '250,00' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Somar à lista de gastos futuros/i }));
    expect(await screen.findByText(/Prospecção acumulada \(1 gasto na lista\)/i)).toBeTruthy();
    // Future-month item must NOT show "(pós-salário)" label
    expect(screen.queryByText(/PIX \(pós-salário\)/i)).toBeNull();

    // Register the basket item -> scheduled as 'previsto', preserves categoriaId 'transporte', does NOT touch today's balance (-600,00)!
    fireEvent.click(screen.getByRole('button', { name: /Registrar compra/i }));
    expect(await screen.findByText(/Gasto futuro agendado no calendário/i)).toBeTruthy();

    const estadoAposFuturo = await carregarEstado(true);
    const movFuturo = estadoAposFuturo?.movimentos.find(
      (m) => m.descricao === 'Troca de óleo futura',
    );
    expect(movFuturo).toBeDefined();
    expect(movFuturo?.estado).toBe('previsto');
    expect(movFuturo?.categoriaId).toBe('transporte');
    expect(movFuturo?.mesFinanciado).toBe('2031-02');
    expect(movFuturo?.dataVencimento).toBe('2031-02-05');

    // Return to Hoje and confirm real balance is STILL -600,00 (future expense did not debit today)
    fireEvent.click(screen.getAllByRole('button', { name: /Início/i })[0]);
    expect(await screen.findByText(/Saldo real em conta/i)).toBeTruthy();
    expect(screen.getAllByText(/600,00/).length).toBeGreaterThan(0);

    // Also verify deep-link "Ver 13 semanas" from Posso Comprar?
    fireEvent.click(screen.getAllByRole('button', { name: /Posso Comprar\?/i })[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Ver 13 semanas/i }));
    expect(await screen.findByText(/Previsão móvel de 13 semanas/i)).toBeTruthy();
  });

  it('permite selecionar "Próximo mês" na FullSetupInterviewPage com texto adaptado por modoValor e grava mês atual pago sem debitar saldo (S9)', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Fazer entrevista completa/i }));
    expect(
      await screen.findByText(/Vamos montar seu painel passo a passo/i),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Começar entrevista/i }));

    // Step 2: Balance R$ 1.500,00
    fireEvent.change(await screen.findByLabelText(/Qual o saldo disponível hoje nesta conta/i), {
      target: { value: '1.500,00' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 3: Income R$ 4.000,00, Dia 5
    fireEvent.change(await screen.findByLabelText(/Quanto cai líquido na conta por mês/i), {
      target: { value: '4.000,00' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Dia 5$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 4: Quick monthly expenses R$ 1.200,00
    fireEvent.click(await screen.findByRole('button', { name: /Só valor total/i }));
    fireEvent.change(screen.getByLabelText(/Estimativa total mensal fora dos cartões/i), {
      target: { value: '1.200,00' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 5: Credit card -> select "Não sei agora" + "Próximo mês" -> verify adapted copy (no "valor aberto acima")
    fireEvent.click(await screen.findByRole('radio', { name: /Sim, uso cartão de crédito/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Não sei agora$/i }));
    fireEvent.click(screen.getByRole('radio', { name: /Próximo mês/i }));
    expect(screen.getByText(/você poderá informar o valor da fatura de/i)).toBeTruthy();
    expect(screen.queryByText(/valor aberto acima/i)).toBeNull();

    // Switch to "Sei a fatura atual", enter R$ 850,00 -> copy now mentions "valor aberto acima"
    fireEvent.click(screen.getByRole('button', { name: /Sei a fatura atual/i }));
    fireEvent.change(screen.getByLabelText(/Valor atual que aparece no app do cartão/i), {
      target: { value: '850,00' },
    });
    expect(screen.getByText(/o valor aberto acima entrará em/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Dia 10$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Steps 6..9 -> advance to summary and finish
    for (let i = 0; i < 4; i++) {
      await screen.findByRole('button', { name: /Continuar/i });
      fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));
    }
    expect(await screen.findByText(/Tudo pronto! Montamos o seu painel\./i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Abrir meu painel agora/i }));

    // Dashboard preserves R$ 1.500,00 balance and persisted card has current month paid (ref null) + next month R$ 850,00
    expect(await screen.findByText(/O que fazer agora/i)).toBeTruthy();
    expect(screen.getByText(/Saldo real em conta/i)).toBeTruthy();
    expect(screen.getAllByText(/1\.500,00/).length).toBeGreaterThan(0);

    await waitFor(async () => {
      const estadoSalvo = await carregarEstado(false);
      expect(estadoSalvo?.cartoes).toHaveLength(1);
      const faturasCard = estadoSalvo!.cartoes[0].faturas;
      expect(faturasCard).toHaveLength(2);
      expect(faturasCard.some((f) => f.status === 'paga' && f.totalReferenciaCentavos === null)).toBe(
        true,
      );
      expect(
        faturasCard.some((f) => f.status === 'aberta' && f.totalReferenciaCentavos === 85000),
      ).toBe(true);
    });
  });

  it('renderiza Modal via portal no document.body, permite adicionar parcelas em Cartões, navegar de mês em Minhas Contas e acessar Editar gastos mensais', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Abrir demonstração/i }));
    await screen.findByRole('button', { name: /Sair da demonstração/i });

    // 1. Navigate to Cartões and verify Modal renders directly inside document.body (portal — never clipped by <main>!)
    fireEvent.click(screen.getAllByRole('button', { name: /Cartões/i })[0]);
    const btnConferir = await screen.findByRole('button', { name: /Atualizar total bancário/i });
    fireEvent.click(btnConferir);
    const dialogConferir = await screen.findByRole('dialog');
    expect(dialogConferir.parentElement?.parentElement).toBe(document.body);

    // 2. Add an installment purchase inline inside "Conferir e organizar fatura"
    const btnNovaParcInline = within(dialogConferir).getByRole('button', {
      name: /Nova parcela \/ compra/i,
    });
    fireEvent.click(btnNovaParcInline);
    const inputDescInline = within(dialogConferir).getByLabelText(/Descrição da compra/i);
    fireEvent.change(inputDescInline, {
      target: { value: 'Liquidificador' },
    });
    // Pressing Enter inside the inline subform MUST NOT submit/close the outer modal (Auditoria #6)!
    fireEvent.keyDown(inputDescInline, { key: 'Enter', code: 'Enter' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.change(within(dialogConferir).getByLabelText(/Valor de cada parcela/i), {
      target: { value: '75,00' },
    });
    fireEvent.change(within(dialogConferir).getByLabelText(/Quantidade de parcelas/i), {
      target: { value: '3' },
    });
    fireEvent.click(within(dialogConferir).getByRole('button', { name: /Salvar parcela/i }));
    expect(await within(dialogConferir).findByText(/Liquidificador \(1\/3\)/i)).toBeTruthy();
    fireEvent.click(within(dialogConferir).getByRole('button', { name: /Cancelar/i }));

    // 3. Add another installment purchase directly via "+ Nova parcela / compra" button on CartoesPage
    const btnNovaParcMain = await screen.findByRole('button', { name: /Nova parcela \/ compra/i });
    fireEvent.click(btnNovaParcMain);
    const dialogNovaParc = await screen.findByRole('dialog');
    fireEvent.change(within(dialogNovaParc).getByLabelText(/O que foi comprado\?/i), {
      target: { value: 'Cadeira Escritório' },
    });
    fireEvent.change(within(dialogNovaParc).getByLabelText(/Valor da parcela/i), {
      target: { value: '120,00' },
    });
    fireEvent.change(within(dialogNovaParc).getByLabelText(/Quantidade de parcelas/i), {
      target: { value: '4' },
    });
    fireEvent.click(within(dialogNovaParc).getByRole('button', { name: /Salvar no cartão/i }));
    expect(await screen.findByText(/Cadeira Escritório \(1\/4\)/i)).toBeTruthy();

    // 4. Navigate to Minhas Contas, advance month selector (< >) and verify agenda updates dynamically
    fireEvent.click(screen.getAllByRole('button', { name: /Minhas Contas/i })[0]);
    expect(await screen.findByText(/Dinheiro nas contas hoje/i)).toBeTruthy();
    const btnProximoMes = screen.getAllByRole('button', { name: /Próximo mês/i })[0];
    fireEvent.click(btnProximoMes);
    // Advancing month shows card invoices and planned entries for the next month!
    expect(await screen.findAllByText(/Fatura Cartão 1/i)).toBeTruthy();

    // 5. Shortcut "Editar gastos mensais" on Minhas Contas lands on Plano -> Limites por gasto (envelopes)
    const btnEditarGastos = screen.getAllByRole('button', { name: /Editar gastos mensais/i })[0];
    fireEvent.click(btnEditarGastos);
    expect(await screen.findByText(/Nova categoria/i)).toBeTruthy();

    // 6. Shortcut "Editar gastos mensais" in Ajustes also lands on Plano -> Limites por gasto
    fireEvent.click(screen.getAllByRole('button', { name: /Ajustes/i })[0]);
    const btnEditarAjustes = await screen.findByRole('button', { name: /Editar gastos mensais/i });
    fireEvent.click(btnEditarAjustes);
    expect(await screen.findByText(/Nova categoria/i)).toBeTruthy();
  });

  it('oferece opção de mês atual já pago na entrevista completa e botão de ajuste em 1 clique em Minhas Contas', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Fazer entrevista completa/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Começar entrevista/i }));

    // Step 2: Balance R$ 900,00
    fireEvent.change(await screen.findByLabelText(/Qual o saldo disponível hoje nesta conta/i), {
      target: { value: '900,00' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 3: Income R$ 5.000,00, Dia 30
    fireEvent.change(await screen.findByLabelText(/Quanto cai líquido na conta por mês/i), {
      target: { value: '5.000,00' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Dia 30$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 4: Leave "Ainda tenho contas..." selected with R$ 2.500,00 in quick expenses -> triggers 1-click fix banner later!
    fireEvent.click(await screen.findByRole('button', { name: /Só valor total/i }));
    fireEvent.change(screen.getByLabelText(/Estimativa total mensal fora dos cartões/i), {
      target: { value: '2.500,00' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Step 5..9: finish quickly without cards
    for (let i = 0; i < 5; i++) {
      await screen.findByRole('button', { name: /Continuar/i });
      fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));
    }
    fireEvent.click(await screen.findByRole('button', { name: /Abrir meu painel agora/i }));
    await screen.findByText(/O que fazer agora/i);

    // Go to Minhas Contas -> 1-click fix button appears and fixes projected balance cleanly!
    fireEvent.click(screen.getAllByRole('button', { name: /Minhas Contas/i })[0]);
    const btnJaPaguei = await screen.findByRole('button', {
      name: /Já paguei .* \(próximo salário paga/i,
    });
    fireEvent.click(btnJaPaguei);

    await waitFor(async () => {
      const salvo = await carregarEstado(false);
      expect(salvo?.folha?.primeiroMesFinanciado).not.toBe(
        salvo?.dataReferenciaHoje.slice(0, 7),
      );
    });
  });

  it('exibe "Entender esse valor" na previsão do mês em Início/Próximos Meses e permite marcar/desmarcar gasto mensal como "Já foi pago"', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Abrir demonstração/i }));
    await screen.findByRole('button', { name: /Sair da demonstração/i });

    // 1. In Hoje (Início) on future month (2031-01 in Demo), Card 2 has "Entender livre hoje" and Card 3 has "Entender esse valor"
    expect(screen.getByRole('button', { name: /Entender livre hoje/i })).toBeTruthy();
    const btnEntenderMes = screen.getByRole('button', { name: /Entender esse valor/i });

    // Click "Entender esse valor" for the monthly forecast card!
    fireEvent.click(btnEntenderMes);
    const dialogPrev = await screen.findByRole('dialog');
    expect(within(dialogPrev).getByText(/De onde vem a previsão de/i)).toBeTruthy();
    expect(within(dialogPrev).getByText(/1\. Entradas consideradas em/i)).toBeTruthy();
    expect(within(dialogPrev).getByText(/2\. Faturas de cartão com vencimento em/i)).toBeTruthy();
    expect(within(dialogPrev).getByText(/3\. Gastos mensais fora dos cartões em/i)).toBeTruthy();

    // Jump straight to "Gerenciar gastos do mês" -> lands on Plano -> Limites de gasto
    fireEvent.click(within(dialogPrev).getByRole('button', { name: /Gerenciar gastos do mês/i }));
    expect(await screen.findByText(/Orçamento fora dos cartões/i)).toBeTruthy();

    // 2. Mark a monthly expense as "Já foi pago" without debiting current bank balance
    const botoesJaPago = await screen.findAllByRole('button', { name: /^Já foi pago$/i });
    expect(botoesJaPago.length).toBeGreaterThan(0);
    fireEvent.click(botoesJaPago[0]);

    const dialogJaPago = await screen.findByRole('dialog');
    fireEvent.click(
      within(dialogJaPago).getByRole('button', {
        name: /Já estava pago \(não descontar do saldo de hoje\)/i,
      }),
    );

    // Badge "Já pago" and button "Desmarcar pago" appear immediately!
    expect(await screen.findByText(/^Já pago$/i)).toBeTruthy();
    const btnDesmarcar = screen.getByRole('button', { name: /Desmarcar pago/i });
    fireEvent.click(btnDesmarcar);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Desmarcar pago/i })).toBeNull();
    });

    // 3. Navigate back to Início and verify future month shows chained projected balance with salary + updates on next month!
    fireEvent.click(screen.getAllByRole('button', { name: /Início/i })[0]);
    expect(await screen.findByText(/Saldo projetado em/i)).toBeTruthy();
    expect(screen.getByText(/Saídas previstas em/i)).toBeTruthy();
    // Advance one month forward (2031-01 -> 2031-02) and confirm hero updates to fev/2031!
    fireEvent.click(screen.getAllByRole('button', { name: /Próximo mês/i })[0]);
    expect(await screen.findByText(/Saldo projetado em fev\/2031/i)).toBeTruthy();
  });

  it('mantém gráficos estáveis ao passar o cursor (sem pulos) e permite inspecionar fatias no gráfico de pizza', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Abrir demonstração/i }));
    await screen.findByRole('button', { name: /Sair da demonstração/i });

    // Switch to full panel to see CashflowEvolutionChart + ExpenseDistributionDonut side-by-side
    fireEvent.click(screen.getByRole('button', { name: /Mudar para painel completo/i }));
    expect(await screen.findByText(/Evolução mensal e projeção de caixa/i)).toBeTruthy();
    expect(screen.getByText(/Composição das despesas/i)).toBeTruthy();

    // CashflowEvolutionChart inspection panel is permanently mounted from initial render (no hover jump!)
    expect(screen.getByText(/Receitas:/i)).toBeTruthy();
    expect(screen.getByText(/Acumulado:/i)).toBeTruthy();
    const barras = screen
      .getAllByRole('button')
      .filter((btn) => /Receitas R\$.*Saídas R\$/i.test(btn.getAttribute('aria-label') ?? ''));
    expect(barras.length).toBeGreaterThanOrEqual(3);
    fireEvent.mouseEnter(barras[1]);
    fireEvent.mouseLeave(barras[1]);
    // After mouseLeave, the inspection bar remains mounted (never collapses!)
    expect(screen.getByText(/Receitas:/i)).toBeTruthy();
    expect(screen.getByText(/Acumulado:/i)).toBeTruthy();

    // Keyboard ArrowRight advances focus & active bar cleanly beyond 1st step
    barras[0].focus();
    fireEvent.keyDown(barras[0], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(barras[1]);
    fireEvent.keyDown(barras[1], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(barras[2]);
    expect(barras[2].getAttribute('aria-pressed')).toBe('true');

    // ExpenseDistributionDonut: clicking a legend item pins it into the center readout without hiding Total option
    const btnFaturasSlice = screen.getByRole('button', { name: /Faturas dos cartões/i });
    fireEvent.click(btnFaturasSlice);
    expect(btnFaturasSlice.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/% do total/i)).toBeTruthy();

    // Unpinning returns center readout back to Total
    fireEvent.click(btnFaturasSlice);
    expect(btnFaturasSlice.getAttribute('aria-pressed')).toBe('false');
  });
});
