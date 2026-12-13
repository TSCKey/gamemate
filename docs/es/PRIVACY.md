# Política de privacidad

Esta es una traducción para tu comodidad. La [versión en inglés](../PRIVACY.md) es la vinculante.

Versión 5 · Última actualización: 13 de diciembre de 2026

Esta política explica qué ocurre con tus datos personales cuando usas GameMate. Está redactada para cumplir el Reglamento General de Protección de Datos de la UE (RGPD), la ley alemana de protección de datos en telecomunicaciones y servicios digitales (TDDDG) y la Ley de Protección de Datos Personales del Reino de Arabia Saudí (PDPL).

## 1. Quién es el responsable

**Omar Abulebda**, el proveedor de GameMate.
Correo electrónico: [TSCKey1@outlook.com](mailto:TSCKey1@outlook.com)

## 2. En resumen

- GameMate se ejecuta en tu PC. **No recibimos, recopilamos ni almacenamos ninguno de tus datos.** No hay servidor de GameMate, ni cuenta, ni publicidad, ni analítica, ni seguimiento. La única excepción es lo que tú nos envíes por correo.
- Todo lo que GameMate guarda se queda en tu PC, en tu carpeta de usuario de Windows.
- GameMate solo se conecta a servicios de otras empresas cuando usas una función que los necesita. Las funciones que envían tus datos a otro lugar (Google Gemini, OpenAI, OpenRouter, búsqueda web, consultas en línea, búsqueda de las wikis de tus juegos) están **desactivadas hasta que las activas**, y puedes desactivarlas en cualquier momento. Puedes activar la búsqueda de tus juegos y las consultas en línea en la pantalla que GameMate muestra después de que aceptes las Condiciones de uso, o cualquiera de estas funciones más tarde en **Ajustes**.
- **Borrar mis datos** en **Ajustes → Privacidad y aspectos legales** elimina todo lo que GameMate guardó en tu PC.

## 3. Qué guarda GameMate en tu PC

GameMate guarda lo siguiente en su carpeta de tu perfil de usuario de Windows, que solo puede leer tu cuenta de Windows. Guardarlo es necesario para ofrecer las funciones que usas (§ 25 (2) n.º 2 TDDDG).

| Qué                                                                                                                                                      | Para qué                                                                             | Cuánto tiempo                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Tus ajustes, incluido cuándo aceptaste estos documentos y diste cada consentimiento                                                                      | Para recordar tus elecciones y como registro de tus consentimientos                  | Hasta que los cambies o borres tus datos                                                               |
| Tus claves de API para las IA en línea (Gemini, OpenAI, OpenRouter), si añades alguna, cifradas por Windows                                              | Para usar esas IA                                                                    | Hasta que las quites, retires tu consentimiento para esa IA o borres tus datos                         |
| Los modelos de IA, los modelos de voz y las voces que descargaste                                                                                        | Para ejecutar la IA en tu PC                                                         | Hasta que los quites o borres tus datos                                                                |
| Juegos encontrados o añadidos: nombre, carpeta o programa, dirección de la wiki                                                                          | Para ayudarte con el juego al que juegas                                             | Hasta que retires ese consentimiento o borres tus datos                                                |
| Noticias y notas de parche oficiales que GameMate leyó (páginas de sitios de juegos, nada sobre ti)                                                      | Para responder preguntas sobre el juego, como el último parche, también sin conexión | Hasta 60 días; se borran en Ajustes → IA y en línea o con tus datos                                    |
| Índice de los archivos de mods de tu modpack (los nombres, recetas y páginas de guía de tus mods, nada sobre ti)                                         | Para responder con exactitud a preguntas sobre tu modpack, también sin conexión      | Hasta que lo borres en Ajustes → Juegos o con tus datos; como mucho unos 400 MB                        |
| Datos de actualización: cuándo buscó GameMate por última vez, el aviso de actualización que cerraste y una actualización descargada hasta que se instala | Para avisarte de una nueva versión una sola vez, e instalarla                        | Hasta la siguiente búsqueda o hasta que se instala la actualización; los datos se borran con tus datos |
| Un registro de lo que hizo GameMate (por ejemplo, iniciar la IA o buscar actualizaciones), sin tus preguntas ni respuestas                               | Para encontrar y corregir problemas                                                  | Unos 1 MB; las entradas antiguas se sobrescriben; se borra con tus datos                               |
| Tus nombres en los juegos, si los introduces                                                                                                             | Para reconocer tus propias líneas en el registro de bajas de un juego                | Hasta que los cambies o borres tus datos                                                               |

Tus conversaciones, capturas de pantalla, grabaciones de voz y lo que el compañero notó se **guardan solo en memoria** y desaparecen cuando cierras el chat, apagas el compañero o sales de GameMate. Las capturas de pantalla y las grabaciones de voz nunca se guardan en el disco.

## 4. Qué hace GameMate en tu PC

- **Tu pantalla** solo se captura cuando envías una pregunta con una captura de pantalla, pulsas el atajo del juego con las capturas activadas, o mientras el compañero está configurado para observar tu juego. Tú lo eliges en la aplicación; el compañero está desactivado por defecto.
- **Texto en la pantalla de tu juego:** en Hollow Knight: Silksong, el compañero lee en tu pantalla los nombres de jefes y zonas con el reconocimiento de texto propio de Windows, y lee el idioma del juego en el archivo de registro del propio juego. En Rocket League lee del mismo modo el marcador y los avisos del juego (como "Epic Save"). Con el lector del registro de bajas descargado, lee con él el registro de bajas y los carteles de VALORANT y Apex Legends, incluidos los nombres que aparecen en ellos. Todo ello ocurre solo en tu PC, y las capturas de pantalla permanecen en la memoria, como se describe arriba.
- **Los datos de partida del propio juego:** si activas la Stats API de Rocket League en el archivo de configuración del juego, GameMate recibe los datos de la partida del juego (como los nombres de los jugadores, los goles, las paradas y el reloj) mediante una conexión solo en tu PC. Nunca envía nada al juego, y los datos permanecen en la memoria como el resto de lo que el compañero ha notado.
- **Tu micrófono** solo se usa mientras la entrada de voz está activada y pulsas el atajo de voz o 🎤. Tu voz se convierte en texto en tu PC.
- **Lectura en voz alta:** la voz natural que descargaste (Kokoro o Supertonic) convierte las respuestas y los comentarios en voz en tu PC. Para Kokoro, eSpeak NG, que se incluye con GameMate, determina la pronunciación, también en tu PC. No se envía ningún texto a ninguna parte para leerlo en voz alta.
- **El modelo de IA** que se ejecuta en tu PC (el motor propio de GameMate, que se instala con GameMate, u Ollama si lo usas) recibe tus preguntas y capturas solo en tu PC.

## 5. Funciones opcionales que necesitan tu consentimiento

Estas funciones están desactivadas hasta que las activas. Activar una supone tu consentimiento a lo que se describe aquí (art. 6 (1) (a) RGPD, § 25 (1) TDDDG, PDPL). Puedes retirar cada consentimiento en cualquier momento desactivando la función; esto detiene la función y no afecta a nada de lo hecho antes. También puedes activar la búsqueda de tus juegos y las consultas en línea en la pantalla que GameMate muestra después de que aceptes las Condiciones de uso.

### Encontrar tus juegos (Ajustes → Juegos)

GameMate lee las listas de juegos de Steam, Epic Games, Battle.net y Riot en tu PC, tus carpetas de modpacks de CurseForge y el nombre del programa en primer plano. Esto se queda en tu PC. Para encontrar la wiki de cada juego, **solo se envía el nombre del juego** a wiki.gg y Fandom. Retirar este consentimiento también borra la lista de juegos que encontró GameMate.

Para el modpack de Minecraft que usas, GameMate también lee los archivos de sus mods (los nombres, recetas y libros de guía que contienen) y sus scripts de recetas y datapacks, para que las respuestas sean exactas para tu pack. Esto también se queda en tu PC; puedes desactivarlo en **Ajustes → Juegos**. También lee los archivos propios del pack: sus misiones, textos, páginas de guía y definiciones (por ejemplo, de personajes), los nombres que dan sus scripts y los nombres de sus archivos de ajustes, pero nunca el valor de un ajuste. Los scripts solo se leen como texto, nunca se ejecutan.

### Consultas en línea (Ajustes → IA y en línea)

Cuando una pregunta trata sobre algo de un juego, GameMate envía **el tema** (por ejemplo, «Ender Dragon») a la wiki de ese juego (como minecraft.wiki, una wiki de Fandom o una wiki de wiki.gg) y, en el caso de mods de Minecraft, el nombre del mod a Modrinth, y descarga el texto de la página y las imágenes que te muestra. Tu pregunta en sí no se envía. En Hollow Knight: Silksong, GameMate también consulta la wiki del juego para obtener sus listas de jefes y zonas, y así poder reconocer sus nombres en tu pantalla; no se envía nada sobre ti.

Para una pregunta sobre algo de un mod de Minecraft, GameMate también envía el tema a la wiki propia de ese mod si la tiene (por ejemplo, la Create Wiki en Fandom) o, si no, a la Feed The Beast Wiki (ftbwiki.org). Para enlazar los mods de tu pack con sus páginas de Modrinth, envía a Modrinth, una vez por pack, las huellas (sumas de comprobación SHA-1) de tus archivos de mods: solo indican qué archivos de mods tienes. Cuando nada en los archivos del pack encaja con una pregunta que busca algo, el nombre buscado también se envía a la Feed The Beast Wiki y a Modrinth.

Cuando preguntas por un juego, GameMate también descarga, además de su wiki, las páginas de noticias oficiales del juego: la web, el blog o el registro de cambios del propio estudio y los anuncios del juego en Steam (store.steampowered.com). Solo se pide la página; no se envía nada de tu pregunta. Como cualquier sitio web, estos sitios ven tu dirección IP y la tratan según sus propias políticas de privacidad. Puedes desactivar esta parte por separado en **Ajustes → IA y en línea**.

### Búsqueda web sin Gemini (Ajustes → IA y en línea)

Si activas **Buscar en la web sin Gemini**, GameMate envía a DuckDuckGo (html.duckduckgo.com), sin cuenta, una consulta corta hecha con las palabras clave de tu pregunta y el nombre del juego, y lee algunas de las páginas que encuentra: solo de sitios revisados para ello (como las wikis de juegos y los sitios oficiales de los juegos) y solo las páginas que su robots.txt permite. Esos sitios solo reciben la dirección de la página. Los resultados y las páginas se guardan unas horas en memoria y no se almacenan. DuckDuckGo y esos sitios ven tu dirección IP y la tratan según sus propias políticas de privacidad. Está desactivada hasta que la actives. En un modpack de Minecraft, las búsquedas, con o sin Gemini, nombran el pack en lugar del juego. Si el pack lo has montado tú con CurseForge, su nombre no se envía. Si también usas la búsqueda web con Google descrita más abajo, solo se pregunta a DuckDuckGo cuando Google no puede responder.

### Búsqueda web (Ajustes → IA y en línea)

Solo disponible mientras Gemini está activado, y entonces también para las respuestas de otra IA. Para preguntas sobre lo que está de actualidad (el meta, los parches, las temporadas) o lo que recomiendan los jugadores, y cuando la wiki no tiene respuesta, GameMate o la IA forma una breve **consulta de búsqueda** con las palabras clave de tu pregunta y el nombre del juego (por ejemplo, «Overwatch characters currently meta»), y GameMate envía solo esa consulta a Google a través de la API de Gemini con tu clave API. Tu conversación, tus capturas y tus otras preguntas no se envían con ella. Google busca en la web (incluidos foros como Reddit) y devuelve un resumen, las páginas que usó y sus sugerencias de búsqueda, que GameMate muestra con la respuesta. Google procesa la consulta según los términos de la API de Gemini y su política de privacidad (consulta Google Gemini más abajo). Las búsquedas cuentan para la cuota gratuita de Google Search de tu clave API; si la facturación está activada para tu clave, Google puede cobrar las búsquedas que la superen.

### IA en línea (Ajustes → IA y en línea)

Google Gemini, OpenAI y OpenRouter tienen cada uno su propio consentimiento y su propia clave de API, y puedes usar cualquiera de ellos o ninguno. Tus preguntas van a la IA que elegiste. Si no está disponible o se agotó su límite, GameMate pregunta a la siguiente IA en línea **que también hayas activado**, en el orden que fijaste, y por último a la IA de tu PC. Las tareas en «En este PC» nunca salen a internet. La IA que responde recibe también el nombre de tu juego o modpack y lo que GameMate consultó para tu pregunta.

### Google Gemini (Ajustes → IA y en línea)

Cuando Gemini responde tus preguntas o sigue tu partida, GameMate envía a Google: tus preguntas, la conversación hasta ese momento, las capturas que adjuntas o que toma el compañero, lo que el compañero notó recientemente y tu clave API. Google trata estos datos según los [Gemini API Additional Terms of Service](https://ai.google.dev/gemini-api/terms) y la [Política de privacidad de Google](https://policies.google.com/privacy), como responsable independiente. Según tu cuenta de Google, Google puede usar estos datos para mejorar sus servicios. Google exige que tengas al menos 18 años.

### OpenAI (Ajustes → IA y en línea)

Cuando OpenAI responde tus preguntas o sigue tu partida, GameMate le envía los mismos tipos de datos descritos para Gemini, con tu clave de API de OpenAI. OpenAI (OpenAI Ireland Ltd si vives en el Espacio Económico Europeo o en Suiza; si no, OpenAI OpCo, LLC) los trata según su [Acuerdo de Servicios](https://openai.com/policies/services-agreement/) y su [Política de Privacidad](https://openai.com/policies/privacy-policy/). Según OpenAI, los datos enviados con una clave de API no se usan para entrenar sus modelos salvo que lo permitas, y se guardan hasta 30 días para detectar abusos. OpenAI exige que tengas al menos 13 años y, si eres menor de 18, el permiso de un padre, una madre o un tutor.

### OpenRouter (Ajustes → IA y en línea)

Cuando OpenRouter responde tus preguntas o sigue tu partida, GameMate envía a OpenRouter, Inc. (EE. UU.) los mismos tipos de datos descritos para Gemini, con tu clave de API de OpenRouter. OpenRouter los pasa a la empresa que ejecuta el modelo que elegiste, que puede estar en cualquier país y los trata según sus propias condiciones. GameMate pide a OpenRouter que use solo empresas que no recopilen tus datos. OpenRouter trata los datos según sus [Condiciones del Servicio](https://openrouter.ai/terms) y su [Política de Privacidad](https://openrouter.ai/privacy) y afirma que no guarda tus preguntas ni las respuestas salvo que lo actives en tu cuenta de OpenRouter. OpenRouter exige que tengas al menos 18 años.

## 6. Conexiones que no son consentimientos opcionales

- **Las descargas que inicias** (modelos de IA, modelos de voz y las voces naturales Kokoro (unos 345 MB) y Supertonic (401 MB) desde Hugging Face) se conectan a esos servicios cuando haces clic en **Descargar**, porque tú las pediste (art. 6 (1) (b) RGPD). Marcar una descarga en esa pantalla y hacer clic en **Continuar** también la inicia. GameMate solo descarga datos (modelos y voces), nunca programas, y comprueba cada archivo antes de usarlo.
- **La búsqueda de actualizaciones** pide a GitHub la última versión de GameMate y sus notas de la versión, poco después de que se inicia y cada pocas horas. Una nueva versión solo se descarga cuando haces clic en **Descargar**, o por sí sola si activas **Descargar actualizaciones automáticamente**, y se instala cuando reinicias o cierras GameMate. Lo hacemos para ofrecer correcciones de seguridad y mejoras (nuestro interés legítimo, art. 6 (1) (f) RGPD). Puedes desactivar la búsqueda en **Ajustes → Acerca de GameMate**. GameMate no busca actualizaciones antes de que hayas aceptado las Condiciones de uso. Una actualización solo se instala si coincide con la suma de comprobación publicada con ella en GitHub. En la versión de Microsoft Store, la Store instala las actualizaciones y GameMate no busca actualizaciones por su cuenta.
- **Denunciar una respuesta o escribirnos:** **Denunciar esta respuesta** abre en tu propio programa de correo un mensaje con tu pregunta, la respuesta, la IA que la escribió y la versión de GameMate. Puedes cambiarlo, y no se envía nada hasta que tú lo envíes. Entonces recibimos tu dirección de correo y lo que escribiste, los usamos solo para atender tu mensaje (nuestro interés legítimo, art. 6 (1) (f) RGPD) y los borramos cuando esté resuelto. Tu proveedor de correo y el nuestro (Microsoft Outlook) transmiten el mensaje.

Como cualquier conexión en internet, estas solicitudes muestran al servicio tu dirección IP e información técnica básica (como el nombre y la versión de la aplicación). Nosotros nunca recibimos esta información.

## 7. Quién recibe datos

Solo los servicios que usas a través de GameMate, cada uno como responsable independiente según su propia política de privacidad: Google (Gemini), OpenAI, OpenRouter y la empresa que ejecuta el modelo que elijas allí, las wikis de juegos que consultas (por ejemplo, Fandom, wiki.gg, minecraft.wiki), Modrinth, DuckDuckGo (si activas la búsqueda web sin Gemini), los sitios de noticias oficiales de los juegos (como Steam, de Valve), Hugging Face y GitHub (que pertenece a Microsoft). No vendemos ni compartimos tus datos con nadie, porque nunca los tenemos.

## 8. Transferencias a otros países

Algunos de estos servicios tienen su sede, o tratan datos, en Estados Unidos u otros países fuera de la UE y fuera de Arabia Saudí. Los datos solo les llegan cuando usas la función que se conecta con ellos. Para las transferencias desde la UE, estas empresas se basan en garantías del RGPD, como el EU-US Data Privacy Framework o las cláusulas contractuales tipo. Si vives en Arabia Saudí, usar estas funciones significa que tus datos se transfieren fuera del Reino a petición tuya.

## 9. Tus derechos

Según el RGPD, tienes derecho a acceder a tus datos (art. 15), a rectificarlos (art. 16), a que se supriman (art. 17), a limitar su tratamiento (art. 18), a recibirlos en un formato portátil (art. 20), a oponerte al tratamiento basado en intereses legítimos (art. 21) y a retirar cualquier consentimiento en cualquier momento (art. 7 (3)). Según la PDPL, tienes derecho a ser informado, a acceder a tus datos y obtener una copia, a que se corrijan, completen o actualicen, a que se destruyan y a retirar tu consentimiento.

Como todo lo que GameMate guarda está en tu propio PC, puedes ejercer la mayoría de estos derechos directamente en GameMate: ver y cambiar tus elecciones en Ajustes, desactivar funciones opcionales y usar **Borrar mis datos**. Para los datos que tienen Google, OpenAI, OpenRouter, las wikis, Hugging Face o GitHub, contacta con esos servicios. Para cualquier otra cosa, escríbenos a [TSCKey1@outlook.com](mailto:TSCKey1@outlook.com).

Desinstalar GameMate elimina el programa pero conserva tus datos, para que sigan ahí si vuelves a instalar GameMate. Para eliminar también tus datos, usa **Borrar mis datos** antes de desinstalar, o borra la carpeta %APPDATA%\gamemate. Desinstalar la versión de Microsoft Store también elimina los datos que guardó.

## 10. Reclamaciones

Puedes presentar una reclamación ante una autoridad de protección de datos, en particular la del lugar donde vives o trabajas:

- **En la UE:** tu autoridad nacional de protección de datos ([lista de autoridades de la UE](https://www.edpb.europa.eu/about-edpb/about-edpb/members_en)). En Alemania, es la autoridad de protección de datos de tu estado federado.
- **En Arabia Saudí:** la Saudi Data & AI Authority (SDAIA), que supervisa la PDPL ([sdaia.gov.sa](https://sdaia.gov.sa)).

## 11. Menores

GameMate está pensado para personas de 16 años o más, o menores con el permiso de un padre, una madre o un tutor legal. Gemini y OpenRouter son solo para personas de 18 años o más, como exigen Google y OpenRouter. OpenAI es para personas de 13 años o más, con el permiso de un padre, una madre o un tutor si son menores de 18. GameMate no nos envía nada, así que no recibimos datos de nadie, tampoco de niños.

## 12. Sin decisiones automatizadas

GameMate no toma decisiones sobre ti que tengan efectos jurídicos o efectos igualmente significativos. La IA solo responde a tus preguntas.

## 13. Cambios en esta política

Si cambiamos esta política, la nueva versión llega con una actualización de GameMate, y GameMate te la muestra antes de que continúes. Siempre puedes leer la versión vigente en **Ajustes → Privacidad y aspectos legales**.

## 14. Traducciones

Esta política también está disponible en otros idiomas en GameMate. Las traducciones son para tu comodidad. Si una traducción difiere de la versión en inglés, prevalece la versión en inglés.
