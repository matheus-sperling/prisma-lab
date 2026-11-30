<script setup lang="ts">
import { FONTE_CARTEIRA } from '#shared/dados/carteira'

const secoes = [
  { id: 'universo', rotulo: 'Universo da pesquisa' },
  { id: 'sinais', rotulo: 'Dados e sinais' },
  { id: 'backtests', rotulo: 'Testes históricos' },
  { id: 'execucao', rotulo: 'Execução e atribuição' },
  { id: 'reproducao', rotulo: 'Reprodução e exportação' },
]
</script>

<template>
  <TituloPagina titulo="Metodologia" descricao="Consulte os critérios da seleção, a formação dos sinais e as hipóteses usadas nos testes.">
    <span class="etiqueta">Motor 1.0.0</span>
  </TituloPagina>
  <div class="detalhe-disposicao">
    <NavegacaoSecoes :secoes="secoes" />
    <article class="metodologia painel">
      <section id="universo">
        <h2>Universo da pesquisa</h2>
        <p>A carteira contém exatamente as 40 moedas da seleção final da planilha, cotadas em USDT na Binance Spot. A classificação original usa volume acumulado multiplicado pelas aparições no top 40, dividido por sete, entre 26/09 e 02/10/2026. Stablecoins permanecem na seleção.</p>
        <h3>Composição fixa</h3>
        <p>A versão {{ FONTE_CARTEIRA.versao }} é preservada durante os experimentos. Indisponibilidade de negociação fica identificada. O sistema não substitui moedas para melhorar retrospectivamente o desempenho.</p>
        <a :href="`https://docs.google.com/spreadsheets/d/${FONTE_CARTEIRA.idPlanilha}/edit#gid=170850356`" target="_blank" rel="noopener noreferrer" class="link-texto">
          Consultar planilha de origem <UIcon name="i-lucide-external-link" aria-hidden="true" />
        </a>
      </section>
      <section id="sinais">
        <h2>Dados e formação dos sinais</h2>
        <p>O gráfico e os indicadores usam dados públicos da Binance Spot. A cotação e a vela em formação são atualizadas por WebSocket no navegador. As decisões de estratégia usam somente velas fechadas nos intervalos de 1h, 4h ou 1 dia.</p>
        <ul>
          <li>As velas seguem os fechamentos UTC da Binance. A interface exibe horários em America/Cuiaba.</li>
          <li>Médias exponenciais começam pela média simples do período. RSI usa suavização de Wilder. Bollinger usa desvio padrão populacional.</li>
          <li>Dados anteriores ao período do experimento são usados para aquecer os indicadores, sem gerar operações dentro desse aquecimento.</li>
          <li>As condições de saída têm prioridade. Cada experimento mantém no máximo uma posição por moeda.</li>
        </ul>
        <h3>Spot e Demo</h3>
        <p>As ordens são enviadas exclusivamente à Binance Spot Demo. Os preços e as taxas efetivamente executados vêm dessa conta e podem diferir das hipóteses do backtest. O gráfico distingue cotação de mercado, ordens pendentes e execuções confirmadas.</p>
      </section>
      <section id="backtests">
        <h2>Testes históricos</h2>
        <p>O sinal calculado no fechamento de uma vela é executado, na simulação, na abertura da próxima vela consecutiva. Isso impede usar dados futuros para decidir uma operação. Lacunas não são preenchidas com preços inventados.</p>
        <ul>
          <li>O orçamento inicial é dividido igualmente entre as 40 moedas. Cada parcela mantém seu próprio caixa e sua posição. Não há redistribuição automática de capital entre moedas.</li>
          <li>Taxas e slippage são parâmetros explícitos. O padrão é 0,10% por execução e 0,05% de slippage, editáveis antes do teste.</li>
          <li>O benchmark compra e mantém a mesma carteira, com o mesmo capital e custo inicial.</li>
          <li>Posições abertas ao fim são avaliadas pelo último fechamento. Taxas de uma venda futura não são antecipadas no patrimônio.</li>
          <li>Ativos sem dados suficientes mantêm sua parcela em caixa e recebem observação de cobertura.</li>
        </ul>
        <h3>Período e seleção</h3>
        <p>As operações do backtest começam a partir de 03/10/2026, após o período usado para selecionar a carteira. Cada teste aceita até 180 dias. Essa separação reduz o uso da informação de seleção na avaliação de períodos anteriores.</p>
        <h3>Métricas</h3>
        <p>Retorno líquido é a variação do patrimônio sobre o capital inicial. Drawdown máximo mede a maior queda a partir de um pico. Taxa de acerto considera operações encerradas com lucro. Fator de lucro divide o lucro agregado pelo prejuízo agregado, ficando indefinido quando não há perdas.</p>
      </section>
      <section id="execucao">
        <h2>Execução e atribuição</h2>
        <p>Vários experimentos podem operar na mesma conta demo. O livro interno separa caixa, quantidade, custo e resultado por experimento e moeda. Uma estratégia não vende uma posição pertencente a outro teste.</p>
        <ul>
          <li>O capital é reservado em transação no banco, respeitando o saldo livre da conta e as reservas já existentes.</li>
          <li>Ordens passam pelos filtros de quantidade, precisão e valor mínimo vigentes na Binance Demo.</li>
          <li>Execuções parciais e taxas são registradas por negócio. Uma ordem com resposta incerta é consultada antes de qualquer outra tentativa.</li>
          <li>Taxas em um terceiro ativo geram revisão do experimento para preservar a atribuição de custos.</li>
          <li>Intervenções manuais ficam identificadas no histórico e no experimento.</li>
          <li>Saídas são avaliadas no fechamento das velas. Esta versão não usa stops executados entre esses fechamentos.</li>
        </ul>
        <h3>Cadência de processamento</h3>
        <p>O agendador chama o backend a cada 15 minutos. Sinais com mais de 15 minutos de atraso são registrados sem abrir uma operação retroativa. O gráfico de mercado recebe cotações continuamente, de forma independente dessa cadência.</p>
      </section>
      <section id="reproducao">
        <h2>Reprodução e exportação</h2>
        <p>Cada teste guarda uma cópia da estratégia, os parâmetros, a versão do motor, a carteira e um hash SHA-256 dos dados. As páginas de resultados oferecem operações em CSV, resultado completo em JSON e exportação dos dados de entrada.</p>
        <p>O cache de mercado é descartável e tem retenção de sete dias. Se os dados precisarem ser consultados novamente na Binance, a exportação informa se o novo hash corresponde ao original. Guarde os arquivos exportados junto aos materiais do TCC.</p>
        <ul class="metodologia-links">
          <li><a href="https://developers.binance.com/en/docs/products/spot/demo-mode/general-info" target="_blank" rel="noopener noreferrer" class="link-texto">API Spot Demo <UIcon name="i-lucide-external-link" aria-hidden="true" /></a></li>
          <li><a href="https://developers.binance.com/en/docs/products/spot/web-socket-streams" target="_blank" rel="noopener noreferrer" class="link-texto">Dados por WebSocket <UIcon name="i-lucide-external-link" aria-hidden="true" /></a></li>
          <li><a href="https://developers.binance.com/en/docs/products/spot/filters" target="_blank" rel="noopener noreferrer" class="link-texto">Regras de negociação <UIcon name="i-lucide-external-link" aria-hidden="true" /></a></li>
        </ul>
      </section>
    </article>
  </div>
</template>

<style scoped>
/* Documento de leitura: uma superfície só, seções numeradas e coluna confortável (~68ch). */
.metodologia { grid-column: 1; grid-row: 1; min-width: 0; padding: .5rem clamp(1.25rem, 3vw, 2.5rem) 1rem; counter-reset: section; }
.metodologia section { max-width: 68ch; padding: 1.75rem 0 1.9rem; counter-increment: section; }
.metodologia section + section { border-top: 1px solid var(--linha-suave); }
.metodologia h2 { display: flex; align-items: baseline; gap: .8rem; margin-bottom: .85rem; font-size: 1.375rem; letter-spacing: -.025em; }
.metodologia h2::before {
  content: counter(section, decimal-leading-zero);
  color: var(--destaque);
  font-family: var(--fonte-mono);
  font-size: .8125rem;
  font-weight: 500;
  letter-spacing: 0;
}
.metodologia h3 {
  margin: 1.5rem 0 .45rem;
  color: var(--texto);
  font-size: .75rem;
  font-weight: 600;
  letter-spacing: .08em;
  text-transform: uppercase;
}
.metodologia p, .metodologia li { color: var(--texto-suave); line-height: 1.75; }
.metodologia p + p { margin-top: .8rem; }
.metodologia ul:not(.metodologia-links) { display: grid; gap: .55rem; margin: 1rem 0; }
.metodologia ul:not(.metodologia-links) li { position: relative; padding-inline-start: 1.2rem; }
.metodologia ul:not(.metodologia-links) li::before {
  position: absolute;
  inset: .72em auto auto .2rem;
  width: .3rem;
  height: .3rem;
  border-radius: 50%;
  content: '';
  background: var(--destaque);
  box-shadow: 0 0 8px rgb(var(--destaque-rgb) / .6);
}
.metodologia-links { display: flex; flex-wrap: wrap; gap: 0 1.25rem; margin-top: .5rem; }
@media (max-width: 48rem) { .metodologia { grid-row: 2; } }
</style>
