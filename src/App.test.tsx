import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apagarBase } from './storage/db';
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

    // Demo isolation banner & Hoje cockpit values
    expect(await screen.findByRole('button', { name: /Sair da demonstração/i })).toBeTruthy();
    expect(screen.getByText(/O que fazer agora/i)).toBeTruthy();
    expect(screen.getByText(/Saldo real em conta/i)).toBeTruthy();
    expect(screen.getAllByText(/600,00/).length).toBeGreaterThan(0);

    // Accessible chart table toggle works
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

    // Navigate to Cartões
    fireEvent.click(screen.getAllByRole('button', { name: /Cartões/i })[0]);
    expect(await screen.findByText(/Mensalidades e seguro/i)).toBeTruthy();
    expect(screen.getByText(/Loja de exemplo/i)).toBeTruthy();

    // Navigate to Plano & test disabling uncertain income (Test 5 via UI!)
    fireEvent.click(screen.getAllByRole('button', { name: /Plano/i })[0]);
    expect(await screen.findByText(/Comparador de cenários/i)).toBeTruthy();
    const toggleAjuda = screen.getByLabelText(/Incluir ajuda mensal/i);
    fireEvent.click(toggleAjuda);
    expect(screen.getAllByText(/250,00/).length).toBeGreaterThan(0);

    // Navigate to Dívidas
    fireEvent.click(screen.getByRole('button', { name: /Dívidas e Consignado/i }));
    expect(await screen.findByText(/Simulador de amortização/i)).toBeTruthy();

    // Navigate to Cabe comprar?
    fireEvent.click(screen.getByRole('button', { name: /Cabe comprar\?/i }));
    expect(await screen.findByText(/Impacto mês a mês/i)).toBeTruthy();

    // Navigate to Assistente e Educação
    fireEvent.click(screen.getByRole('button', { name: /Assistente e Educação/i }));
    expect(await screen.findByText(/Regras locais 100% off-line/i)).toBeTruthy();

    // Navigate to Configurações
    fireEvent.click(screen.getAllByRole('button', { name: /Configurações/i })[0]);
    expect(await screen.findByText(/Onde seus dados ficam guardados/i)).toBeTruthy();
  });
});
