# Política de privacidade

Esta é uma tradução para sua conveniência. A [versão em inglês](../PRIVACY.md) é a vinculativa.

Versão 5 · Última atualização: 13 de dezembro de 2026

Esta política explica o que acontece com os seus dados pessoais quando você usa o GameMate. Ela foi escrita para atender ao Regulamento Geral sobre a Proteção de Dados da UE (RGPD), à lei alemã de proteção de dados em telecomunicações e serviços digitais (TDDDG) e à Lei de Proteção de Dados Pessoais do Reino da Arábia Saudita (PDPL).

## 1. Quem é o responsável

**Omar Abulebda**, o fornecedor do GameMate.
E-mail: [TSCKey1@outlook.com](mailto:TSCKey1@outlook.com)

## 2. Em resumo

- O GameMate roda no seu PC. **Não recebemos, coletamos nem armazenamos nenhum dos seus dados.** Não há servidor do GameMate, conta, publicidade, análise nem rastreamento. A única exceção é o que você mesmo nos envia por e-mail.
- Tudo o que o GameMate guarda fica no seu PC, na sua pasta de usuário do Windows.
- O GameMate só se conecta a serviços de outras empresas quando você usa um recurso que precisa deles. Os recursos que enviam seus dados para outro lugar (Google Gemini, OpenAI, OpenRouter, pesquisa na web, consultas on-line, busca das wikis dos seus jogos) ficam **desativados até que você os ative**, e você pode desativá-los a qualquer momento. Você pode ativar a busca dos seus jogos e as consultas on-line na tela que o GameMate mostra depois que você aceita os Termos de uso, ou qualquer um desses recursos mais tarde em **Configurações**.
- **Apagar meus dados** em **Configurações → Privacidade e aspectos legais** remove tudo o que o GameMate guardou no seu PC.

## 3. O que o GameMate guarda no seu PC

O GameMate guarda o seguinte na pasta dele no seu perfil de usuário do Windows, que só a sua conta do Windows pode ler. Guardar isso é necessário para oferecer os recursos que você usa (§ 25 (2) n.º 2 TDDDG).

| O quê                                                                                                                                                | Por quê                                                                      | Por quanto tempo                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Suas configurações, inclusive quando você aceitou estes documentos e deu cada consentimento                                                          | Para lembrar suas escolhas e como registro dos seus consentimentos           | Até você mudá-las ou apagar seus dados                                                          |
| Suas chaves de API para IAs on-line (Gemini, OpenAI, OpenRouter), se você adicionar alguma, criptografadas pelo Windows                              | Para usar essas IAs                                                          | Até você removê-las, retirar seu consentimento para essa IA ou apagar seus dados                |
| Modelos de IA, modelos de fala e vozes que você baixou                                                                                               | Para rodar a IA no seu PC                                                    | Até você removê-los ou apagar seus dados                                                        |
| Jogos encontrados ou adicionados: nome, pasta ou programa, endereço da wiki                                                                          | Para ajudar no jogo que você está jogando                                    | Até você retirar esse consentimento ou apagar seus dados                                        |
| Notícias e notas de patch oficiais que o GameMate leu (páginas de sites de jogos, nada sobre você)                                                   | Para responder perguntas sobre o jogo, como o último patch, também off-line  | Até 60 dias; apagadas em Configurações → IA e on-line ou com os seus dados                      |
| Índice dos arquivos de mods do seu modpack (os nomes, receitas e páginas de guia dos seus mods, nada sobre você)                                     | Para responder com exatidão a perguntas sobre o seu modpack, também off-line | Até você apagá-lo em Configurações → Jogos ou com os seus dados; no máximo cerca de 400 MB      |
| Dados de atualização: quando o GameMate procurou pela última vez, o aviso de atualização que você fechou e uma atualização baixada até ser instalada | Para avisar você sobre uma nova versão uma única vez, e instalá-la           | Até a próxima busca ou até a atualização ser instalada; os dados são apagados com os seus dados |
| Um registro do que o GameMate fez (por exemplo, iniciar a IA ou procurar atualizações), sem suas perguntas ou respostas                              | Para encontrar e corrigir problemas                                          | Cerca de 1 MB; as entradas mais antigas são sobrescritas; apagado com seus dados                |
| Seus nomes nos jogos, se você os informar                                                                                                            | Para reconhecer suas próprias linhas no feed de abates de um jogo            | Até você alterá-los ou apagar seus dados                                                        |

Suas conversas, capturas de tela, gravações de voz e o que o companheiro percebeu ficam **somente na memória** e somem quando você fecha o chat, desliga o companheiro ou sai do GameMate. Capturas de tela e gravações de voz nunca são salvas no disco.

## 4. O que o GameMate faz no seu PC

- **Sua tela** só é capturada quando você envia uma pergunta com captura de tela, pressiona o atalho do jogo com as capturas ativadas ou enquanto o companheiro estiver configurado para observar seu jogo. Você escolhe isso no aplicativo; o companheiro vem desativado.
- **O texto na tela do seu jogo:** no Hollow Knight: Silksong, o companheiro lê os nomes de chefes e de áreas na sua tela com o reconhecimento de texto do próprio Windows e lê a configuração de idioma do jogo no arquivo de registro do próprio jogo. No Rocket League, ele lê da mesma forma o placar e os avisos do jogo (como "Epic Save"). Com o leitor do feed de abates baixado, ele lê com ele o feed de abates e os banners do VALORANT e do Apex Legends, incluindo os nomes que aparecem neles. Tudo isso acontece somente no seu PC, e as capturas de tela ficam na memória, como descrito acima.
- **Os dados de partida do próprio jogo:** se você ativar a Stats API do Rocket League no arquivo de configurações do jogo, o GameMate recebe os dados da partida do jogo (como nomes dos jogadores, gols, defesas e o relógio) por uma conexão somente no seu PC. Ele nunca envia nada ao jogo, e os dados ficam na memória como o restante do que o companheiro percebeu.
- **Seu microfone** só é usado enquanto a entrada de voz está ativada e você pressiona o atalho de voz ou 🎤. Sua fala é transformada em texto no seu PC.
- **Leitura em voz alta:** a voz natural que você baixou (Kokoro ou Supertonic) transforma as respostas e os comentários em fala no seu PC. Para o Kokoro, o eSpeak NG, que vem com o GameMate, determina a pronúncia, também no seu PC. Nenhum texto é enviado para lugar nenhum para ser lido em voz alta.
- **O modelo de IA** que roda no seu PC (o motor do próprio GameMate, que é instalado com ele, ou o Ollama, se você usá-lo) recebe suas perguntas e capturas de tela somente no seu PC.

## 5. Recursos opcionais que precisam do seu consentimento

Estes recursos ficam desativados até que você os ative. Ativar um deles é o seu consentimento ao que está descrito aqui (art. 6 (1) (a) RGPD, § 25 (1) TDDDG, PDPL). Você pode retirar cada consentimento a qualquer momento desativando o recurso; isso interrompe o recurso e não afeta nada do que foi feito antes. Você também pode ativar a busca dos seus jogos e as consultas on-line na tela que o GameMate mostra depois que você aceita os Termos de uso.

### Encontrar seus jogos (Configurações → Jogos)

O GameMate lê as listas de jogos do Steam, Epic Games, Battle.net e Riot no seu PC, suas pastas de modpacks do CurseForge e o nome do programa em primeiro plano. Isso fica no seu PC. Para encontrar a wiki de cada jogo, **somente o nome do jogo** é enviado ao wiki.gg e ao Fandom. Retirar esse consentimento também apaga a lista de jogos que o GameMate encontrou.

Para o modpack de Minecraft que você usa, o GameMate também lê os arquivos dos mods dele (os nomes, receitas e livros de guia que eles contêm) e os scripts de receitas e datapacks, para que as respostas sejam exatas para o seu pack. Isso também fica no seu PC; você pode desativar em **Configurações → Jogos**. Ele também lê os arquivos do próprio pack: as missões, os textos, as páginas de guia e as definições (de personagens, por exemplo), os nomes dados pelos scripts e os nomes nos arquivos de configuração, mas nunca o valor de uma configuração. Os scripts são apenas lidos como texto, nunca executados.

### Consultas on-line (Configurações → IA e on-line)

Quando uma pergunta é sobre algo em um jogo, o GameMate envia **o tema** (por exemplo, "Ender Dragon") à wiki desse jogo (como minecraft.wiki, uma wiki do Fandom ou uma wiki do wiki.gg) e, para mods de Minecraft, o nome do mod ao Modrinth, e baixa o texto da página e as imagens que mostra a você. A sua pergunta em si não é enviada. No Hollow Knight: Silksong, o GameMate também consulta a wiki do jogo para obter suas listas de chefes e áreas, a fim de reconhecer os nomes na sua tela; nada sobre você é enviado.

Para uma pergunta sobre algo de um mod de Minecraft, o GameMate também envia o tema à wiki própria desse mod, se houver (por exemplo, a Create Wiki no Fandom), ou, se não houver, à Feed The Beast Wiki (ftbwiki.org). Para ligar os mods do seu pack às páginas deles no Modrinth, ele envia ao Modrinth, uma vez por pack, as impressões digitais (somas de verificação SHA-1) dos seus arquivos de mods: elas só dizem quais arquivos de mods você tem. Quando nada nos arquivos do pack corresponde a uma pergunta que procura algo, o nome procurado também é enviado à Feed The Beast Wiki e ao Modrinth.

Quando você pergunta sobre um jogo, o GameMate também baixa, além da wiki, as páginas de notícias oficiais do jogo: o site, o blog ou o registro de mudanças do próprio estúdio e os anúncios do jogo na Steam (store.steampowered.com). Só a página é pedida; nada da sua pergunta é enviado. Como qualquer site, esses sites veem o seu endereço IP e o tratam de acordo com as próprias políticas de privacidade. Você pode desativar esta parte separadamente em **Configurações → IA e on-line**.

### Pesquisa na web sem o Gemini (Configurações → IA e on-line)

Se você ativar **Pesquisar na web sem o Gemini**, o GameMate envia ao DuckDuckGo (html.duckduckgo.com), sem conta, uma pesquisa curta feita com as palavras-chave da sua pergunta e o nome do jogo, e lê algumas das páginas encontradas: só de sites revisados para isso (como wikis de jogos e os sites oficiais dos jogos), e só as páginas que o robots.txt deles permite. Esses sites recebem apenas o endereço da página. Os resultados e as páginas ficam algumas horas na memória e não são salvos. O DuckDuckGo e esses sites veem o seu endereço IP e o tratam de acordo com as próprias políticas de privacidade. Fica desativada até você ativar. Em um modpack de Minecraft, as pesquisas, com ou sem o Gemini, citam o pack em vez do jogo. O nome de um pack que você mesmo montou com o CurseForge não é enviado. Se você também usa a pesquisa na web com o Google descrita abaixo, o DuckDuckGo só é consultado quando o Google não consegue responder.

### Pesquisa na web (Configurações → IA e on-line)

Disponível apenas enquanto o Gemini estiver ativado, e então também para respostas de outra IA. Para perguntas sobre o que está em alta (o meta, patches, temporadas) ou o que os jogadores recomendam, e quando a wiki não tem resposta, o GameMate ou a IA monta uma curta **consulta de pesquisa** com as palavras-chave da sua pergunta e o nome do jogo (por exemplo, "Overwatch characters currently meta"), e o GameMate envia somente essa consulta ao Google pela API do Gemini, com a sua chave de API. Sua conversa, capturas de tela e outras perguntas não são enviadas junto. O Google pesquisa na web (inclusive em fóruns como o Reddit) e devolve um resumo, as páginas que usou e suas sugestões de pesquisa, que o GameMate mostra com a resposta. O Google processa a consulta de acordo com os termos da API do Gemini e com a sua política de privacidade (veja Google Gemini abaixo). As pesquisas contam para a cota gratuita do Google Search da sua chave de API; se o faturamento estiver ativado para a sua chave, o Google pode cobrar as pesquisas além dela.

### IAs on-line (Configurações → IA e on-line)

O Google Gemini, a OpenAI e o OpenRouter têm cada um o próprio consentimento e a própria chave de API, e você pode usar qualquer um deles ou nenhum. Suas perguntas vão para a IA que você escolheu. Se ela estiver indisponível ou o limite dela tiver acabado, o GameMate pergunta à próxima IA on-line **que você também ativou**, na ordem que você definiu, e por último à IA do seu PC. Tarefas em “Neste PC” nunca vão para a internet. A IA que responde também recebe o nome do seu jogo ou modpack e o que o GameMate consultou para a sua pergunta.

### Google Gemini (Configurações → IA e on-line)

Quando o Gemini responde às suas perguntas ou acompanha seu jogo, o GameMate envia ao Google: suas perguntas, a conversa até ali, as capturas de tela que você anexa ou que o companheiro tira, o que o companheiro percebeu recentemente e a sua chave de API. O Google trata esses dados de acordo com os [Gemini API Additional Terms of Service](https://ai.google.dev/gemini-api/terms) e a [Política de Privacidade do Google](https://policies.google.com/privacy), como controlador independente. Dependendo da sua conta do Google, o Google pode usar esses dados para melhorar seus serviços. O Google exige que você tenha pelo menos 18 anos.

### OpenAI (Configurações → IA e on-line)

Quando a OpenAI responde às suas perguntas ou acompanha seu jogo, o GameMate envia a ela os mesmos tipos de dados descritos para o Gemini, com a sua chave de API da OpenAI. A OpenAI (OpenAI Ireland Ltd se você mora no Espaço Econômico Europeu ou na Suíça; caso contrário, OpenAI OpCo, LLC) os trata de acordo com o [Contrato de Serviços](https://openai.com/policies/services-agreement/) e a [Política de Privacidade](https://openai.com/policies/privacy-policy/) dela. Segundo a OpenAI, dados enviados com uma chave de API não são usados para treinar os modelos dela, a menos que você permita, e ficam guardados por até 30 dias para detectar abusos. A OpenAI exige que você tenha pelo menos 13 anos e, se tiver menos de 18, a permissão de um dos pais ou de um responsável.

### OpenRouter (Configurações → IA e on-line)

Quando o OpenRouter responde às suas perguntas ou acompanha seu jogo, o GameMate envia à OpenRouter, Inc. (EUA) os mesmos tipos de dados descritos para o Gemini, com a sua chave de API do OpenRouter. O OpenRouter os repassa à empresa que executa o modelo que você escolheu, que pode estar em qualquer país e os trata de acordo com as próprias condições. O GameMate pede ao OpenRouter que use só empresas que não coletam seus dados. O OpenRouter trata os dados de acordo com os [Termos de Serviço](https://openrouter.ai/terms) e a [Política de Privacidade](https://openrouter.ai/privacy) dele e diz que não guarda suas perguntas e respostas, a menos que você ative isso na sua conta do OpenRouter. O OpenRouter exige que você tenha pelo menos 18 anos.

## 6. Conexões que não são consentimentos opcionais

- **Os downloads que você inicia** (modelos de IA, modelos de fala e as vozes naturais Kokoro (cerca de 345 MB) e Supertonic (401 MB) do Hugging Face) se conectam a esses serviços quando você clica em **Baixar**, porque você os pediu (art. 6 (1) (b) RGPD). Marcar um download nessa tela e clicar em **Continuar** também o inicia. O GameMate baixa apenas dados (modelos e vozes), nunca programas, e verifica cada arquivo antes de usá-lo.
- **A busca por atualizações** pergunta ao GitHub qual é a versão mais recente do GameMate e as notas dela, logo depois de ele iniciar e a cada poucas horas. Uma nova versão só é baixada quando você clica em **Baixar**, ou sozinha se você ativar **Baixar atualizações automaticamente**, e é instalada quando você reinicia ou fecha o GameMate. Fazemos isso para entregar correções de segurança e melhorias (nosso interesse legítimo, art. 6 (1) (f) RGPD). Você pode desativar a busca em **Configurações → Sobre o GameMate**. O GameMate não procura atualizações antes de você aceitar os Termos de uso. Uma atualização só é instalada se corresponder à soma de verificação publicada com ela no GitHub. Na versão da Microsoft Store, a Store instala as atualizações e o GameMate não procura atualizações por conta própria.
- **Denunciar uma resposta ou escrever para nós:** **Denunciar esta resposta** abre no seu próprio programa de e-mail uma mensagem com a sua pergunta, a resposta, a IA que a escreveu e a versão do GameMate. Você pode alterá-la, e nada é enviado até você enviar. Então recebemos o seu endereço de e-mail e o que você escreveu, usamos isso só para tratar da sua mensagem (nosso interesse legítimo, art. 6 (1) (f) do GDPR) e apagamos quando terminar. O seu provedor de e-mail e o nosso (Microsoft Outlook) transmitem a mensagem.

Como qualquer conexão na internet, essas solicitações mostram ao serviço o seu endereço IP e informações técnicas básicas (como o nome e a versão do aplicativo). Nós nunca recebemos essas informações.

## 7. Quem recebe dados

Somente os serviços que você usa pelo GameMate, cada um como controlador independente, de acordo com a sua própria política de privacidade: Google (Gemini), OpenAI, OpenRouter e a empresa que executa o modelo que você escolher lá, as wikis de jogos que você consulta (por exemplo, Fandom, wiki.gg, minecraft.wiki), Modrinth, DuckDuckGo (se você ativar a pesquisa na web sem o Gemini), os sites de notícias oficiais dos jogos (como a Steam, da Valve), Hugging Face e GitHub (que pertence à Microsoft). Não vendemos nem compartilhamos seus dados com ninguém, porque nunca os temos.

## 8. Transferências para outros países

Alguns desses serviços têm sede, ou tratam dados, nos Estados Unidos ou em outros países fora da UE e fora da Arábia Saudita. Os dados só chegam a eles quando você usa o recurso que se conecta a eles. Para transferências a partir da UE, essas empresas se baseiam em garantias previstas no RGPD, como o EU-US Data Privacy Framework ou cláusulas contratuais-padrão. Se você mora na Arábia Saudita, usar esses recursos significa que os seus dados são transferidos para fora do Reino a seu pedido.

## 9. Seus direitos

Pelo RGPD, você tem direito de acessar seus dados (art. 15), de corrigi-los (art. 16), de apagá-los (art. 17), de limitar o tratamento (art. 18), de recebê-los em formato portátil (art. 20), de se opor ao tratamento baseado em interesses legítimos (art. 21) e de retirar qualquer consentimento a qualquer momento (art. 7 (3)). Pela PDPL, você tem direito de ser informado, de acessar seus dados e obter uma cópia, de corrigi-los, completá-los ou atualizá-los, de destruí-los e de retirar o seu consentimento.

Como tudo o que o GameMate guarda está no seu próprio PC, você pode exercer a maioria desses direitos diretamente no GameMate: ver e mudar suas escolhas nas Configurações, desativar recursos opcionais e usar **Apagar meus dados**. Para dados mantidos pelo Google, pela OpenAI, pelo OpenRouter, pelas wikis, pelo Hugging Face ou pelo GitHub, entre em contato com esses serviços. Para qualquer outra coisa, escreva para [TSCKey1@outlook.com](mailto:TSCKey1@outlook.com).

Desinstalar o GameMate remove o programa, mas mantém seus dados, para que estejam lá se você instalar o GameMate de novo. Para remover também seus dados, use **Apagar meus dados** antes de desinstalar, ou apague a pasta %APPDATA%\gamemate. Desinstalar a versão da Microsoft Store também remove os dados que ela guardou.

## 10. Reclamações

Você pode reclamar a uma autoridade de proteção de dados, em especial a do lugar onde você mora ou trabalha:

- **Na UE:** a sua autoridade nacional de proteção de dados ([lista das autoridades da UE](https://www.edpb.europa.eu/about-edpb/about-edpb/members_en)). Na Alemanha, é a autoridade de proteção de dados do seu estado.
- **Na Arábia Saudita:** a Saudi Data & AI Authority (SDAIA), que supervisiona a PDPL ([sdaia.gov.sa](https://sdaia.gov.sa)).

## 11. Crianças e adolescentes

O GameMate se destina a pessoas a partir de 16 anos, ou mais novas com a permissão de um dos pais ou de um responsável legal. O Gemini e o OpenRouter são só para pessoas a partir de 18 anos, como o Google e o OpenRouter exigem. A OpenAI é para pessoas a partir de 13 anos, com a permissão de um dos pais ou de um responsável se tiverem menos de 18. O GameMate não nos envia nada, então não recebemos dados de ninguém, nem de crianças.

## 12. Nenhuma decisão automatizada

O GameMate não toma decisões sobre você que tenham efeitos jurídicos ou efeitos igualmente significativos. A IA apenas responde às suas perguntas.

## 13. Mudanças nesta política

Se mudarmos esta política, a nova versão vem com uma atualização do GameMate, e o GameMate a mostra a você antes de continuar. Você sempre pode ler a versão atual em **Configurações → Privacidade e aspectos legais**.

## 14. Traduções

Esta política também está disponível em outros idiomas no GameMate. As traduções são para sua conveniência. Se uma tradução for diferente da versão em inglês, prevalece a versão em inglês.
