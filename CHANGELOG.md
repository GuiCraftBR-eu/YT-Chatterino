# Changelog

## 2.5.14

- Keep public YouTube chat sessions separate from account cookies, and prefer original viewer text in the official API fallback.
- Bring the OBS dock to the front when reopening a tabbed panel, and recover floating docks that are outside all screens.

## 2.5.10

- Preload available channel and global emotes in the background with bounded concurrency.
- Improve 7TV animated emote loading with a still preview and more reliable connections.
- Share channel emotes within mixed chats while preserving each source's own emote priority.

## 2.5.9

- Find more live channel name variants across platforms while limiting concurrent lookups.
- Improve 7TV catalog recovery and support large emote sets, including explicit emotes returned by 7TV.

## 2.5.8

- Show native and third-party emotes in pinned messages, and display Twitch Hype Trains shared by the browser extension.
- Organize the channel menu and add recent subscription and support activity, with expandable gift groups when recipient details are available.
- Keep recent activity received while connected separately from ordinary chat history.

## 2.5.7

- Vote in Twitch, YouTube, and Kick polls through the browser extension. Place Twitch predictions with an explicit points amount and confirmation.
- Use supported moderation commands with Tab completion, and manage broadcaster roles on Twitch, YouTube, and Kick.
- Display Kick OG badges and retain the latest observed Kick poll results.
- Improve browser-bridge routing, duplicate-action protection, and handling of unconfirmed results.

## 2.5.6

- Enquetes gratuitas da Twitch podem ser respondidas no aplicativo por meio da extensão do navegador; apostas continuam na Twitch.
- Revisão de mensagens retidas pelo AutoMod e edição dos modos de chat da Twitch, com as permissões necessárias.
- Moderação fora do beta, mensagens apagadas nas configurações de moderação, opacidade do overlay ajustável e correção do botão de fechar abas.
- Atualizações automáticas do painel OBS no Windows e pacotes Flatpak para o aplicativo e o painel OBS no Linux.

## 2.5.5

- Modo de moderação beta com ações e ícones configuráveis para canais autorizados.
- Janelas de chat separadas, sobreposição com opacidade ajustável e links nas mensagens fixadas.
- Sugestões opcionais de canais semelhantes ao vivo em outras plataformas.
- Abas inativas mais compactas e plugin do OBS para Arch Linux.
- README reorganizado em português brasileiro.

## 2.5.4

- Plugin para OBS Studio 33 ou mais recente no Windows: um painel misto com as contas conectadas separadamente ao OBS.
- A extensão do navegador se conecta ao aplicativo e ao painel do OBS ao mesmo tempo.
- O botão de fechar aparece apenas na aba selecionada.
- O plugin é atualizado manualmente; o aplicativo independente mantém seu atualizador.

## 2.5.3

- Indicadores ao vivo mais discretos e marcas de mensagens destacadas na barra de rolagem.
- Clique direito seleciona o canal de uma mensagem em chats misturados; no YouTube, também menciona o autor sem duplicar o `@`. Ctrl+clique direito abre o menu.
- Emotes de Bits da Twitch, novas tentativas para emotes e distintivos e prévia do título mais estável.
- A extensão sincroniza ao abrir o menu de adicionar chats e ao conectar um chat; correção de falha ao fechar o app com a extensão conectada.

## 2.5.2

- Indicadores vermelhos nas abas e nos ícones de canais ao vivo.
- A extensão compartilha painéis visíveis da Twitch, inclusive mensagens fixadas, enquetes e apostas, com o chat correspondente.
- Os botões de participação abrem o painel da Twitch no navegador; votos e apostas são concluídos na própria Twitch.

## 2.5.1

- Lives abertas no navegador aparecem no botão +, com sugestões opcionais para misturar canais de nomes parecidos.
- F5 recarrega emotes dos canais no painel atual; Ctrl+F5 continua reconectando chats.
- Extensão passa a se chamar YT-Chatterino.

## 2.5.0

- VODs detectadas podem ser abertas e reabertas pelo botão +, sem criar abas automaticamente.
- Inscrições e presentes reconhecidos no replay da Twitch aparecem como alertas, com limites das informações fornecidas pela plataforma.
- Extensão do Firefox assinada, com suporte a atualizações futuras; o replay sai da fase beta.

## 2.4.9

- Replay de VOD em abas e chats misturados, com detecção automática no navegador e sem códigos de conexão.
- Carregamento dos distintivos globais e do canal em VODs da Twitch.
- Sincronização independente de cada vídeo, incluindo pausa e saltos, mantendo os replays somente para leitura.

## 2.4.8

- Replay de chat de VOD da Twitch, YouTube e Kick em beta, sincronizado com o navegador por uma extensão local.
- Oculta datas de seguimento indisponíveis e padroniza o tamanho e alinhamento dos ícones de notificações.

## 2.2.4

- Corrige reconexões repetidas e deixa o chat ao vivo independente do carregamento do histórico da Twitch.
- Reúne e organiza o histórico disponível de todos os canais em chats mistos, com nova tentativa após falhas.
- Recupera os próprios emblemas da Twitch a partir do estado do usuário em cada canal.
- Exibe o ícone do canal e mostra opções de edição e moderação conforme os cargos identificados.

## 2.2.3

- Mostra duração e permite escolher os campos do cabeçalho; títulos longos são exibidos em várias linhas.
- Mostra avisos reconhecidos de inscrições, membros e recompensas e permite destacá-los.
- Acrescenta mensagens fixadas e enquetes quando o serviço e as permissões da conta disponibilizam os dados.
- Permite mostrar mensagens recebidas antes da exclusão com opacidade reduzida.

## 2.2.2

- Mostra os ícones dos canais nos chats mistos, com prévia ao passar o mouse.
- Permite abrir o histórico de usuários mencionados e navegar pelas mensagens enviadas.
- Mantém a janela de emotes aberta e bloqueia a digitação enquanto uma mensagem é enviada.

## 2.2.1

- Mantém a cor de fundo junto da mensagem e corrige a posição das linhas.
- Melhora o carregamento e a prévia dos emblemas.
- Organiza os títulos nos chats mistos e permite copiar o link da transmissão.

## 2.2.0

- Mostra sugestões de usuários e emotes enquanto você digita, com preenchimento por Tab.
- Adiciona um guia ilustrado, passo a passo, para conectar uma conta do YouTube.

## 2.1.4

- Mostra a prévia do emote imediatamente ao passar o mouse.
- Organiza o tutorial em assuntos navegáveis, mantendo as instruções de conexão.
- Ajusta o visual e a compactação da barra de abas e seus controles.

## 2.1.3

- Corrige a prévia de emotes ao passar o mouse.
- Mostra um selo azul com marca de verificação para usuários verificados do YouTube.
- Organiza as configurações em grupos, com navegação e visual atualizados.

## 2.1.2

- Mostra nome, prévia e provedor do emote ao passar o mouse.
- Oferece, por chat e com autorização explícita, a leitura alternativa pela API oficial quando o YouTube limita o acesso via site.
- Coordena tentativas dos chats em caso de HTTP 429, evitando solicitações repetidas durante o bloqueio.

## 2.1.1

- Explica a inclusão obrigatória de usuários de teste para apps OAuth em teste e trata recusas de login.
- Destaca campos em foco, abas sob o ponteiro e estados de botões; os botões principais mostram seus atalhos.
- A busca global aguarda a digitação, encontra a aba correta após reordenação e avisa quando a mensagem já saiu do histórico.
- Adiciona botões para limpar as buscas de mensagens e configurações.
- Ao receber HTTP 429 do YouTube, informa o bloqueio com clareza e aguarda dois minutos para tentar novamente.

## 2.1.0

- Remove a linha de base das abas e o contorno claro da janela no Windows.
- Organiza o menu dos painéis em ações do canal, pesquisa, filtros/histórico e layout.
- Corrige os nomes antigos de emotes da Twitch e separa os catálogos de inscritos, canal e globais; melhora a leitura dos nomes no seletor.
- Mostra o estado das contas e das permissões já concedidas. Atualizar emotes de inscritos reutiliza o acesso salvo.
- Clique direito prepara uma resposta na Twitch; Ctrl + clique direito mantém o menu de ações. Nada é enviado sem Enter ou Enviar.
- Adiciona rolagem automática com o botão do meio e velocidade da roda configurável, com padrão de 2×.
- Evita recriar recursos de imagens estáticas em cada repintura e aguarda as contas salvas antes de conectar a Twitch.
- Amplia a regressão de recursos e publica um benchmark reproduzível da 1.3.0 contra a 2.1.0.
- Mantém o README principal e as notas de versão em português brasileiro.

## 2.0.2

- Preserve Windows .lnk shortcut files during native updates while continuing to reject filesystem symbolic links and junctions.
- Restart the original app when a validated update is rejected before the folder swap.
- Keep the settings sidebar synchronized with shortcuts and search results; support keyboard navigation between settings pages.
- Add settings navigation and real Windows shortcut preservation regression coverage.

## 2.0.1

- Corrected an empty update-state mutation in the toolbar. An up-to-date or invalid version now keeps Install disabled.
- Added a regression check for the complete toolbar-to-update-dialog path.

## 2.0.0

- Replaced the Python/Tk application with a native C++20/Qt 6 implementation on Windows and Arch Linux.
- Ported account storage, public YouTube reading, shared Twitch IRC, sending/moderation, metadata edits, emotes/badges/GIFs, saved channels, layouts, reply threads, user cards, search/filters/highlights, sounds, appearance, translations and automatic updates.
- Virtualized message layout, bounded the document/image caches, paused offscreen animations and batched Twitch live checks.
- Added paginated emote browsing, preserved Chatterino shortcuts, native window/icon metadata, update file-preservation and rollback tests.
- Preserved compatible 1.x settings and encrypted accounts. Source installs and old Arch packages need one manual native upgrade; Windows portable updates remain supported.

Earlier Python releases remain available through the repository's 1.x tags.
