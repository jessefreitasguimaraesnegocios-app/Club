# Roteiro técnico

## Criação

- Grave ID opaco e único, lojista, itens, valor inteiro em centavos, validade e estado. Valide preços, descontos, disponibilidade, data e quantidade contra dados confiáveis. Associe nova tentativa à mesma intenção enquanto válida.
- Base https://api.checkout.infinitepay.io com POST JSON e X-Api-Key somente no servidor. Em /links envie order_nsu, items com description, quantity e price, redirect_url e webhook_url HTTPS do ambiente. Para link individual use options.single_payment true e options.valid_until ISO UTC. Dez minutos é um exemplo configurável.
- Valide o protocolo e domínio da URL antes de redirecionar. Persista o link. Trate timeout ambíguo sem repetir a cobrança automaticamente.

## Confirmação

- Receba order_nsu, transaction_nsu e slug pelo retorno ou invoice_slug no webhook. Confirme o formato de evento da versão habilitada. Trate todos como entrada externa.
- Busque a conta pelo pedido local e consulte /payment_check com order_nsu, transaction_nsu e slug. Exija paid verdadeiro, ausência de falha e amount igual ao preço original. Confira identificadores quando devolvidos. Diferencie paid_amount com juros do preço da venda.
- Aplique a confirmação uma vez com restrição única da transação e atualização condicional. Responda 200 ao evento já processado. Em falha transitória permita reentrega. Não use o redirecionamento como prova. Para reembolso e cancelamento implemente reconciliação específica conforme contrato.
- Libere bloqueios de agenda vencidos e trate pagamento tardio sem duplicar vagas. Exiba pendência, expiração, falha recuperável e recibo. Não exponha segredos em logs, bundle ou tabelas públicas.

## Verificação isolada

Substitua a chamada externa por um cliente falso. Teste preço adulterado, conta ausente, slug inválido, URL externa maliciosa, retorno forjado, webhook duplicado e concorrente, transação reaproveitada, expiração e isolamento entre lojas. Verifique a persistência após reinício e o retorno sem sessão. Valide HTTPS, acesso ao webhook e habilitação do Checkout Integrado antes de declarar produção pronta.


## Checkout curto

Para eliminar formulários locais, vincule a reserva ao código, omita customer e address e defina require_delivery_address como false dentro de options. Para habilitar Pix envie payment_methods_enabled com ["credit_card","pix"]. Confira https://www.infinitepay.io/checkout-documentacao antes de prometer Pix exclusivo. Hoje o cartão permanece disponível e a página hospedada exige contato e verificação. O QR Code aparece ali. A API não entrega o código Pix ao site.
