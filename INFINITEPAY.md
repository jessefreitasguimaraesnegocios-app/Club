# InfinitePay no Clube Reserve

## Vercel

A função em `api/infinitepay/[action].js` usa um Vercel Blob privado conectado via BLOB_READ_WRITE_TOKEN. Defina PUBLIC_URL no ambiente de produção e configure os hashes SHA-256 em hexadecimal das chaves administrativas com sufixo _HASH. Use senhas distintas por clube. Cadastre as tags e os preços no ambiente de destino. A configuração local do SQLite não é transferida automaticamente. Separe os armazenamentos de produção e prévia.

## Servidor local

Use Node 22.19 ou mais recente em um servidor único com armazenamento persistente. Execute npm ci, npm run build e npm start. Encaminhe o domínio HTTPS inteiro à porta PORT (padrão 3000). Publicar apenas dist ou usar npm run preview deixa a API indisponível. Não publique o Vite de desenvolvimento.

## Configuração

Habilite o Checkout Integrado de cada conta e confira a InfiniteTag no painel da InfinitePay. Configure no servidor ou em .env.local na raiz, sem prefixo VITE_. Nunca envie chaves pelo chat ou pelo Git.

- PUBLIC_URL é a origem pública HTTPS, sem barra final, caminho ou hash.
- RECEIVER_TOKEN_1 protege o destino do Oasis Sabará Beach Club. RECEIVER_TOKEN_2 protege o destino da Reserva das Águas. Use valores aleatórios diferentes de pelo menos 32 caracteres. Entregue cada senha apenas ao responsável pelo respectivo clube.
- Em Área do Clube → Gestão de clubes → Editar → Recebimento pela InfinitePay, digite a senha de recebimento e consulte ou salve a InfiniteTag. A gravação é separada do formulário demonstrativo e vale no banco do ambiente atual. Confira a titularidade e repita a configuração em produção. A tag é validada localmente apenas quanto ao formato. Cada conta recebe sua venda sem split.
- INFINITEPAY_KEY_1 e INFINITEPAY_KEY_2 são opcionais. Se usadas, precisam corresponder à conta da respectiva InfiniteTag. Não troque de conta com cobranças pendentes sem reconciliar os links anteriores. A tag original é preservada em cada pedido.
- BOOKINGS_TOKEN_1 e BOOKINGS_TOKEN_2 são senhas independentes para a consulta em Administração → Reservas. Gere cada uma com node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))". Não use a chave da InfinitePay.
- BOOKINGS_DB é o caminho do arquivo SQLite em volume privado, fora de dist. Padrão bookings.sqlite. Use permissões restritas, backup e política de retenção dos dados pessoais. O Vite usa .env.dev.sqlite separado.

Reinicie após configurar. O catálogo em prices.mjs fornece os preços iniciais. Para alterar preços, edite o clube no painel e informe a chave de reservas correspondente. Os valores ficam no SQLite do ambiente. O cadastro e login demonstrativos não persistem alterações. Para incluir outro clube, publique também o ID em mockData.ts, tabela de preços e variáveis correspondentes. O resumo do painel usa dados demonstrativos.

## Operação

O recibo usa um cookie HttpOnly com validade de 24 horas. A compra e o retorno devem usar a mesma origem HTTPS e o mesmo navegador. Em outro dispositivo ou em pedidos anteriores à proteção por cookie, consulte a reserva no painel com o código. A confirmação por webhook independe do navegador. O servidor exige success e paid verdadeiros e confere o valor original e os identificadores devolvidos.

POST /api/infinitepay/checkout gera o link com a InfiniteTag do clube. Apenas com a chave opcional o servidor exige pagamento único, validade de 10 minutos e dispensa de endereço. Sem chave, a InfinitePay controla essas opções e pode permitir mais de um pagamento por link. O retorno para / consulta POST /api/infinitepay/status. POST /api/infinitepay/webhook deve estar acessível por HTTPS. Eventos de pagamento usam payment_check. A expiração é avaliada na consulta, sem bloqueio de vagas. Em falhas, compare o código com o pedido no painel da InfinitePay antes de repetir. Estornos e conciliação de reembolsos são manuais. Proteja o serviço com limites de requisições no proxy. Teste a volta e a entrega do webhook em ambiente controlado antes de abrir vendas.

npm test usa um provedor falso. Referência https://ajuda.infinitepay.io/pt-BR/articles/10766888-como-usar-o-checkout-integrado-da-infinitepay
O site coleta apenas data e quantidades. O cliente deve guardar o código da reserva. O QR Code aparece no checkout hospedado após a verificação de contato.
