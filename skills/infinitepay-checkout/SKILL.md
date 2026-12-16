---
name: infinitepay-checkout
description: Integra e revisa o Checkout Integrado da InfinitePay em sites, lojas e reservas com Pix, crédito, links únicos, webhook e confirmação no servidor. Use quando o usuário pedir InfinitePay, Infinite Pay ou migrar um pagamento simulado para esse provedor.
---

# InfinitePay Checkout

1. Identifique framework, roteamento de retorno, backend, banco, autenticação, preços, estoque e destino de hospedagem. Localize a simulação e todos os caminhos que gravam pedidos como pagos. Preserve a arquitetura existente. Em hospedagem estática ou serverless use função e banco durável. SQLite local só serve em host único com volume persistente.
2. Confira o [contrato oficial](https://ajuda.infinitepay.io/pt-BR/articles/10766888-como-usar-o-checkout-integrado-da-infinitepay) e leia [o roteiro técnico](references/checkout.md). Confirme quem recebe por estabelecimento. Use segredos exclusivos por ambiente e lojista, sem copiar chaves ou IDs de outro projeto. Não peça chaves no chat. Se faltarem credenciais, prossiga com testes isolados e deixe a cobrança real bloqueada.
3. Implemente o pedido pendente, criação do link, redirecionamento, webhook, consulta de retorno e atualização do painel. Calcule valores no servidor. Use transações e unicidade para proteger pagamentos, estoque, agenda e efeitos posteriores. Em SPA com hash, capture a query antes do roteador.
4. Verifique titularidade e isolamento de dados. Mantenha identificadores de transação internos e não divulgue dados pessoais no retorno público. Separe o acesso administrativo das credenciais da adquirente. Nunca prometa split, tarifa, envio de e-mail ou estorno automático sem implementação e evidência.
5. Execute os cenários do roteiro, testes do projeto e build. Documente variáveis, URLs, implantação, diagnóstico e recuperação. Informe o que foi testado com simulação e o que depende de ativação. Só faça pagamento real com autorização explícita.
