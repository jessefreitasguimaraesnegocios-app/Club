# Avisos financeiros dos clubes

No projeto Club da Vercel, configure as variáveis abaixo em Production. Guarde os tokens como Sensitive. Publique novamente para aplicar mudanças. Cada canal funciona de forma independente.

| Variável | Valor |
| --- | --- |
| RESEND_API_KEY | Chave de envio do Resend |
| BILLING_EMAIL_FROM | Remetente do domínio verificado no Resend |
| WHATSAPP_PHONE_ID | Identificador do número da WhatsApp Cloud API, apenas dígitos |
| WHATSAPP_TOKEN | Token com permissão de envio para esse número |
| WHATSAPP_GRAPH_VERSION | Versão da Graph API habilitada para o aplicativo, no formato vNN.0 |
| WHATSAPP_TEMPLATE | Nome do modelo aprovado em português do Brasil, por exemplo clube_mensalidade |

O segredo interno CRON_SECRET já foi sincronizado com club_billing_cron no Supabase Vault. Para trocar esse segredo, atualize os dois lados e faça um novo deploy.

## Modelo do WhatsApp

Cadastre na Meta um modelo de utilidade em pt_BR com cinco parâmetros posicionais no corpo, sem cabeçalho ou botão dinâmico.

> Olá, {{1}}! A mensalidade do plano {{2}} {{3}}. Vencimento em {{4}}. Valor do plano {{5}}. Confira a cobrança na InfinitePay. Se já pagou, aguarde a baixa e não pague novamente. Pendências vencidas suspendem novas reservas até a confirmação. Consulte https://club-pi.vercel.app/#/admin/billing para acompanhar.

Use como exemplos, na ordem, Clube Exemplo, Reserve Prime, vence em 3 dias, 25/12/2026 e R$ 599,99. A terceira variável também pode ser “vence hoje”, “venceu há 1 dia” ou “venceu há 7 dias”.

## Operação

1. Entre como administrador geral em [Mensalidades](https://club-pi.vercel.app/#/admin/billing), selecione um clube e cadastre os contatos financeiros autorizados. Use DDI no WhatsApp. Deixe o canal em branco para desativá-lo.
2. Confira a data de início do vínculo e os vencimentos com a InfinitePay. A rotina considera clubes ativos com vínculo em andamento. Registre os pagamentos no painel antes das 9h para evitar avisos sobre pagamentos ainda sem baixa.
3. Confira o histórico na mesma tela. Aceitação pelo provedor não garante entrega. Consulte o provedor em caso de recusa ou resposta incerta antes de qualquer reenvio manual. As próximas datas continuam independentes.

O Supabase inicia o processamento às 12h UTC (9h de Brasília). Até 15 lotes de 20 avisos podem ser processados, um lote por minuto. A rotina consulta o ciclo novamente antes do envio, ignora os canais sem credenciais e não repete tentativas registradas para a mesma assinatura, vencimento, prazo e canal. Não há envio retroativo de datas perdidas. Os avisos não movimentam dinheiro nem criam outra assinatura.

Consulte a [coleção oficial da Meta](https://www.postman.com/meta/whatsapp-business-platform/request/o65u5m5/send-message-template-text) e a [documentação do Resend](https://resend.com/docs/api-reference/emails/send-email).
